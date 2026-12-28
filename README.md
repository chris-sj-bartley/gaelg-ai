# Gaelg AI

A web platform for Manx Gaelic (Gaelg) language technology, providing speech synthesis, speech recognition, translation and transcript timestamping.

**Live site:** [gaelgai.im](https://gaelgai.im)

---

## Features

- **TTS — Text-to-Speech**: Synthesises Manx text with Orry (Normaliser + Matcha-TTS + Vocos) on CPU; Orry is the only voice and also reads English spans (see `docs/adr/0003-orry-is-the-only-voice.md`).
- **ASR — Automatic Speech Recognition**: Transcribes spoken Manx Gaelic with a fine-tuned Whisper large-v3 model; English uses stock Whisper.
- **MT — Machine Translation**: Translates between Manx Gaelic and English using R7, a fine-tuned NLLB model (both directions; CC-BY-NC 4.0, non-commercial use only).
- **Timestamping**: Aligns a Manx recording with its transcript to word or phrase level (runs as a subprocess job).

## Architecture

| Component | Model | Device |
|---|---|---|
| TTS | Orry: Matcha-TTS + Vocos ONNX | CPU |
| ASR | Whisper large-v3 (fine-tuned Manx; stock English) | `cuda:1` |
| MT | R7 (fine-tuned NLLB, float16) | `cuda:0` |

The backend is a FastAPI application served by Uvicorn as a user-level systemd service (`manx-tts`). The frontend in `frontend/` is the source of truth for the public site; `scripts/deploy-frontend.sh` syncs it to the nginx proxy that serves gaelgai.im.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/synthesize` | Text-to-speech with Orry (`text`, optional `speed` 0.5–1.5) |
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
│   ├── main.py              # FastAPI app: routes and create_app()
│   ├── engines/             # Engines (Orry, Whisper ×2, NLLB) and the Registry that loads them
│   ├── settings.py          # Configuration read from the environment
│   ├── orry_tts.py          # Orry ONNX inference + Normaliser glue
│   ├── health.py            # Which engines /health requires
│   ├── ratelimit.py         # Per-IP sliding-window rate limit
│   └── tests/               # Route tests with fake engines (python -m unittest discover -s backend/tests)
├── frontend/                # Public site (index.html, privacy.html, static/)
├── scripts/                 # Deploy, smoke-test and timestamper scripts
├── docs/                    # ADRs, Orry notes, archive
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

Deploy the backend with `scripts/deploy-backend.sh`: it pulls `master`, installs requirements and restarts `manx-tts`. Check it with `scripts/smoke.sh http://143.167.8.81:8000`.

Deploy the frontend with `scripts/deploy-frontend.sh` (`--dry-run` first). It never deletes files on the server, so remove dropped assets there by hand.
