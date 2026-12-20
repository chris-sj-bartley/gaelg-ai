import unittest

from backend.engines import EngineUnavailable, Registry
from backend.ratelimit import RateLimiter
from backend.settings import Settings
from backend.tests.fakes import BrokenEngine, FakeSynthesizer, FakeTranslator


class RegistryTest(unittest.TestCase):
    def test_one_engine_failing_leaves_the_others_ready(self):
        registry = Registry({"tts": BrokenEngine(), "mt": FakeTranslator()})
        registry.load_all()
        self.assertEqual(registry.status(), {"tts": False, "mt": True})
        self.assertEqual(registry.errors(), {"tts": "CUDA out of memory"})
        self.assertIsInstance(registry.get("mt"), FakeTranslator)

    def test_get_refuses_an_engine_that_is_not_ready(self):
        registry = Registry({"tts": BrokenEngine()})
        registry.load_all()
        with self.assertRaises(EngineUnavailable) as ctx:
            registry.get("tts")
        self.assertEqual(ctx.exception.reason, "CUDA out of memory")

    def test_disabled_engine_is_never_loaded(self):
        registry = Registry({"tts": BrokenEngine()}, disabled=("tts",))
        registry.load_all()
        self.assertFalse(registry.enabled("tts"))
        self.assertEqual(registry.errors(), {"tts": "disabled by configuration"})

    def test_engines_load_lazily(self):
        tts = FakeSynthesizer()
        Registry({"tts": tts})
        self.assertFalse(tts.ready)


class SettingsTest(unittest.TestCase):
    def test_reads_the_service_environment(self):
        s = Settings.from_env({"ORRY_TTS_ENABLED": "false", "SKIP_ORRY_WARMUP": "true",
                               "WHISPER_DEVICE": "cuda:1", "NLLB_DEVICE": "cpu", "RATE_LIMIT_REQUESTS": "5"})
        self.assertFalse(s.orry_enabled)
        self.assertFalse(s.orry_warmup)
        self.assertEqual(s.rate_limit_requests, 5)
        self.assertEqual(s.gpu_ids, [1])

    def test_defaults_match_cassini(self):
        s = Settings.from_env({})
        self.assertTrue(s.orry_enabled)
        self.assertEqual(s.gpu_ids, [0, 1])


class RateLimiterTest(unittest.TestCase):
    def test_window_slides(self):
        now = [1000.0]
        limiter = RateLimiter(2, 60, clock=lambda: now[0])
        self.assertEqual([limiter.check("a")[0] for _ in range(3)], [True, True, False])
        self.assertEqual(limiter.check("a"), (False, 61))
        self.assertTrue(limiter.check("b")[0])      # per IP
        now[0] += 61
        self.assertTrue(limiter.check("a")[0])      # window passed


if __name__ == "__main__":
    unittest.main()
