"""Read consistent snapshots and serialize changes to the demo ledger."""
import json
import os
import sqlite3
from collections import defaultdict, deque
from contextlib import closing, contextmanager
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from uuid import UUID

FEE_FIELDS = ("commission", "logistics", "ads")
DB = Path(__file__).resolve().parents[1] / "database"


def sql(name):
    return (DB / (name + ".sql")).read_text(encoding="utf-8-sig")


@contextmanager
def transaction(*, write=False):
    url = os.getenv("DATABASE_URL")
    if url:
        import psycopg
        from psycopg.rows import dict_row
        db = psycopg.connect(url, row_factory=dict_row, prepare_threshold=None)
    else:
        db = sqlite3.connect(os.getenv("EXPIM_DB") or DB / "expim.sqlite3")
        db.row_factory = sqlite3.Row

    def query(statement, args=()):
        cur = db.execute(statement.replace("?", "%s") if url else statement, args)
        return [dict(row) for row in cur] if cur.description else []

    def script(name):
        for statement in sql(name).split(";"):
            if statement.strip():
                query(statement)

    def begin_write():
        if url:
            query("SELECT pg_advisory_xact_lock(12847211)")
        else:
            query("BEGIN IMMEDIATE")

    def initialized():
        if url:
            exists = query("SELECT to_regclass('schema_versions') IS NOT NULL AS ready")[0]["ready"]
        else:
            exists = query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_versions'")
        return bool(exists and query("SELECT 1 FROM schema_versions WHERE version=1"))

    with closing(db), db:
        if not url:
            query("PRAGMA foreign_keys=ON")
        if write:
            begin_write()
        else:
            query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY" if url else "BEGIN")
        if not initialized():
            if not write:
                db.rollback()
                begin_write()
            # Another writer may have finished setup while we waited.
            if not initialized():
                script("schema")
                if not query("SELECT 1 FROM products LIMIT 1"):
                    script("seed")
                # A manually loaded seed has sales but no allocations yet.
                incomplete = query("""SELECT DISTINCT product FROM sales s WHERE
                    s.qty <> COALESCE((SELECT SUM(a.qty) FROM fifo_allocations a
                                       WHERE a.sale_id=s.id), 0)""")
                for row in incomplete:
                    allocate(query, row["product"], "0001-01-01")
                query("INSERT INTO schema_versions(version) VALUES (1)")
        yield query


def allocate(query, product, since):
    """Keep earlier allocations. Replay this product across markets from since."""
    query("""DELETE FROM fifo_allocations WHERE sale_id IN
             (SELECT id FROM sales WHERE product=? AND date>=?)""", (product, since))
    lots = query("""SELECT r.id, r.date, r.qty-COALESCE(SUM(a.qty),0) AS qty
                    FROM receipts r LEFT JOIN fifo_allocations a ON a.receipt_id=r.id
                    WHERE r.product=? GROUP BY r.id,r.date,r.qty ORDER BY r.date,r.id""",
                 (product,))
    queue = deque(row for row in lots if row["qty"] > 0)
    for sale in query("SELECT * FROM sales WHERE product=? AND date>=? ORDER BY date,id",
                      (product, since)):
        need = sale["qty"]
        while need:
            if not queue or queue[0]["date"] > sale["date"]:
                raise ValueError(f"Недостаточно остатка на {sale['date']} ({sale['product']})")
            lot = queue[0]
            take = min(lot["qty"], need)
            query("INSERT INTO fifo_allocations VALUES (?,?,?)", (sale["id"], lot["id"], take))
            need -= take
            lot["qty"] -= take
            if not lot["qty"]:
                queue.popleft()


def day(value):
    try:
        if isinstance(value, str) and date.fromisoformat(value).isoformat() == value:
            return value
    except ValueError:
        pass
    raise ValueError("Ожидается дата ГГГГ-ММ-ДД")


def money(value):
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise ValueError("Некорректная сумма") from None
    if not number.is_finite() or not 0 <= number <= 10_000_000 or number.as_tuple().exponent < -2:
        raise ValueError("Сумма от 0 до 10 млн рублей, максимум два знака после запятой")
    return int(number * 100)


