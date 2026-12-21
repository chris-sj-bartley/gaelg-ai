"""Endpoint contracts, exercised through the real routes with fake engines."""
import os
import sys
import tempfile
import types
import unittest

# Before backend.main is imported: keep test traffic out of the real logs/traffic.log.
os.environ.setdefault("LOG_DIR", tempfile.mkdtemp(prefix="gaelgai-test-logs-"))

from fastapi.testclient import TestClient  # noqa: E402

from backend.engines import Registry  # noqa: E402
from backend.main import create_app  # noqa: E402
from backend.settings import Settings  # noqa: E402
from backend.tests.fakes import (  # noqa: E402
    BrokenEngine, FakeSynthesizer, FakeTranscriber, FakeTranslator, loaded_registry,
)


def client_for(engines=None, **settings):
    out = tempfile.mkdtemp(prefix="gaelgai-test-")
    s = Settings(output_dir=out, **settings)
    return TestClient(create_app(s, engines if engines is not None else loaded_registry()))


class ImportTest(unittest.TestCase):
    def test_main_imports_without_model_libraries(self):
        self.assertNotIn("torch", sys.modules)
        self.assertNotIn("transformers", sys.modules)


class HealthTest(unittest.TestCase):
    def test_all_engines_ready_is_healthy(self):
        body = client_for().get("/health").json()
        self.assertEqual(body["status"], "healthy")
        self.assertEqual(body["models"], {"tts": True, "asr": True, "asr_en": True, "mt": True})
        self.assertIsNone(body["errors"])

    def test_an_engine_that_failed_to_load_makes_it_unhealthy(self):
        body = client_for(loaded_registry(tts=BrokenEngine())).get("/health").json()
        self.assertEqual(body["status"], "unhealthy")
        self.assertEqual(body["errors"], {"tts": "CUDA out of memory"})

    def test_disabled_orry_does_not_count(self):
        engines = Registry({"tts": FakeSynthesizer(), "asr": FakeTranscriber(),
                            "asr_en": FakeTranscriber(), "mt": FakeTranslator()}, disabled=("tts",))
        engines.load_all()
        body = client_for(engines).get("/health").json()
        self.assertEqual(body["status"], "healthy")
        self.assertNotIn("tts", body["required"])


