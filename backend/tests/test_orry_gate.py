"""When a release may speak English (backend/orry_tts.py english_ready)."""
import unittest

from backend.orry_tts import english_ready
from backend.settings import Settings

CLEAN = {"version": "0.4.0", "source_dirty": False, "english_quality": {"status": "passed"}}
UNEVALUATED = {"version": "0.4.0", "source_dirty": True,
               "english_quality": {"status": "pending held-out English CER/WER"}}


class EnglishReadyTest(unittest.TestCase):
    def test_a_clean_evaluated_bilingual_release_speaks_english(self):
        self.assertIs(english_ready(CLEAN), True)

    def test_a_dirty_or_unevaluated_release_does_not(self):
        self.assertIs(english_ready(UNEVALUATED), False)
        self.assertIs(english_ready({**CLEAN, "source_dirty": True}), False)
        self.assertIs(english_ready({**CLEAN, "english_quality": {"status": "pending UTMOS"}}), False)

    def test_an_approval_for_that_version_overrides_the_checks(self):
        self.assertIs(english_ready(UNEVALUATED, approved="0.4.0"), True)

    def test_an_approval_for_another_version_does_not(self):
        self.assertIs(english_ready(UNEVALUATED, approved="0.5.0"), False)
        self.assertIs(english_ready(UNEVALUATED, approved=""), False)

    def test_manx_only_releases_never_speak_english_even_if_approved(self):
        self.assertIs(english_ready({"version": "0.2.0", "source_dirty": False}, approved="0.2.0"), False)

    def test_the_approval_is_read_from_the_environment(self):
        self.assertEqual(Settings.from_env({}).orry_english_approved, "")
        self.assertEqual(Settings.from_env({"ORRY_ENGLISH_APPROVED": "0.4.0"}).orry_english_approved, "0.4.0")


if __name__ == "__main__":
    unittest.main()
