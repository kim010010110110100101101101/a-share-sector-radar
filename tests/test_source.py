import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path("scripts").resolve()))
from refresh import match_snapshot, apply_kline, add_summary  # noqa: E402
from snapshot import parse_page  # noqa: E402


class QuotesTest(unittest.TestCase):
    def test_page(self):
        html = """<span class="board-xj arr-rise">101.00</span>
        <dt>昨收</dt><dd>100</dd><dt>板块涨幅</dt><dd>1.00%</dd>
        <dt>资金净流入(亿)</dt><dd>-4.5</dd><dt>成交额(亿)</dt><dd>66.60</dd>
        <dt>成交量(万手)</dt><dd>941.00</dd>
        <dt>涨跌家数</dt><dd><span class="arr-rise-s">5</span><span class="arr-fall-s">3</span></dd>"""
        self.assertEqual(parse_page(html), [101, 66.6, 941, -4.5, 5, 3, 100, 1])
        with self.assertRaises(ValueError):
            parse_page(html.replace("1.00%", "8.00%"))

    def test_unverified_summary_and_preservation(self):
        day = "20261228"
        h = {(day, k): [100, 20, 1, None, None, None, "K", None] for k in "abc"}
        entries = {k: {"199112": 2.0, "zjjlr": -5} for k in "abcd"}
        shots = {k: [101, 20, 1, None, None, None, 100, 2.0] for k in "abc"}
        shots["a"][7] = 0.0
        add_summary(h, day, set("abcd"), entries, shots)
        self.assertNotIn((day, "d"), h)
        shots["a"][7] = 2.0
        add_summary(h, day, set("abcd"), entries, shots)
        self.assertEqual(h[day, "d"][6:], ["S", 2.0])
        self.assertEqual(h[day, "a"][0], 100)
        apply_kline(h, [day], "d", [(day, 102, 1000000, 500000000)])
        self.assertEqual(h[day, "d"], [102, 5, 1, -5, None, None, "K", None])

    def test_no_stale_or_future(self):
        h = {("20261225", "1"): [100, 10, 1, None, None, None, "A", None]}
        days = ["20261225", "20261228"]
        self.assertFalse(match_snapshot(h, days, "1", [100, 5, 1, 3, 4, 5, 98, 2.04]))
        self.assertEqual(len(h), 1)
        self.assertTrue(match_snapshot(h, days, "1", [102, 5, 1, 3, 4, 5, 100, 2]))
        apply_kline(
            h,
            days,
            "1",
            [["20261229", 102, 1000, 400], ["20261228", 102.004, 5000000, 700000000]],
        )
        self.assertEqual(len(h), 2)
        self.assertEqual(h[days[-1], "1"], [102.004, 7, 5, 3, 4, 5, "K", None])


if __name__ == "__main__":
    unittest.main()
