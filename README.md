# Gaelg AI

A web platform for Manx Gaelic (Gaelg) language technology, providing speech synthesis, speech recognition, translation and transcript timestamping.

**Live site:** [gaelgai.im](https://gaelgai.im)

---

## Features

- **TTS — Text-to-Speech**: Synthesises Manx text with Orry v2 (Normaliser + Matcha-TTS + Vocos) on CPU. English spans use the legacy v1 voice plus voice conversion; v1 remains available as an API fallback (see `docs/adr/0001-orry-v2-serving.md`).
- **ASR — Automatic Speech Recognition**: Transcribes spoken Manx Gaelic with a fine-tuned Whisper large-v3 model; English uses stock Whisper.
- **MT — Machine Translation**: Translates between Manx Gaelic and English using NLLB-200 distilled 600M (both directions).
- **Timestamping**: Aligns a Manx recording with its transcript to word or phrase level (runs as a subprocess job).
- **VC — Voice Conversion**: Applied to v1 and English-span output for privacy. The live converter is a Seed-VC sidecar on `127.0.0.1:8100`, reached through the `converter.py` shim in `VC_ROOT`; the original kNN-VC converter is kept beside it as the revert path.

## Architecture

| Component | Model | Device |
|---|---|---|
| TTS (primary) | Orry v2: Matcha-TTS + Vocos ONNX | CPU |
| TTS (fallback, English spans) | Grad-TTS (graphemic) + HiFi-GAN | `cuda:0` |
| ASR | Whisper large-v3 (fine-tuned Manx; stock English) | `cuda:1` |
| MT | NLLB-200 distilled 600M | `cuda:0` |
| VC | Seed-VC sidecar (kNN-VC as fallback) | separate service |

The backend is a FastAPI application served by Uvicorn as a user-level systemd service (`manx-tts`). The frontend in `frontend/` is the source of truth for the public site; `scripts/deploy-frontend.sh` syncs it to the nginx proxy that serves gaelgai.im.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/synthesize` | Text-to-speech (`engine: "v1"` selects the fallback) |
| `GET` | `/audio/{filename}` | Retrieve synthesised audio |
| `POST` | `/transcribe` | Manx speech-to-text (single or multiple files) |
| `POST` | `/transcribe_en` | English speech-to-text |
| `POST` | `/translate` | Text translation (gv→en or en→gv) |
| `POST` | `/timestamp` | Start a timestamping job (audio + transcript) |
| `GET` | `/timestamp/{job_id}` | Job status |
| `GET` | `/timestamp/{job_id}/result` | Job output (CSV / SRT / TXT) |
| `POST` | `/feedback` | Site feedback |
| `GET` | `/health` | Overall status, required engines and per-model availability |
| `GET` | `/gpu-status` | GPU memory usage |

`/health` reports `unhealthy` only when an engine the service needs is down; switched-off engines (e.g. `ORRY_TTS_ENABLED=false`) don't count. `healthcheck.sh` restarts the service on `unhealthy`.

## Project Structure

```
web_platform/
├── backend/
│   ├── main.py              # FastAPI application
│   ├── orry_tts.py          # Orry v2 engine
│   ├── health.py            # Which engines /health requires
│   └── tests/               # Unit tests (python -m unittest discover -s backend/tests)
├── frontend/                # Public site (index.html, privacy.html, static/)
├── scripts/                 # Deploy, smoke, housekeeping and health-watch scripts
├── docs/                    # ADRs, Orry notes, ops handover, archive
├── telegram_bot.py          # Telegram monitoring bot (long-polling service)
├── healthcheck.sh           # Cron health check and auto-restart
├── manx-tts-user.service    # Systemd user unit for the backend
├── gaelg-bot.service        # Systemd user unit for the Telegram bot
├── requirements.txt         # Pinned backend dependencies (Python 3.8)
└── .env                     # Credentials (not committed)
```

## Deployment

Requires a `.env` file with:
```
TELEGRAM_TOKEN=...
TELEGRAM_CHAT_ID=...
```

Install the user services:
```bash
cp manx-tts-user.service ~/.config/systemd/user/manx-tts.service
cp gaelg-bot.service ~/.config/systemd/user/gaelg-bot.service
systemctl --user daemon-reload
systemctl --user enable --now manx-tts gaelg-bot
loginctl enable-linger
```

Deploy the frontend with `scripts/deploy-frontend.sh` (`--dry-run` first). It never deletes files on the server, so remove dropped assets there by hand.