class SynthesizeTest(unittest.TestCase):
    def test_speaks_and_serves_the_audio(self):
        tts = FakeSynthesizer()
        client = client_for(loaded_registry(tts=tts))
        r = client.post("/synthesize", json={"text": "  Fastyr mie  ", "speed": 3})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["voice"], "Orry")
        self.assertEqual(tts.calls, [("Fastyr mie", 1.5)])   # trimmed, speed clamped
        self.assertEqual(client.get(r.json()["audio_url"]).content, b"RIFF fake wav")

    def test_legacy_engine_and_gender_fields_are_ignored(self):
        r = client_for().post("/synthesize", json={"text": "Moghrey mie", "engine": "v1", "gender": "female"})
        self.assertEqual(r.status_code, 200)

    def test_speaks_encoded_tokens_with_language_mask_when_enabled(self):
        tts = FakeSynthesizer()
        tts.supports_encoded = True
        client = client_for(loaded_registry(tts=tts))
        response = client.post("/synthesize", json={
            "text": "Moghrey, good morning",
            "speed": 1.1,
            "x": [0, 14, 25, 0],
            "english_mask": [0, 0, 1, 1],
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(tts.encoded_calls, [([0, 14, 25, 0], [0.0, 0.0, 1.0, 1.0], 1.1)])
        self.assertEqual(tts.calls, [])

    def test_rejects_invalid_encoded_language_masks(self):
        client = client_for()
        mismatch = client.post("/synthesize", json={
            "text": "hello", "x": [0, 1], "english_mask": [0],
        })
        invalid_value = client.post("/synthesize", json={
            "text": "hello", "x": [0, 1], "english_mask": [0, 0.5],
        })
        invalid_token = client.post("/synthesize", json={
            "text": "hello", "x": [179], "english_mask": [1],
        })
        self.assertEqual(mismatch.status_code, 400)
        self.assertEqual(invalid_value.status_code, 400)
        self.assertEqual(invalid_token.status_code, 400)

    def test_encoded_synthesis_is_unavailable_until_a_clean_bilingual_release_is_loaded(self):
        response = client_for().post("/synthesize", json={
            "text": "hello", "x": [0, 1], "english_mask": [1, 1],
        })
        self.assertEqual(response.status_code, 503)

    def test_normaliser_assets_are_unavailable_without_a_bilingual_release(self):
        response = client_for().get("/orry/normaliser/normalise.mjs")
        self.assertEqual(response.status_code, 503)

    def test_serves_only_the_normaliser_module_and_its_data_files(self):
        root = tempfile.mkdtemp(prefix="gaelgai-normaliser-")
        os.makedirs(os.path.join(root, "data"))
        for name, body in (("normalise.mjs", "export const DATA_FILES = [];"), ("data/units.tsv", "km\tkilometre\tkilometres"),
                           ("cases.json", "{}")):
            with open(os.path.join(root, name), "w") as f:
                f.write(body)
        tts = FakeSynthesizer()
        tts._orry = types.SimpleNamespace(supports_english=True, normaliser_dir=root)
        client = client_for(loaded_registry(tts=tts))
        module = client.get("/orry/normaliser/normalise.mjs")
        self.assertEqual(module.status_code, 200)
        self.assertIn("javascript", module.headers["content-type"])
        self.assertEqual(client.get("/orry/normaliser/data/units.tsv").status_code, 200)
        self.assertEqual(client.get("/orry/normaliser/cases.json").status_code, 404)
        self.assertEqual(client.get("/orry/normaliser/data/../../etc.tsv").status_code, 404)
        self.assertEqual(client.get("/orry/normaliser/data/missing.tsv").status_code, 404)

    def test_rejects_empty_and_overlong_text(self):
        client = client_for()
        self.assertEqual(client.post("/synthesize", json={"text": "   "}).status_code, 400)
        self.assertEqual(client.post("/synthesize", json={"text": "a" * 501}).status_code, 400)

    def test_unloaded_voice_is_503_with_the_reason(self):
        r = client_for(loaded_registry(tts=BrokenEngine())).post("/synthesize", json={"text": "Moghrey mie"})
        self.assertEqual(r.status_code, 503)
        self.assertEqual(r.json()["detail"], "TTS unavailable: CUDA out of memory")

    def test_synthesis_error_is_500_and_leaves_no_file(self):
        client = client_for(loaded_registry(tts=FakeSynthesizer(fail="bad symbol")))
        r = client.post("/synthesize", json={"text": "Moghrey mie"})
        self.assertEqual(r.status_code, 500)
        self.assertIn("bad symbol", r.json()["detail"])
        self.assertEqual(os.listdir(client.app.state.settings.output_dir), [])

    def test_slow_synthesis_times_out_with_504(self):
        client = client_for(loaded_registry(tts=FakeSynthesizer(delay=0.5)), synthesize_timeout=0.1)
        self.assertEqual(client.post("/synthesize", json={"text": "Moghrey mie"}).status_code, 504)


class RateLimitTest(unittest.TestCase):
    def test_third_request_in_the_window_is_429(self):
        client = client_for(rate_limit_requests=2)
        codes = [client.post("/translate", json={"text": "Moghrey mie", "direction": "gv2en"}).status_code
                 for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])


class TranslateTest(unittest.TestCase):
    def test_translates(self):
        r = client_for().post("/translate", json={"text": " Moghrey mie ", "direction": "gv2en"})
        self.assertEqual(r.json(), {"translation": "[gv2en] Moghrey mie"})

    def test_unknown_direction_is_400(self):
        r = client_for().post("/translate", json={"text": "hello", "direction": "fr2gv"})
        self.assertEqual(r.status_code, 400)

    def test_unloaded_translator_is_503(self):
        r = client_for(loaded_registry(mt=BrokenEngine())).post("/translate", json={"text": "hi", "direction": "en2gv"})
        self.assertEqual(r.status_code, 503)

    def test_slow_translation_times_out_with_504(self):
        client = client_for(loaded_registry(mt=FakeTranslator(delay=0.5)), translate_timeout=0.1)
        r = client.post("/translate", json={"text": "hi", "direction": "en2gv"})
        self.assertEqual(r.status_code, 504)


class TranscribeTest(unittest.TestCase):
    def test_transcribes_a_single_upload(self):
        r = client_for().post("/transcribe", files={"file": ("clip.wav", b"RIFF....", "audio/wav")})
        self.assertEqual(r.json(), {"transcript": "moghrey mie"})

    def test_english_uses_the_english_transcriber(self):
        r = client_for().post("/transcribe_en", files={"file": ("clip.wav", b"RIFF....", "audio/wav")})
        self.assertEqual(r.json(), {"transcript": "good morning"})

    def test_no_files_is_400(self):
        self.assertEqual(client_for().post("/transcribe").status_code, 400)

    def test_unsupported_type_is_400(self):
        r = client_for().post("/transcribe", files={"file": ("notes.txt", b"hello", "text/plain")})
        self.assertEqual(r.status_code, 400)

    def test_slow_transcription_is_a_per_file_timeout(self):
        client = client_for(loaded_registry(asr=FakeTranscriber(delay=0.5)), transcribe_timeout=0.1)
        r = client.post("/transcribe", files={"file": ("clip.wav", b"RIFF....", "audio/wav")})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()["detail"], "Transcription timeout (max 0.1s)")

    def test_several_files_report_each_result(self):
        r = client_for().post("/transcribe", files=[("files", ("a.wav", b"RIFF", "audio/wav")),
                                                    ("files", ("b.txt", b"hi", "text/plain"))])
        results = r.json()["results"]
        self.assertEqual(results[0], {"filename": "a.wav", "transcript": "moghrey mie"})
        self.assertIn("Unsupported", results[1]["error"])

    def test_unloaded_transcriber_is_503(self):
        client = client_for(loaded_registry(asr=BrokenEngine()))
        r = client.post("/transcribe", files={"file": ("clip.wav", b"RIFF....", "audio/wav")})
        self.assertEqual(r.status_code, 503)


