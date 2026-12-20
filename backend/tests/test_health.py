import unittest

from backend.health import health_report

ALL_UP = {"tts": True, "tts_orry": True, "asr": True, "asr_en": True, "mt": True, "vc": True}


class HealthReportTest(unittest.TestCase):
    def test_all_engines_up_is_healthy(self):
        self.assertEqual(health_report(ALL_UP, orry_enabled=True)["status"], "healthy")

    def test_orry_switched_off_does_not_count_against_health(self):
        status = dict(ALL_UP, tts_orry=False)
        report = health_report(status, orry_enabled=False)
        self.assertEqual(report["status"], "healthy")
        self.assertNotIn("tts_orry", report["required"])

    def test_orry_enabled_but_down_is_unhealthy(self):
        report = health_report(dict(ALL_UP, tts_orry=False), orry_enabled=True)
        self.assertEqual(report["status"], "unhealthy")
        self.assertEqual(report["down"], ["tts_orry"])

    def test_v1_down_is_unhealthy_because_orry_english_spans_need_it(self):
        report = health_report(dict(ALL_UP, tts=False), orry_enabled=True)
        self.assertEqual(report["status"], "unhealthy")
        self.assertEqual(report["down"], ["tts"])

    def test_voice_conversion_down_is_unhealthy(self):
        report = health_report(dict(ALL_UP, vc=False), orry_enabled=True)
        self.assertEqual(report["down"], ["vc"])

    def test_missing_engine_counts_as_down(self):
        status = {k: v for k, v in ALL_UP.items() if k != "mt"}
        self.assertEqual(health_report(status, orry_enabled=True)["down"], ["mt"])


if __name__ == "__main__":
    unittest.main()
