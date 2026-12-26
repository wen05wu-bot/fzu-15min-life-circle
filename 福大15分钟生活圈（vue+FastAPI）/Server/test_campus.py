"""在 Server 目录执行 python -m unittest test_campus。"""
import unittest

from pydantic import ValidationError

import campus
import meeting
from main import Analysis, Meeting, Simulation


class AnalysisTest(unittest.TestCase):
    def test_start_points(self):
        self.assertEqual(len(campus.ORIGINS), 69)
        self.assertEqual(campus.START_POINTS[69]["name"], "福州大学图书馆")
        self.assertEqual(campus.LIBRARY["node"], meeting.STARTS[2677]["node"])
        self.assertIn("福大图书馆正门", campus.LIBRARY["aliases"])
        self.assertEqual(len(campus.FACILITIES), 1674)
        self.assertFalse(any("动物医疗" in f["category"] for f in campus.FACILITIES))

    def test_minute_options(self):
        for minutes, count in ((5, 1), (10, 3), (15, 37), (20, 61)):
            result = campus.analyze(69, "walk", "culture", {"culture": 1}, minutes)
            self.assertEqual(result["metrics"]["covered"], count)
            self.assertEqual(result["personalScore"], 100)
            self.assertEqual(result["distances"][campus.LIBRARY["node"]], 0)

    def test_medical_and_scope(self):
        for tag, expected in (("all", 67), ("pharmacy", 59), ("clinic", 66)):
            result = campus.analyze(20, "walk", "medical", {"medical": 1}, 15, "in", tag, False)
            self.assertEqual(result["metrics"]["covered"], expected)
            self.assertNotIn("distances", result)
            self.assertTrue(all(f["inside"] for f in campus.facility_set("in", tag)))
        base = campus.analyze(20, "walk", "medical", {"medical": 1})
        self.assertEqual(base["metrics"]["covered"], 69)

    def test_incremental_coverage(self):
        result = campus.optimize("culture", "walk", {"culture": 1}, 1, 10, "in")
        self.assertEqual(result["base"]["covered"], 3)
        for plan in result["plans"].values():
            gain = sum(t > 10 >= u for t, u in zip(result["base"]["times"], plan["metrics"]["times"]))
            self.assertEqual(plan["newCovered"], gain)

    def test_validation(self):
        for invalid in ({"minutes": 0}, {"scope": "out"}, {"medical": "unknown"}, {"origin": 70}):
            with self.assertRaises(ValidationError):
                Analysis(weights={"culture": 1}, **invalid)
        with self.assertRaises(ValidationError):
            Simulation(type="medical", weights={"medical": 1}, count=1, minutes=12)

    def test_meeting_distance_reuse(self):
        members = [{"id": idx} for idx in (5, 42, 59, 2677)]
        query = Meeting(type="library", limit=30, members=members)
        full = meeting.solve(query)
        self.assertEqual([r["f"]["id"] for r in full["rows"]], [1677])
        self.assertEqual(full["rows"][0]["times"][-1], 0)
        for member in query.members:
            member.includeDistances = False
        cached = meeting.solve(query)
        self.assertEqual(cached["rows"], full["rows"])
        self.assertTrue(all("ds" not in p for p in cached["team"]))
        self.assertNotIn("canteen", meeting.PURPOSES)


if __name__ == "__main__":
    unittest.main()
