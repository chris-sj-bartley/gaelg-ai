"""NLLB-200 distilled 600M, fine-tuned for Manx ↔ English (one model per direction)."""
import logging

from backend.engines import Translator

logger = logging.getLogger(__name__)

# direction -> (source language code, target language code)
_LANGS = {"gv2en": ("glv_Latn", "eng_Latn"), "en2gv": ("eng_Latn", "glv_Latn")}


class NllbTranslator(Translator):
    def __init__(self, settings):
        super().__init__()
        self.settings = settings
        self._tokenizers = {}
        self._models = {}

    def load(self):
        import torch
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        device = torch.device(self.settings.nllb_device if torch.cuda.is_available() else "cpu")
        for direction, (src_lang, _) in _LANGS.items():
            model_dir = str(self.settings.nllb_checkpoints / direction / "best")
            logger.info("Loading NLLB %s → %s ...", direction, device)
            self._tokenizers[direction] = AutoTokenizer.from_pretrained(model_dir, src_lang=src_lang)
            self._models[direction] = AutoModelForSeq2SeqLM.from_pretrained(model_dir).to(device).eval()

    def translate(self, direction, text):
        import torch

        tokenizer, model = self._tokenizers[direction], self._models[direction]
        inputs = tokenizer(text, return_tensors="pt", padding=True, truncation=True, max_length=256)
        inputs = inputs.to(next(model.parameters()).device)
        with torch.no_grad():
            output_ids = model.generate(
                **inputs,
                forced_bos_token_id=tokenizer.convert_tokens_to_ids(_LANGS[direction][1]),
                num_beams=5,
                max_length=256,
            )
        translation = tokenizer.decode(output_ids[0], skip_special_tokens=True).strip()
        logger.info("Translated (%s): %d chars → %d chars", direction, len(text), len(translation))
        return translation
