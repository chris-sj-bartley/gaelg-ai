# ADR 0001: Serve Orry v2 as the primary TTS voice

## Status

Accepted — 2026-12-18

## Context

The platform's v1 voice is graphemic Grad-TTS + HiFi-GAN followed by kNN-VC. Orry v2 is a single male Matcha-TTS + Vocos voice with its own Manx Normaliser and no voice conversion for Manx. The ONNX graphs run on Cassini's CPU.

## Decision

- Serve Orry v2 by default from the platform API and website.
- Keep v1 available as an explicit API fallback (`engine: "v1"`).
- Route English spans through the existing v1 male voice and mandatory conversion until a bilingual Orry export exists.
- Keep the model release outside Git and verify its manifest checksums at startup.

## Consequences

- Orry has one male voice; the website has no gender selector.
- Cassini loads two ONNX sessions at startup and uses one CPU inference thread by default.
- On-device inference and same-voice English remain future work.
- Chris explicitly authorized public serving on 2026-12-18.
