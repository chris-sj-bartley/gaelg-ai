# Orry TTS serving

Orry (Matcha-TTS + Vocos, with its own Manx Normaliser) is the platform's only synthesis voice: one male voice, no voice conversion. The v1 voice (graphemic Grad-TTS + HiFi-GAN + voice conversion) was removed on 2026-12-20; see `docs/adr/0003-orry-is-the-only-voice.md`.

## Serving implementation

1. Keep the release outside the repository at `ORRY_RELEASE_DIR` (default `/exp/exp1/acp24csb/model_instances/orry-0.2.0`).
2. At startup, verify every file against `release.json`, load the Python Normaliser, and create CPU ONNX sessions with one inference thread by default (`ORRY_ONNX_THREADS`).
3. `POST /synthesize` takes `text` and `speed`. Manx and any English spans the Normaliser marks are both spoken by Orry; English spans are first reduced to the voice's a–z alphabet (`backend/orry_tts.py: speakable`).
4. `ORRY_TTS_ENABLED=false` switches synthesis off; `/synthesize` then returns 503 and `/health` stops requiring it.

## Releases

- **0.2.0** (2026-12-16, `manx_tts` d2eef2c6): Manx-only CHR-111 voice on a LibriTTS 2518 base. Deployed.
- **0.3.0** (2026-12-18, `manx_tts` 0cdcc0d3): byte-identical voice and Normaliser files to 0.2.0; only the manifest differs. Copied to `model_instances/orry-0.3.0`, not deployed.
- **Bilingual voice**: trained in `manx_tts` (`bilingual-voice`: English adapters on frozen Manx weights, English read as espeak-ng `en-gb` phonemes with a language flag) but not yet exported to ONNX. Adopting it needs a new release with the extra graph inputs and espeak-ng on cassini. Until then English is read by the Manx-trained voice and sounds poor.

## Cassini validation (0.2.0)

All 16 payload md5 values match the manifest. Both bundled Normaliser engines pass all 219 cases with `currentYear=2026`. The platform uses the symbol IDs from Orry's browser reference and does not need the Matcha Python package. ONNX Runtime 1.19.2 is installed in the service venv and pinned in `requirements.txt` for Python 3.8.

Direct CPU synthesis loaded the graph sessions in 2.56 s and returned first audio 2.99 s after process start. Three sample utterances produced 22.05 kHz audio, with warm RTFs of 0.18–0.24. Peak process RSS after both graphs were loaded and used was 381,216 KiB (single process, not a concurrent ASR/MT load test).
