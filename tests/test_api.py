"""WSGI contract and retries. Every test gets its own SQLite database."""
import io
import json
import os
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

from app import application
from backend.core import sql


class ApiTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, VERCEL="", DATABASE_URL="", EXPIM_DB=os.path.join(tmp.name, "db"))
        env.start()
        self.addCleanup(env.stop)

    def call(self, path, data=None, status=200):
        payload = json.dumps(data).encode()
        env = {
            "PATH_INFO": "/api/" + path,
            "REQUEST_METHOD": "GET" if data is None else "POST",
            "CONTENT_TYPE": "application/json",
            "CONTENT_LENGTH": str(len(payload)),
            "wsgi.input": io.BytesIO(payload),
        }
        responses = []
        raw = b"".join(application(env, lambda code, headers: responses.append(code)))
        self.assertEqual([int(code.split()[0]) for code in responses], [status], raw)
        return json.loads(raw)

    def test_repeat_and_conflicting_request(self):
        data = dict(product="Товар Б", market="Ozon", qty=1, date="2026-12-08",
                    price="1000.00", commission="1.41", request_id=str(uuid4()))
        first = self.call("sales", data)
        self.assertEqual(self.call("sales", dict(data, price=1000)), first)
        self.call("sales", dict(data, qty=2), status=400)
        self.call("receipts", data, status=400)
        self.assertEqual(len(self.call("report")["sales"]), 4)
        second = self.call("sales", dict(data, request_id=str(uuid4())))
        self.assertNotEqual(first, second)
        self.assertEqual(self.call("report")["totals"]["profit"], 2407.18)

    def test_rejected_operation_does_not_consume_request_id(self):
        data = dict(product="Товар А", market="WB", qty=2, date="2026-12-08",
                    price=1500, request_id=str(uuid4()))
        self.call("sales", data, status=400)
        receipt = dict(product="Товар А", qty=1, date="2026-12-08", price="700.75",
                       request_id=str(uuid4()))
        added = self.call("receipts", receipt)
        self.assertEqual(self.call("receipts", receipt), added)
        self.call("sales", data)
        report = self.call("report")
        self.assertEqual(len(report["receipts"]), 4)
        self.assertEqual(report["sales"][-1]["cost"], 1700.75)
        self.assertEqual(report["totals"]["stock"], 1800)

    def test_catalog_and_validation(self):
        baseline = self.call("report")
        self.assertCountEqual(baseline["products"], ["Товар А", "Товар Б"])
        self.assertCountEqual(baseline["markets"], ["WB", "Ozon"])
        data = dict(product="Товар А", qty=1, date="2026-12-08", price=1)
        for invalid in [dict(price="0.009"), dict(price=0), dict(qty=True),
                        dict(product="Нет"), dict(date="2026-11-31")]:
            with self.subTest(invalid=invalid):
                self.call("receipts", {**data, **invalid}, status=400)
        self.assertEqual(self.call("report"), baseline)

    def test_initialization_after_manual_sql(self):
        for seeded in [False, True]:
            with self.subTest(seeded=seeded):
                path = os.environ["EXPIM_DB"] + str(seeded)
                db = sqlite3.connect(path)
                try:
                    db.executescript(sql("schema"))
                    if seeded:
                        db.executescript(sql("seed"))
                finally:
                    db.close()
                with patch.dict(os.environ, EXPIM_DB=path):
                    report = self.call("report")
                    self.assertEqual(report["totals"]["profit"], 1610)
                    self.assertEqual(report["totals"]["stock"], 2800)
                    self.assertEqual(len(self.call("report")["sales"]), 3)
