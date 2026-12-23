import unittest

from ledger import Invalid, add, connect, initialize, report


def movement(**overrides):
    return {"kind": "sale", "sku": "A", "market": "WB", "qty": "1",
            "price": "1200", "day": "2025-12-08", **overrides}


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.db = connect(":memory:")
        self.addCleanup(self.db.close)
        initialize(self.db)

    def test_demo_totals(self):
        r = report(self.db)
        def metrics(group):
            return tuple(group[k] for k in ("amount", "cost", "fees", "profit"))
        self.assertEqual(metrics(r["total"]), (690000, 400000, 129000, 161000))
        self.assertEqual(r["total"]["margin"], "23.33")
        self.assertEqual(metrics(r["products"]["A"]), (450000, 280000, 85000, 85000))
        self.assertEqual(metrics(r["products"]["B"]), (240000, 120000, 44000, 76000))
        self.assertEqual(r["platforms"]["WB"]["profit"], 20000)
        self.assertEqual(r["platforms"]["Ozon"]["profit"], 141000)
        self.assertEqual((r["units"], r["value"]), (4, 280000))

    def test_fifo_crosses_lots_and_markets(self):
        ozon, wb = report(self.db)["rows"][3:5]
        self.assertEqual([x["price"] for x in ozon["parts"]], [80000, 100000])
        self.assertEqual(wb["parts"][0]["id"], 2)

    def test_window_replays_previous_sales_but_excludes_future(self):
        r = report(self.db, "2025-12-06", "2025-12-06")
        self.assertEqual([x["id"] for x in r["rows"]], [5])
        self.assertEqual(r["total"]["cost"], 100000)
        self.assertEqual((r["units"], r["value"]), (6, 400000))

    def test_backdated_sale_cannot_starve_later_sale(self):
        before = report(self.db)
        with self.assertRaisesRegex(Invalid, "2025-12-06"):
            add(self.db, movement(qty="2", day="2025-12-04", ads="1"))
        self.assertEqual(report(self.db), before)

    def test_no_borrowing_from_future_receipts(self):
        with self.assertRaises(Invalid):
            add(self.db, movement(qty="2", day="2025-12-02"))

    def test_backdated_receipt_reprices_later_sales(self):
        add(self.db, movement(kind="receipt", day="2025-12-02", price="700,10"))
        r = report(self.db)
        self.assertEqual(r["total"]["cost"], 370010)
        self.assertEqual(r["value"], 380000)
        self.assertEqual(r["total"]["profit"], 190990)

    def test_same_day_receipt_first_and_kopecks(self):
        add(self.db, movement(kind="receipt", day="2025-12-08", price="0.10"))
        add(self.db, movement(qty="2", price="500,06", logistics="0.01"))
        r = report(self.db, "2025-12-08")
        self.assertEqual(r["total"]["profit"], 1)
        self.assertEqual(r["stock"]["A"]["qty"], 0)

    def test_validation_is_atomic(self):
        for bad in [dict(qty="0"), dict(qty="1.5"), dict(day="2025-02-29"), dict(sku="X"),
                    dict(market="X"), dict(price="0"), dict(ads="-1"), dict(price="1.005")]:
            with self.subTest(bad=bad), self.assertRaises(Invalid):
                add(self.db, movement(**bad))
        self.assertEqual(len(report(self.db)["rows"]), 6)

    def test_empty_and_reversed_ranges(self):
        r = report(self.db, "2026-01-01")
        self.assertEqual(r["rows"], [])
        self.assertIsNone(r["total"]["margin"])
        self.assertEqual(r["value"], 280000)
        with self.assertRaises(Invalid):
            report(self.db, "2025-12-06", "2025-12-05")
