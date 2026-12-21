# Bilingual Orry 0.4.0 goes live on Chris's approval, before its English evaluation

Orry 0.4.0 speaks English spans in English (espeak-ng `en-gb` phonemes in the browser, a per-token language mask to the voice), with the Manx detector deciding which text is English. Its manifest says it was built from uncommitted `manx_tts` source (`source_dirty: true`) and that its English evaluation is pending (held-out English CER/WER, speaker similarity, UTMOSv2, browser WASM timing). The platform's gate (`backend/orry_tts.py: english_ready`) refuses English for such a release. Chris listened to mixed, English-only and acronym samples and approved it for the live site (2026-12-21), so `ORRY_ENGLISH_APPROVED=0.4.0` turns English on for that version only; the engine logs a warning at startup saying it is speaking English by approval.

## Considered options

- **Wait for a clean, evaluated 0.4.0 rebuild**: the gate's default. Rejected for now: the voice already sounds right to a Manx speaker, and the rebuild only changes provenance and adds numbers.
- **Drop the gate**: rejected. The next release should go live by passing its checks; the approval names one version so it cannot carry over.

## Consequences

- When `manx_tts` ships a clean, evaluated bilingual release, deploy it and remove `ORRY_ENGLISH_APPROVED` from the service.
- Names and places follow the detector's name rule (manx-reader `names-english`): names are English unless Manx; English forms of place names (Port Erin, Ballaugh) are English.