def add(query, table, data):
    product, qty = data.get("product"), data.get("qty")
    if not isinstance(product, str) or not query("SELECT 1 FROM products WHERE name=?", (product,)):
        raise ValueError("Неизвестный товар")
    if type(qty) is not int or not 1 <= qty <= 100000:
        raise ValueError("Количество от 1 до 100 000 шт.")
    when, price = day(data.get("date")), money(data.get("price"))
    if price < 1:
        raise ValueError("Укажите цену от 0,01 ₽")
    values = (when, product, qty, price)
    fees = ()
    if table == "sales":
        market = data.get("market")
        if not isinstance(market, str) or not query("SELECT 1 FROM marketplaces WHERE name=?", (market,)):
            raise ValueError("Неизвестная площадка")
        values += (market,)
        fees = tuple(money(data.get(k, 0)) for k in FEE_FIELDS)

    request_id = data.get("request_id")
    if request_id is not None:
        try:
            request_id = str(UUID(str(request_id)))
        except ValueError:
            raise ValueError("Некорректный идентификатор запроса") from None
        payload = json.dumps([table, values, fees], ensure_ascii=False)
        previous = query("SELECT * FROM operation_requests WHERE request_id=?", (request_id,))
        if previous:
            if previous[0]["payload"] != payload:
                raise ValueError("Этот идентификатор уже использован для другой операции")
            return {"id": previous[0]["operation_id"]}

    key = query(f"SELECT COALESCE(MAX(id),0)+1 AS id FROM {table}")[0]["id"]
    if table == "receipts":
        query("INSERT INTO receipts VALUES (?,?,?,?,?)", (key, *values))
    else:
        query("INSERT INTO sales VALUES (?,?,?,?,?,?)", (key, *values))
        query("INSERT INTO expenses VALUES (?,?,?,?)", (key, *fees))
    allocate(query, product, when)
    if request_id is not None:
        query("INSERT INTO operation_requests VALUES (?,?,?)", (request_id, payload, key))
    return {"id": key}


def report(query, params):
    start = day(params.get("from") or "0001-01-01")
    end = day(params.get("to") or "9999-12-31")
    if start > end:
        raise ValueError("Начало периода позже конца")
    receipts, inventory = [], []
    lots = {r["id"]: r for r in query("SELECT * FROM receipts WHERE date<=? ORDER BY date,id", (end,))}
    allocations = defaultdict(list)
    for part in query("""SELECT a.* FROM fifo_allocations a JOIN sales s ON s.id=a.sale_id
                         JOIN receipts r ON r.id=a.receipt_id WHERE s.date<=? ORDER BY r.date,r.id""", (end,)):
        lot = lots[part["receipt_id"]]
        lot["used"] = lot.get("used", 0) + part["qty"]
        allocations[part["sale_id"]].append(dict(receipt_id=lot["id"], date=lot["date"],
                                                     qty=part["qty"], price=lot["price"]/100))

    stock = revenue = cost = expenses = 0
    for lot in lots.values():
        left = lot["qty"] - lot.pop("used", 0)
        stock += left * lot["price"]
        lot["price"] /= 100
        if lot["date"] >= start:
            receipts.append(lot)
        if left:
            inventory.append(dict(lot, qty=left))

    sales = query(sql("report"), (start, end))
    for sale in sales:
        sale["cost"] = int(sale["cost"])
        fees = sum(sale[field] for field in FEE_FIELDS)
        revenue += sale["revenue"]
        cost += sale["cost"]
        expenses += fees
        sale["allocations"] = allocations[sale["id"]]
        sale["profit"] = sale["revenue"] - sale["cost"] - fees
        for key in ("price", *FEE_FIELDS, "revenue", "cost", "profit"):
            sale[key] /= 100
    totals = dict(revenue=revenue/100, cost=cost/100, expenses=expenses/100,
                  profit=(revenue-cost-expenses)/100, stock=stock/100)
    products = [row["name"] for row in query("SELECT name FROM products ORDER BY name")]
    markets = [row["name"] for row in query("SELECT name FROM marketplaces ORDER BY name")]
    return dict(receipts=receipts, inventory=inventory, sales=sales, totals=totals,
                products=products, markets=markets)


def dispatch(method, path, params, body):
    with transaction(write=method == "POST") as query:
        if method == "GET" and path == "/api/report":
            return report(query, params)
        if method == "POST" and path in ("/api/receipts", "/api/sales"):
            return add(query, path.split("/")[-1], body)
        raise ValueError("Неизвестный запрос")