class TimestampRestartTest(unittest.TestCase):
    """Jobs saved before a restart are served again after it."""

    def test_saved_jobs_survive_a_restart(self):
        import backend.main as main
        from backend.tests.test_timestamp_store import make_job

        jobs_dir = tempfile.mkdtemp(prefix="ts-jobs-")
        done = make_job(jobs_dir, "1" * 32, "done", created=1)
        done["results"] = ["words_csv"]
        from backend import timestamp_store
        timestamp_store.save(jobs_dir, "1" * 32, done)
        make_job(jobs_dir, "2" * 32, "running", created=2)   # inputs gone -> resubmit

        old_dir = main.TIMESTAMP_JOBS_DIR
        main.TIMESTAMP_JOBS_DIR = jobs_dir
        main._timestamp_jobs.clear()
        try:
            with client_for() as client:   # `with` runs startup, as a real restart does
                self.assertEqual(client.get("/timestamp/" + "1" * 32).json()["results"], ["words_csv"])
                interrupted = client.get("/timestamp/" + "2" * 32).json()
                self.assertEqual(interrupted["status"], "error")
                self.assertIn("server restart", interrupted["error"])
        finally:
            main.TIMESTAMP_JOBS_DIR = old_dir
            main._timestamp_jobs.clear()


if __name__ == "__main__":
    unittest.main()
