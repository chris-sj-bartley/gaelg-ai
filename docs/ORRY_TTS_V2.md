# Orry TTS v2 serving

## Existing v1 path

`POST /synthesize` previously ran graphemic Grad-TTS + HiFi-GAN followed by mandatory kNN-VC. Orry v2 is Matcha-TTS + Vocos and has its own Manx Normaliser. It is one male voice and uses no conversion for Manx output.

## Serving implementation

1. Keep the 0.2.0 release outside the repository at `ORRY_RELEASE_DIR` (default `/exp/exp1/acp24csb/model_instances/orry-0.2.0`).
2. At startup, verify every file against `release.json`, load the Python Normaliser, and create CPU ONNX sessions with one inference thread by default.
3. Orry is the default API and website voice. The UI presents one male voice and a speed control. Legacy v1 remains available to API callers as `engine: "v1"` and handles English spans through its male voice plus conversion.
4. Same-voice English and on-device/hybrid inference remain later work.

## Cassini validation

The release manifest identifies version 0.2.0 and source commit `d2eef2c6dd5792644ce3bc7528e1a0b6207fd43a`; all 16 payload md5 values match. Both bundled Normaliser engines pass all 219 cases with `currentYear=2026`. The platform uses the symbol IDs from Orry's browser reference and does not need the Matcha Python package. ONNX Runtime 1.19.2 is installed in the service venv and pinned in both requirements files for Python 3.8.

Direct CPU synthesis loaded the graph sessions in 2.56 s and returned first audio 2.99 s after process start. Three sample utterances produced 22.05 kHz audio, with warm RTFs of 0.18–0.24. Peak process RSS after both graphs were loaded and used was 381,216 KiB. This was a single-process measurement, not a concurrent ASR/MT load test. The Titan listening-reference directory was not present on this host, so subjective comparison against those wavs remains outstanding.

Chris explicitly authorized replacing the public v1 default with Orry on 2026-12-18. The v1 API engine remains available for rollback.
