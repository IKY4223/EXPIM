CREATE TABLE IF NOT EXISTS products(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS marketplaces(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS product_mappings(
    product TEXT REFERENCES products(name), market TEXT REFERENCES marketplaces(name),
    external_id TEXT NOT NULL, PRIMARY KEY(market,external_id)
);
CREATE TABLE IF NOT EXISTS receipts(
    id INTEGER PRIMARY KEY, date TEXT NOT NULL, product TEXT NOT NULL REFERENCES products(name),
    qty INTEGER NOT NULL CHECK(qty>0), price BIGINT NOT NULL CHECK(price>=0)
);
CREATE TABLE IF NOT EXISTS sales(
    id INTEGER PRIMARY KEY, date TEXT NOT NULL, product TEXT NOT NULL REFERENCES products(name),
    qty INTEGER NOT NULL CHECK(qty>0), price BIGINT NOT NULL CHECK(price>=0),
    market TEXT NOT NULL REFERENCES marketplaces(name)
);
CREATE TABLE IF NOT EXISTS expenses(
    sale_id INTEGER PRIMARY KEY REFERENCES sales(id),
    commission BIGINT NOT NULL CHECK(commission>=0),
    logistics BIGINT NOT NULL CHECK(logistics>=0),
    ads BIGINT NOT NULL CHECK(ads>=0)
);
CREATE TABLE IF NOT EXISTS fifo_allocations(
    sale_id INTEGER REFERENCES sales(id), receipt_id INTEGER REFERENCES receipts(id),
    qty INTEGER NOT NULL CHECK(qty>0), PRIMARY KEY(sale_id,receipt_id)
);
CREATE INDEX IF NOT EXISTS sales_product_date ON sales(product,date,id);
CREATE INDEX IF NOT EXISTS receipts_product_date ON receipts(product,date,id);
CREATE INDEX IF NOT EXISTS allocation_receipt ON fifo_allocations(receipt_id);
CREATE TABLE IF NOT EXISTS operation_requests(
    request_id TEXT PRIMARY KEY NOT NULL,
    payload TEXT NOT NULL,
    operation_id INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS schema_versions(version INTEGER PRIMARY KEY);
