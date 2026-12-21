"""Engines: models the platform loads once and keeps in memory (GLOSSARY.md).

Each kind has a small interface named for what it does. The Registry loads them
at startup, one failure not stopping the rest, and hands out only ready ones.
Model libraries (torch, transformers, onnxruntime) are imported inside each
engine's load(), so this package and backend.main import without them.
"""
import logging

logger = logging.getLogger(__name__)


class EngineUnavailable(Exception):
    def __init__(self, key, reason):
        super().__init__(f"{key} unavailable: {reason}")
        self.key = key
        self.reason = reason


class Engine:
    """Loaded once by the Registry; `ready` and `error` describe the outcome."""

    def __init__(self):
        self.ready = False
        self.error = None

    def load(self):
        raise NotImplementedError


class Synthesizer(Engine):
    supports_encoded = False

    def synthesize(self, text, speed, output_path):
        """Speak text at speed (0.5–1.5) into a 16-bit WAV at output_path."""
        raise NotImplementedError

    def synthesize_encoded(self, x, english_mask, speed, output_path):
        """Speak Matcha token IDs with a parallel 0/1 English language mask."""
        raise NotImplementedError


class Transcriber(Engine):
    def transcribe(self, audio_path):
        """Return the transcript of an audio file in any format ffmpeg reads."""
        raise NotImplementedError


class Translator(Engine):
    DIRECTIONS = ("gv2en", "en2gv")

    def translate(self, direction, text):
        """Translate text; direction is one of DIRECTIONS."""
        raise NotImplementedError


class Registry:
    """The platform's engines by status key: tts, asr, asr_en, mt."""

    def __init__(self, engines, disabled=()):
        self._engines = dict(engines)
        self._disabled = set(disabled)
        for key in self._disabled:
            self._engines[key].error = "disabled by configuration"

    def load_all(self):
        """Load every enabled engine; one that fails leaves the others serving."""
        for key, engine in self._engines.items():
            if key in self._disabled:
                logger.info("%s disabled by configuration", key)
                continue
            try:
                engine.load()
                engine.ready, engine.error = True, None
                logger.info("✓ %s loaded", key)
            except Exception as e:
                engine.ready, engine.error = False, str(e)
                logger.exception("✗ %s failed to load", key)

    def enabled(self, key):
        return key not in self._disabled

    def status(self):
        return {key: engine.ready for key, engine in self._engines.items()}

    def errors(self):
        return {key: engine.error for key, engine in self._engines.items() if engine.error}

    def get(self, key):
        """The engine under key, or EngineUnavailable if it isn't ready."""
        engine = self._engines[key]
        if not engine.ready:
            raise EngineUnavailable(key, engine.error or "not loaded")
        return engine


def build_registry(settings):
    """The production engines, unloaded."""
    from backend.engines.nllb import NllbTranslator
    from backend.engines.orry import OrrySynthesizer
    from backend.engines.whisper import EnglishTranscriber, ManxTranscriber

    return Registry(
        {
            "tts": OrrySynthesizer(settings),
            "asr": ManxTranscriber(settings),
            "asr_en": EnglishTranscriber(settings),
            "mt": NllbTranslator(settings),
        },
        disabled=() if settings.orry_enabled else ("tts",),
    )
