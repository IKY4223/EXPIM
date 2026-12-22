import os
import tempfile
import unittest
from unittest.mock import patch

from backend.core import dispatch


class LedgerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, DATABASE_URL="", EXPIM_DB=os.path.join(tmp.name, "db"))
        env.start()
        self.addCleanup(env.stop)

    def report(self, **params):
        return dispatch("GET", "/api/report", params, {})

    def test_fifo_and_period(self):
        first = self.report()["sales"][0]
        self.assertEqual(first["cost"], 1800)
        self.assertEqual([p["price"] for p in first["allocations"]], [800, 1000])
        single = self.report(**{"from":"2026-12-06", "to":"2026-12-06"})
        self.assertEqual(single["totals"]["cost"], 1000)
        self.assertEqual(single["totals"]["stock"], 4000)

    def test_totals_and_new_sale(self):
        self.assertEqual(self.report()["totals"], dict(revenue=6900, cost=4000,
                          expenses=1290, profit=1610, stock=2800))
        dispatch("POST", "/api/sales", {}, dict(date="2026-12-08", product="Товар А",
                                               qty=1, price=1500, market="Ozon"))
        totals = self.report()["totals"]
        self.assertEqual((totals["profit"], totals["stock"]), (2110, 1800))

    def test_replay_and_rollback(self):
        row = dict(date="2026-12-02", product="Товар А", qty=1, price=700)
        dispatch("POST", "/api/receipts", {}, row)
        baseline = self.report()
        self.assertEqual(baseline["totals"]["profit"], 1910)
        with self.assertRaises(ValueError):
            dispatch("POST", "/api/sales", {}, dict(row, qty=3, market="WB"))
        self.assertEqual(self.report(), baseline)
