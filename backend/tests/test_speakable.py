import unittest

from backend.orry_tts import speakable


class SpeakableTest(unittest.TestCase):
    """English spans arrive as raw source text; the voice only reads a-z, space, ' and -."""

    def test_acronym_is_lowercased(self):
        self.assertEqual(speakable("AI"), "ai")

    def test_punctuation_becomes_word_breaks(self):
        self.assertEqual(speakable("J.K. Rowling"), "j k rowling")
        self.assertEqual(speakable("Dr."), "dr")

    def test_accents_are_stripped(self):
        self.assertEqual(speakable("Café Noël"), "cafe noel")

    def test_apostrophes_and_hyphens_survive(self):
        self.assertEqual(speakable("St John's well-known"), "st john's well-known")

    def test_nothing_speakable_is_empty(self):
        self.assertEqual(speakable("... !!"), "")


if __name__ == "__main__":
    unittest.main()
