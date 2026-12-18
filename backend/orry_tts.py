"""CPU inference for the Orry 0.2.0 Matcha + Vocos release.

The model release is installed separately from the source tree. See docs/ORRY_TTS_V2.md.
"""
import hashlib
import importlib.util
import json
import logging
import os
import re
import sys
import time

import numpy as np

logger = logging.getLogger(__name__)

# Matcha symbol table copied from manx-reader's offscreen.js. Orry's Normaliser
# restricts voice input to a-z, spaces, apostrophe and hyphen; those symbols map
# identically to Matcha's basic_cleaners + text_to_sequence path.
_SYMBOLS = [
    "_", *list(";:,.!?¡¿—…\"«»“” "),
    *list("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"),
    *list("ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'̩'ᵻ"),
    "-",
]
_SYMBOL_IDS = {symbol: index for index, symbol in enumerate(_SYMBOLS)}
_PAUSE_MS = {"clause": 150, "sentence": 400, "block": 700}
_MIN_WORDS = 3
_FIRST_MAX_WORDS = 15


def _words(chunk):
    return [word for part in chunk["parts"] for word in part["text"].split()]


def _join_parts(parts):
    joined = []
    for part in parts:
        if joined and joined[-1]["lang"] == part["lang"]:
            joined[-1]["text"] += " " + part["text"]
        else:
            joined.append(dict(part))
    return joined


def _merge_chunks(a, b):
    return {**a, "parts": _join_parts(a["parts"] + b["parts"]), "break": b["break"]}


def _halve_chunk(chunk):
    words = [
        {"lang": part["lang"], "text": word}
        for part in chunk["parts"]
        for word in part["text"].split()
    ]
    middle = len(words) // 2
    first = {**chunk, "parts": _join_parts(words[:middle]), "break": "none"}
    second = {**chunk, "parts": _join_parts(words[middle:])}
    return [first, second]


def _arrange_chunks(chunks, rate):
    """Port Orry's reading-plan arrange() rules for short chunks and pauses."""
    out, sentence, acc = [], [], None
    for i, chunk in enumerate(chunks):
        acc = _merge_chunks(acc, chunk) if acc else chunk
        if len(_words(acc)) >= _MIN_WORDS:
            sentence.append(acc)
            acc = None
        if chunk["break"] == "clause" and i < len(chunks) - 1:
            continue
        if acc:
            sentence.append(_merge_chunks(sentence.pop(), acc) if sentence else acc)
        out.extend(sentence)
        sentence, acc = [], None
    while out and len(_words(out[0])) > _FIRST_MAX_WORDS:
        out[0:1] = _halve_chunk(out[0])
    for chunk in out:
        chunk["pause_ms"] = round(_PAUSE_MS[chunk["break"]] / rate)
    return out


