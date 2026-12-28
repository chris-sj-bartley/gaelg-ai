"""Translation with the R7 package: NLLB fine-tuned for Manx ↔ English (one model per direction).

The package's nllb_infer.py splits text into sentences and keeps line breaks, so it
gets the user's whole text.
"""
import importlib.util
import logging

from backend.engines import Translator

logger = logging.getLogger(__name__)


class NllbTranslator(Translator):
    def __init__(self, settings):
        super().__init__()
        self.settings = settings
        self._translator = None

    def load(self):
        import torch

        script = self.settings.nllb_package / "nllb_infer.py"
        spec = importlib.util.spec_from_file_location("nllb_infer", script)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        device = self.settings.nllb_device if torch.cuda.is_available() else "cpu"
        translator = module.Translator(device=device)
        for direction in self.DIRECTIONS:
            logger.info("Loading NLLB %s → %s ...", direction, device)
            translator._load(direction)  # it would otherwise load on the first request
        self._translator = translator

    def translate(self, direction, text):
        translation = self._translator.translate(text, direction)
        logger.info("Translated (%s): %d chars → %d chars", direction, len(text), len(translation))
        return translation
