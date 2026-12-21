"""CPU inference for the Orry Matcha + Vocos releases.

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
import unicodedata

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


def speakable(text):
    """Reduce an English span (raw source text, e.g. "Dr.", "J.K.", "café") to the
    a-z, space, apostrophe and hyphen alphabet the voice accepts."""
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z'\- ]", " ", ascii_text.lower())).strip()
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


def english_ready(manifest, approved=""):
    """Whether a release may speak English spans with its English voice.

    A bilingual release (0.4.0) qualifies when it was built from committed source and its
    English evaluation is not pending. ``approved`` (ORRY_ENGLISH_APPROVED) names one version
    whose English Chris has approved by ear despite those checks (0.4.0, 2026-12-21).
    """
    version = manifest.get("version")
    if version != "0.4.0":
        return False
    if approved and approved == version:
        return True
    status = str((manifest.get("english_quality") or {}).get("status", "")).lower()
    return manifest.get("source_dirty") is False and "pending" not in status


class OrryEngine:
    def __init__(self, release_dir, threads=1, english_approved=""):
        self.release_dir = os.path.abspath(release_dir)
        self.voice_dir = os.path.join(self.release_dir, "voice")
        self.normaliser_dir = os.path.join(self.release_dir, "normaliser")
        manifest_path = os.path.join(self.release_dir, "release.json")
        with open(manifest_path, encoding="utf-8") as f:
            self.manifest = json.load(f)
        self.version = self.manifest.get("version")
        if self.version not in ("0.2.0", "0.3.0", "0.4.0"):
            raise ValueError(f"Unsupported Orry release version {self.version!r}")
        self._verify_files(manifest_path)
        self.supports_english = english_ready(self.manifest, english_approved)
        if self.supports_english and english_approved == self.version:
            logger.warning("Orry %s speaks English by approval (ORRY_ENGLISH_APPROVED), not by its release checks: "
                           "source_dirty=%s, english_quality=%r", self.version, self.manifest.get("source_dirty"),
                           (self.manifest.get("english_quality") or {}).get("status"))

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
        voice = self.manifest.get("voice", {})
        self.synthesis = self.manifest.get("synthesis") or voice.get("synthesis") or {
            "temperature": 0.667, "length_scale": 1.0,
        }
        logger.info("Orry %s sessions loaded in %.2fs", self.version, time.perf_counter() - started)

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
            if isinstance(value, dict) and value.get("sha256"):
                algorithm, digest = "sha256", value["sha256"]
            elif isinstance(value, dict):
                algorithm, digest = "md5", value.get("md5", value.get("md5sum"))
            else:
                algorithm, digest = "md5", value
            if not digest:
                raise ValueError("Orry release checksum missing: " + relative)
            path = os.path.join(self.release_dir, relative)
            if not os.path.isfile(path):
                raise FileNotFoundError("Orry release file missing: " + relative)
            actual = hashlib.new(algorithm)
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
        if self.version == "0.4.0":
            mask = np.zeros(x.shape, dtype=np.float32)
            return self._synthesize_encoded(x, mask, speed)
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

    def _synthesize_encoded(self, x, english_mask, speed):
        scales = np.asarray([
            self.synthesis["temperature"],
            self.synthesis["length_scale"] / speed,
        ], dtype=np.float32)
        mel = self.matcha.run(["mel"], {
            "x": x,
            "x_lengths": np.asarray([x.shape[1]], dtype=np.int64),
            "english_mask": english_mask,
            "scales": scales,
        })[0]
        return self.vocos.run(["wav"], {"mel": mel})[0].reshape(-1).clip(-1, 1)

    def synthesize_encoded(self, x, english_mask, speed):
        """Synthesize pre-encoded Matcha IDs and their aligned 0/1 language mask."""
        if not self.supports_english:
            raise ValueError("Bilingual Orry is not enabled for this release")
        token_ids = np.asarray(x, dtype=np.int64).reshape(1, -1)
        language_mask = np.asarray(english_mask, dtype=np.float32).reshape(1, -1)
        if token_ids.shape != language_mask.shape or not token_ids.shape[1]:
            raise ValueError("Encoded Matcha IDs and language mask must have equal non-zero lengths")
        return self._synthesize_encoded(token_ids, language_mask, speed), 22050

    def synthesize(self, text, speed):
        """Return mono float audio at 22050 Hz, preserving Normaliser breaks.

        English spans are spoken by the same voice. This release has no English
        training, so they sound poor until a bilingual export ships (ADR 0003).
        """
        chunks = _arrange_chunks(self.normaliser.normalise(text), speed)
        if self.version == "0.4.0" and any(
            part["lang"] != "gv" for chunk in chunks for part in chunk["parts"]
        ):
            raise ValueError("English text requires browser phonemisation and a language mask")
        audio_chunks = []
        for index, chunk in enumerate(chunks):
            for part in chunk["parts"]:
                words = part["text"] if part["lang"] == "gv" else speakable(part["text"])
                if words:
                    audio_chunks.append(self._manx_audio(words, speed))
            pause = chunk["pause_ms"] / 1000
            if index < len(chunks) - 1 and audio_chunks and pause:
                audio_chunks.append(np.zeros(round(22050 * pause), dtype=np.float32))
        if not audio_chunks:
            raise ValueError("Text contains no speech after Manx normalisation")
        return np.concatenate(audio_chunks), 22050