class OrryEngine:
    def __init__(self, release_dir, threads=1):
        self.release_dir = os.path.abspath(release_dir)
        self.voice_dir = os.path.join(self.release_dir, "voice")
        self.normaliser_dir = os.path.join(self.release_dir, "normaliser")
        manifest_path = os.path.join(self.release_dir, "release.json")
        with open(manifest_path, encoding="utf-8") as f:
            self.manifest = json.load(f)
        if self.manifest.get("version") != "0.2.0":
            raise ValueError("Expected Orry release version 0.2.0")
        self._verify_files(manifest_path)

        normalise_path = os.path.join(self.normaliser_dir, "normalise.py")
        spec = importlib.util.spec_from_file_location("orry_normalise", normalise_path)
        normalise_module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = normalise_module
        spec.loader.exec_module(normalise_module)
        self.normaliser = normalise_module.Normaliser()

        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = int(threads)
        options.inter_op_num_threads = 1
        # Load lazily at startup rather than blocking import of the rest of the API.
        started = time.perf_counter()
        self.matcha = ort.InferenceSession(
            os.path.join(self.voice_dir, "matcha.onnx"), options,
            providers=["CPUExecutionProvider"],
        )
        self.vocos = ort.InferenceSession(
            os.path.join(self.voice_dir, "vocos.onnx"), options,
            providers=["CPUExecutionProvider"],
        )
        self.synthesis = self.manifest.get("synthesis") or self.manifest["voice"]["synthesis"]
        logger.info("Orry 0.2.0 sessions loaded in %.2fs", time.perf_counter() - started)

    def _verify_files(self, manifest_path):
        expected = self.manifest.get(
            "files", self.manifest.get("md5", self.manifest.get("checksums"))
        )
        if isinstance(expected, list):
            expected = {
                item.get("path"): item
                for item in expected
                if isinstance(item, dict) and item.get("path")
            }
        if not isinstance(expected, dict):
            raise ValueError("release.json must contain a file-to-md5 mapping")
        # Release manifests may list paths relative to the release root or contain
        # records with an explicit md5 field.
        checked = 0
        for relative, value in expected.items():
            if relative == "release.json":
                continue
            digest = (
                value.get("md5", value.get("md5sum"))
                if isinstance(value, dict) else value
            )
            path = os.path.join(self.release_dir, relative)
            if not os.path.isfile(path):
                raise FileNotFoundError("Orry release file missing: " + relative)
            actual = hashlib.md5()
            with open(path, "rb") as f:
                for block in iter(lambda: f.read(1024 * 1024), b""):
                    actual.update(block)
            if actual.hexdigest().lower() != str(digest).lower():
                raise ValueError("Orry release checksum mismatch: " + relative)
            checked += 1
        # Don't leave an unused local warning in the deployment logs: this also
        # makes clear that a manifest covering no payload is not accepted.
        if checked == 0:
            raise ValueError("release.json contains no payload checksums")

    def _manx_audio(self, text, speed):
        # basic_cleaners lowercases and collapses whitespace. The Normaliser
        # has already transliterated text to Matcha's supported input alphabet.
        cleaned = re.sub(r"\s+", " ", text.lower())
        try:
            sequence = [_SYMBOL_IDS[character] for character in cleaned]
        except KeyError as exc:
            raise ValueError("Normaliser emitted a character outside Matcha's symbol table") from exc
        interspersed = [0]
        for symbol_id in sequence:
            interspersed.extend((symbol_id, 0))
        x = np.asarray([interspersed], dtype=np.int64)
        scales = np.asarray([
            self.synthesis["temperature"],
            self.synthesis["length_scale"] / speed,
        ], dtype=np.float32)
        mel = self.matcha.run(None, {
            "x": x,
            "x_lengths": np.asarray([x.shape[1]], dtype=np.int64),
            "scales": scales,
        })[0]
        return self.vocos.run(None, {"mel": mel})[0].reshape(-1).clip(-1, 1)

    def synthesize(self, text, speed, english_synthesizer=None):
        """Return mono float audio at 22050 Hz, preserving Normaliser breaks.

        English spans use the legacy platform synthesis callback (and therefore
        its mandatory voice conversion) until a same-voice English model exists.
        """
        from scipy.io import wavfile
        import tempfile

        chunks = _arrange_chunks(self.normaliser.normalise(text), speed)
        audio_chunks = []
        for index, chunk in enumerate(chunks):
            for part in chunk["parts"]:
                if part["lang"] == "gv":
                    audio_chunks.append(self._manx_audio(part["text"], speed))
                elif english_synthesizer is not None:
                    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
                        english_synthesizer(part["text"], tmp.name)
                        rate, data = wavfile.read(tmp.name)
                    was_integer = np.issubdtype(data.dtype, np.integer)
                    if data.ndim == 2:
                        data = data.mean(axis=1)
                    data = data.astype(np.float32)
                    if was_integer:
                        data /= 32768.0
                    if rate != 22050:
                        from scipy.signal import resample_poly
                        from math import gcd
                        factor = gcd(rate, 22050)
                        data = resample_poly(data, 22050 // factor, rate // factor)
                    audio_chunks.append(np.asarray(data, dtype=np.float32))
            pause = chunk["pause_ms"] / 1000
            if index < len(chunks) - 1 and audio_chunks and pause:
                audio_chunks.append(np.zeros(round(22050 * pause), dtype=np.float32))
        if not audio_chunks:
            raise ValueError("Text contains no speech after Manx normalisation")
        return np.concatenate(audio_chunks), 22050

