"""Whisper large-v3 transcribers: Manx (fine-tuned checkpoint) and English (stock)."""
import logging
import os
import subprocess
import tempfile
from pathlib import Path

from backend.engines import Transcriber

logger = logging.getLogger(__name__)


def normalise_audio(input_path):
    """Convert any audio file to 16 kHz mono 16-bit PCM WAV via ffmpeg.
    Returns the path of a temp file the caller must delete."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as out:
        out_path = out.name
    try:
        result = subprocess.run(
            [
                "ffmpeg", "-y",
                "-err_detect", "ignore_err",  # tolerate minor header issues
                "-i", input_path,
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",  # normalise loudness (quiet iOS mic etc.)
                "-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
                out_path,
            ],
            capture_output=True,
            timeout=30,
        )
        if result.returncode != 0:
            stderr_lines = result.stderr.decode(errors="replace").strip().splitlines()
            raise RuntimeError("ffmpeg normalisation failed: " + " | ".join(stderr_lines[-3:]))
        return out_path
    except Exception:
        if os.path.exists(out_path):
            os.unlink(out_path)
        raise


class _WhisperTranscriber(Transcriber):
    language = ""

    def __init__(self, settings):
        super().__init__()
        self.settings = settings
        self._model = None
        self._processor = None
        self._device = None
        self._fp16 = False

    def _snapshots(self):
        local = next((self.settings.whisper_hub / "whisper_checkpoint" / "models--openai--whisper-large-v3" / "snapshots").iterdir())
        hub = next((Path(self.settings.hf_home) / "hub" / "models--openai--whisper-large-v3" / "snapshots").iterdir())
        return local, hub

    def _base_model(self):
        from transformers import (
            WhisperFeatureExtractor,
            WhisperForConditionalGeneration,
            WhisperProcessor,
            WhisperTokenizer,
        )

        local, hub = self._snapshots()
        tokenizer = WhisperTokenizer.from_pretrained(hub)
        self._processor = WhisperProcessor(
            feature_extractor=WhisperFeatureExtractor.from_pretrained(local), tokenizer=tokenizer
        )
        return WhisperForConditionalGeneration.from_pretrained(local), tokenizer

    def transcribe(self, audio_path):
        import torch
        import torchaudio

        normalised = normalise_audio(audio_path)
        try:
            wav, sr = torchaudio.load(normalised)
        finally:
            os.unlink(normalised)
        if sr != 16000:
            wav = torchaudio.functional.resample(wav, sr, 16000)
        wav = wav.mean(0)  # mono

        features = self._processor(wav.numpy(), sampling_rate=16000, return_tensors="pt").input_features
        features = features.to(self._device)
        if self._fp16:
            features = features.half()
        with torch.no_grad():
            ids = self._model.generate(
                features,
                num_beams=4,
                max_new_tokens=444,
                no_repeat_ngram_size=3,   # break the repetition loops Whisper falls into
                repetition_penalty=1.1,   # on quiet / non-speech / hard audio (hallucination)
            )
        transcript = self._processor.tokenizer.decode(ids[0], skip_special_tokens=True).strip()
        logger.info("Transcribed (%s): %d chars", self.language, len(transcript))
        return transcript


class ManxTranscriber(_WhisperTranscriber):
    """Whisper large-v3 with the Manx fine-tuned checkpoint, fp16 on its GPU."""
    language = "gv"

    def load(self):
        import torch

        logger.info("Loading Manx Whisper → %s ...", self.settings.whisper_device)
        model, tokenizer = self._base_model()
        state = torch.load(self.settings.whisper_ckpt / "whisper.ckpt", map_location="cpu")
        state = {k: v for k, v in state.items() if k != "_mel_filters"}
        if "proj_out.weight" not in state and "model.decoder.embed_tokens.weight" in state:
            state["proj_out.weight"] = state["model.decoder.embed_tokens.weight"]
        model.load_state_dict(state, strict=True)
        model.generation_config.forced_decoder_ids = [
            (1, tokenizer.convert_tokens_to_ids("<|english|>")),
            (2, tokenizer.convert_tokens_to_ids("<|transcribe|>")),
        ]
        self._device = self.settings.whisper_device
        self._fp16 = True
        self._model = model.half().eval().to(self._device)  # fp16 on CPU first, then move ~3GB to GPU


class EnglishTranscriber(_WhisperTranscriber):
    """Stock Whisper large-v3 decoding English, for the Translate page mic.
    Falls back to CPU (fp32) when its GPU is unavailable."""
    language = "en"

    def load(self):
        import torch

        use_cuda = self.settings.whisper_device.startswith("cuda") and torch.cuda.is_available()
        self._device = self.settings.whisper_device if use_cuda else "cpu"
        self._fp16 = use_cuda
        logger.info("Loading English Whisper → %s ...", self._device)
        model, _ = self._base_model()
        model.generation_config.forced_decoder_ids = self._processor.get_decoder_prompt_ids(
            language="english", task="transcribe"
        )
        model = model.eval()
        if use_cuda:
            model = model.half()
        self._model = model.to(self._device)
