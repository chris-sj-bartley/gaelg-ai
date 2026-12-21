"""Orry, the platform's only synthesis voice (docs/adr/0003-orry-is-the-only-voice.md)."""
import logging
import tempfile

from backend.engines import Synthesizer

logger = logging.getLogger(__name__)


class OrrySynthesizer(Synthesizer):
    def __init__(self, settings):
        super().__init__()
        self.settings = settings
        self._orry = None

    def load(self):
        from backend.orry_tts import OrryEngine

        self._orry = OrryEngine(self.settings.orry_release_dir, threads=self.settings.orry_threads,
                                english_approved=self.settings.orry_english_approved)
        logger.info("Orry %s loaded from %s", self._orry.manifest.get("version"), self.settings.orry_release_dir)
        if self.settings.orry_warmup:
            with tempfile.NamedTemporaryFile(suffix=".wav") as warm:
                self.synthesize("Fastyr mie", 1.0, warm.name)
            logger.info("Orry warm-up complete")

    @property
    def supports_encoded(self):
        return bool(self._orry and self._orry.supports_english)

    def synthesize(self, text, speed, output_path):
        import numpy as np
        from scipy.io.wavfile import write as wav_write

        audio, sample_rate = self._orry.synthesize(text, speed)
        wav_write(output_path, sample_rate, (np.clip(audio, -1, 1) * 32767).astype(np.int16))
        logger.info("Orry synthesized %d chars → %s", len(text), output_path)

    def synthesize_encoded(self, x, english_mask, speed, output_path):
        import numpy as np
        from scipy.io.wavfile import write as wav_write

        audio, sample_rate = self._orry.synthesize_encoded(x, english_mask, speed)
        wav_write(output_path, sample_rate, (np.clip(audio, -1, 1) * 32767).astype(np.int16))
        logger.info("Orry synthesized %d encoded tokens → %s", len(x), output_path)
