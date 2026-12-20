# Orry is the only synthesis voice

Orry speaks every request, including any **English spans** its Normaliser marks; the v1 voice (graphemic Grad-TTS + HiFi-GAN) and voice conversion are removed everywhere (decided by Chris, 2026-12-20). The v1 route only ever voiced the rare spans the Normaliser marks as English (acronyms such as "AI"); whole English sentences were already read by Orry's Manx voice. Keeping a second, GPU-bound voice and a voice-conversion sidecar for that cost far more than it gave.

## Considered options

- **v1 as an explicit API fallback, and as the voice for English spans via mandatory voice conversion** (ADR 0001, 2026-12-18): dropped for the reasons above, and because those spans came out in a different voice from the Manx around them.
- **Keep v1 for English spans until a bilingual Orry ships**: rejected. A bilingual voice exists only as a PyTorch checkpoint in `manx_tts` (the `bilingual-voice` work); it has not been exported to ONNX, and it reads English as espeak-ng phonemes with a language flag, so adopting it is a separate change here. Orry release 0.3.0 is byte-identical to 0.2.0 apart from its manifest, so the platform stays on 0.2.0.

## Consequences

- English is read by the Manx-trained voice and sounds poor until the bilingual export ships; acronyms are spoken as words.
- `/synthesize` serves Orry only; `engine` and `gender` fields from old clients are ignored.
- The Orry model release stays outside Git, with manifest checksums verified at startup.
