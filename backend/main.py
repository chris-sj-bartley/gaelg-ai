"""
Manx Language Web Platform — FastAPI Backend
Engines (backend/engines, loaded at startup by the Registry):
  tts     Orry (Matcha-TTS + Vocos ONNX)          — CPU
  asr     Whisper large-v3 fine-tuned on Manx     — WHISPER_DEVICE (cuda:1)
  asr_en  Whisper large-v3, English               — WHISPER_DEVICE, CPU fallback
  mt      NLLB-200 distilled 600M (gv2en/en2gv)   — NLLB_DEVICE (cuda:0)
Model libraries are imported only inside engine load(), so this module imports
without them (CI tests run against fake engines).
"""

from fastapi import APIRouter, FastAPI, HTTPException, UploadFile, File, Form, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import asyncio
import uuid
import os
import tempfile
import logging
import logging.handlers
import subprocess
import time
from datetime import datetime
from typing import List, Optional

from backend.engines import EngineUnavailable, Translator, build_registry
from backend.health import health_report
from backend.jobs import audio_duration, run_engine_job
from backend.ratelimit import RateLimiter
from backend.settings import Settings
from backend import timestamp_store

# ---------------------------------------------------------------------------
# Logging setup — stdout (systemd journal) + rotating file
# ---------------------------------------------------------------------------

LOG_DIR      = os.environ.get("LOG_DIR", os.path.join(os.path.dirname(__file__), "..", "logs"))
LOG_FILE     = os.path.join(LOG_DIR, "gaelg-ai.log")
TRAFFIC_FILE = os.path.join(LOG_DIR, "traffic.log")
os.makedirs(LOG_DIR, exist_ok=True)

_fmt = logging.Formatter(
    fmt="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)

class _FlushingRotatingFileHandler(logging.handlers.RotatingFileHandler):
    """RotatingFileHandler that flushes after every record so logs are immediately visible."""
    def emit(self, record):
        super().emit(record)
        self.flush()

_file_handler = _FlushingRotatingFileHandler(
    LOG_FILE,
    maxBytes=10 * 1024 * 1024,   # 10 MB per file
    backupCount=7,                # Keep 7 rotated files (~70 MB max)
    encoding="utf-8",
)
_file_handler.setFormatter(_fmt)

_stream_handler = logging.StreamHandler()
_stream_handler.setFormatter(_fmt)

logging.basicConfig(level=logging.INFO, handlers=[_stream_handler, _file_handler])
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Traffic logging
# ---------------------------------------------------------------------------

import threading
_traffic_lock = threading.Lock()

def record_request(tech: str):
    """Increment today's request count for the given technology (tts/asr/mt)."""
    today = datetime.now().strftime("%Y-%m-%d")
    with _traffic_lock:
        # Read existing log
        lines = []
        if os.path.exists(TRAFFIC_FILE):
            with open(TRAFFIC_FILE, "r", encoding="utf-8") as f:
                lines = f.read().splitlines()

        # Find today's line or create it
        today_idx = None
        for i, line in enumerate(lines):
            if line.startswith(today):
                today_idx = i
                break

        def _safe_int(s):
            try:
                v = int(s.strip())
                return v if v >= 0 else 0
            except (ValueError, AttributeError):
                return 0

        if today_idx is None:
            counts = {"tts": 0, "asr": 0, "mt": 0}
        else:
            # Parse existing: "2026-04-09 | TTS: 5 | ASR: 2 | MT: 3 | Total: 10"
            counts = {"tts": 0, "asr": 0, "mt": 0}
            try:
                for part in lines[today_idx].split("|"):
                    part = part.strip()
                    if part.startswith("TTS:"):
                        counts["tts"] = _safe_int(part[4:])
                    elif part.startswith("ASR:"):
                        counts["asr"] = _safe_int(part[4:])
                    elif part.startswith("MT:"):
                        counts["mt"] = _safe_int(part[3:])
            except Exception:
                counts = {"tts": 0, "asr": 0, "mt": 0}  # Reset on corrupt line

        counts[tech] += 1
        total = sum(counts.values())
        new_line = f"{today} | TTS: {counts['tts']} | ASR: {counts['asr']} | MT: {counts['mt']} | Total: {total}"

        if today_idx is None:
            lines.append(new_line)
        else:
            lines[today_idx] = new_line

        with open(TRAFFIC_FILE, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")

# ---------------------------------------------------------------------------
# Housekeeping: output cleanup, disk space, GPU memory
# ---------------------------------------------------------------------------

def cleanup_old_outputs(settings):
    """Delete synthesised WAVs older than the output TTL."""
    try:
        cutoff_time = time.time() - settings.output_ttl_hours * 3600
        deleted_count = 0
        deleted_size = 0
        for filename in os.listdir(settings.output_dir):
            filepath = os.path.join(settings.output_dir, filename)
            # Only delete WAV files to avoid accidents
            if not os.path.isfile(filepath) or not filename.endswith(".wav"):
                continue
            if os.path.getmtime(filepath) < cutoff_time:
                try:
                    size = os.path.getsize(filepath)
                    os.unlink(filepath)
                    deleted_count += 1
                    deleted_size += size
                except Exception as e:
                    logger.warning(f"Failed to delete {filename}: {e}")
        if deleted_count > 0:
            logger.info(f"Output cleanup: deleted {deleted_count} files ({deleted_size / (1024 * 1024):.1f} MB)")
    except Exception as e:
        logger.exception(f"Output cleanup failed: {e}")


async def cleanup_loop(settings):
    """Background task: clean outputs and old timestamp jobs on an interval."""
    while True:
        try:
            # Sleep first to let startup finish
            await asyncio.sleep(settings.cleanup_interval_minutes * 60)
            cleanup_old_outputs(settings)
            cleanup_old_timestamp_jobs()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.exception(f"Cleanup loop error: {e}")


def check_disk_space(settings):
    """Free space where outputs are written. Returns (free_mb, enough_space)."""
    try:
        import shutil
        free_mb = shutil.disk_usage(settings.output_dir).free / (1024 * 1024)
        return free_mb, free_mb >= settings.min_disk_free_mb
    except Exception as e:
        logger.warning(f"Failed to check disk space: {e}")
        return None, True  # Assume OK if we can't check


def get_gpu_memory_info(device_id):
    """GPU memory usage for one CUDA device, or None without CUDA."""
    try:
        import torch
        if not torch.cuda.is_available():
            return None
        total = torch.cuda.get_device_properties(device_id).total_memory / (1024 ** 3)  # GB
        reserved = torch.cuda.memory_reserved(device_id) / (1024 ** 3)  # GB
        allocated = torch.cuda.memory_allocated(device_id) / (1024 ** 3)  # GB
        return {
            "device": f"cuda:{device_id}",
            "total_gb": total,
            "allocated_gb": allocated,
            "reserved_gb": reserved,
            "free_gb": total - allocated,
            "percent_used": (allocated / total) * 100 if total > 0 else 0,
        }
    except Exception as e:
        logger.warning(f"Failed to get GPU memory info: {e}")
        return None


def log_gpu_memory(settings, prefix=""):
    """Log memory for every GPU the engines use, warning above the threshold."""
    for device_id in settings.gpu_ids:
        info = get_gpu_memory_info(device_id)
        if info:
            msg = f"{prefix}GPU cuda:{device_id}: {info['allocated_gb']:.1f}GB / {info['total_gb']:.1f}GB ({info['percent_used']:.1f}%)"
            if info["percent_used"] > settings.gpu_warning_percent:
                logger.warning(f"⚠️  {msg} — concurrent requests may fail")
            else:
                logger.info(msg)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
# Routes reach engines, settings and the rate limiter through request.app.state,
# so tests can build an app around fake engines (see create_app).

router = APIRouter()

FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")

# One lock per engine type (run_engine_job holds it) — prevents GPU OOM under
# concurrent load. TTS + ASR can overlap (different devices); the two
# transcribers share asr_sem because they share a GPU.
tts_sem = asyncio.Semaphore(1)
asr_sem = asyncio.Semaphore(1)
mt_sem  = asyncio.Semaphore(1)


def _enforce_rate_limit(request: Request):
    ip = request.client.host if request.client else "unknown"
    allowed, retry_after = request.app.state.rate_limiter.check(ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded. Try again in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )


def _engine(request: Request, key: str, unavailable: str):
    """The ready engine under key, or a 503 that says why it isn't available."""
    try:
        return request.app.state.engines.get(key)
    except EngineUnavailable as e:
        raise HTTPException(status_code=503, detail=f"{unavailable}: {e.reason}")


class SynthesizeRequest(BaseModel):
    text: str
    speed: float = 1.1  # synthesis speed multiplier; 1.1 = 110%, clamped to 0.5–1.5 (50–150%)
    x: Optional[List[int]] = None
    english_mask: Optional[List[float]] = None
    class Config:
        json_schema_extra = {"example": {"text": "Fastyr mie, kys t'ou?", "speed": 1.1}}


@router.get("/health")
async def health_check(request: Request):
    """Report server health and engine availability."""
    engines = request.app.state.engines
    status = engines.status()
    report = health_report(status, engines.enabled("tts"))
    errors = engines.errors()
    return {
        "status": report["status"],
        "required": report["required"],
        "models": status,
        "errors": errors or None,
        # Non-gating: the timestamper is a Tool, not a resident engine, so it
        # must not affect the watched all-engines health signal above.
        "timestamp": timestamp_available(),
    }


@router.get("/gpu-status")
async def gpu_status(request: Request):
    """Report memory for every GPU the engines use."""
    settings = request.app.state.settings
    status = {f"cuda:{i}": get_gpu_memory_info(i) for i in settings.gpu_ids}
    status["warning_threshold_percent"] = settings.gpu_warning_percent
    return status


@router.get("/", response_class=HTMLResponse)
async def serve_frontend():
    index = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.isfile(index):
        with open(index) as f:
            return HTMLResponse(content=f.read())
    return HTMLResponse("<h1>Frontend not found. Place index.html in /frontend.</h1>")


@router.post("/synthesize")
async def synthesize(req: SynthesizeRequest, request: Request):
    _enforce_rate_limit(request)
    settings = request.app.state.settings
    tts = _engine(request, "tts", "TTS unavailable")

    free_mb, enough_space = check_disk_space(settings)
    if not enough_space:
        raise HTTPException(
            status_code=507,
            detail=f"Insufficient disk space (available: {free_mb:.0f}MB, required: {settings.min_disk_free_mb}MB)"
        )

    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text must not be empty.")
    if len(text) > 500:
        raise HTTPException(status_code=400, detail="Text too long (max 500 chars).")
    speed = max(0.5, min(1.5, req.speed))  # clamp to supported 50–150% range

    encoded = req.x is not None or req.english_mask is not None
    if encoded:
        if req.x is None or req.english_mask is None:
            raise HTTPException(status_code=400, detail="Encoded synthesis requires both x and english_mask.")
        if not req.x or len(req.x) > 8192:
            raise HTTPException(status_code=400, detail="Encoded synthesis requires 1–8192 token IDs.")
        if len(req.x) != len(req.english_mask):
            raise HTTPException(status_code=400, detail="x and english_mask must have the same length.")
        if any(token < 0 or token > 178 for token in req.x):
            raise HTTPException(status_code=400, detail="Token IDs must be in the Matcha symbol range 0–178.")
        if any(mask not in (0.0, 1.0) for mask in req.english_mask):
            raise HTTPException(status_code=400, detail="english_mask values must be 0 or 1.")
        if not getattr(tts, "supports_encoded", False):
            raise HTTPException(status_code=503, detail="Bilingual Orry is not enabled on this release.")

    filename    = f"{uuid.uuid4().hex}.wav"
    output_path = os.path.join(settings.output_dir, filename)
    synthesize = tts.synthesize_encoded if encoded else tts.synthesize
    args = (req.x, req.english_mask, speed, output_path) if encoded else (text, speed, output_path)
    await run_engine_job(tts_sem, settings.synthesize_timeout, "Synthesis",
                         synthesize, *args, output_path=output_path)

    record_request("tts")
    return {"audio_url": f"/audio/{filename}", "filename": filename, "voice": "Orry"}


@router.get("/orry/normaliser/{asset:path}")
async def orry_normaliser_asset(asset: str, request: Request):
    """Serve checked browser normaliser assets for a ready bilingual release."""
    tts = _engine(request, "tts", "TTS unavailable")
    engine = getattr(tts, "_orry", None)
    if not getattr(engine, "supports_english", False):
        raise HTTPException(status_code=503, detail="Bilingual Orry is not enabled on this release.")
    if asset != "normalise.mjs" and not (asset.startswith("data/") and asset.endswith(".tsv")):
        raise HTTPException(status_code=404, detail="Normaliser asset not found.")
    path = os.path.realpath(os.path.join(engine.normaliser_dir, asset))
    root = os.path.realpath(engine.normaliser_dir) + os.sep
    if not path.startswith(root) or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Normaliser asset not found.")
    media_type = "text/javascript" if asset.endswith(".mjs") else "text/plain"
    return FileResponse(path, media_type=media_type)


@router.get("/audio/{filename}")
async def get_audio(filename: str, request: Request):
    if "/" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename.")
    path = os.path.join(request.app.state.settings.output_dir, filename)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Audio not found.")
    return FileResponse(path, media_type="audio/wav", filename=filename)


ASR_AUDIO_TYPES = {"audio/wav", "audio/wave", "audio/x-wav", "audio/mpeg",
                   "audio/mp4", "audio/ogg", "audio/webm", "audio/flac",
                   "application/octet-stream"}


async def _run_transcription(request, files, file, key):
    _enforce_rate_limit(request)

    # Accept both `file` (legacy single-file) and `files` (multi-file)
    if file is not None:
        files = [file]
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    transcriber = _engine(request, key, "ASR model unavailable")
    timeout = request.app.state.settings.transcribe_timeout
    results = []

    for file in files:
        fname = file.filename or "unnamed"

        # Reject missing or disallowed content types
        if not file.content_type or file.content_type not in ASR_AUDIO_TYPES:
            results.append({"filename": fname, "error": f"Unsupported or missing audio type: {file.content_type}"})
            continue

        tmp_path = None
        try:
            # No suffix — let ffmpeg detect format from content, not extension
            with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as tmp:
                tmp_path = tmp.name  # Set before read so finally can clean up on disconnect
                tmp.write(await file.read())

            # Duration check before ffmpeg normalisation; unknown duration lets
            # transcription attempt it and fail naturally.
            duration = audio_duration(tmp_path)
            if duration is not None and duration > 30.0:
                results.append({"filename": fname, "error": f"Audio too long ({duration:.1f}s). Maximum is 30 seconds."})
                continue

            transcript = await run_engine_job(asr_sem, timeout, "Transcription", transcriber.transcribe, tmp_path)
            record_request("asr")
            results.append({"filename": fname, "transcript": transcript})

        except HTTPException as e:   # timeout / failure of this file; the others still run
            results.append({"filename": fname, "error": e.detail})
        except Exception as e:
            logger.exception(f"Transcription upload failed for {fname}")
            results.append({"filename": fname, "error": f"Transcription error: {e}"})
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    # For single file, return flat response for backwards compatibility
    if len(results) == 1:
        r = results[0]
        if "error" in r:
            raise HTTPException(status_code=400, detail=r["error"])
        return {"transcript": r["transcript"]}

    return {"results": results}


@router.post("/transcribe")
async def transcribe(
    request: Request,
    files: Optional[List[UploadFile]] = File(None),
    file: Optional[UploadFile] = File(None),
):
    return await _run_transcription(request, files, file, "asr")


@router.post("/transcribe_en")
async def transcribe_en(
    request: Request,
    files: Optional[List[UploadFile]] = File(None),
    file: Optional[UploadFile] = File(None),
):
    return await _run_transcription(request, files, file, "asr_en")


class TranslateRequest(BaseModel):
    text: str
    direction: str  # "gv2en" or "en2gv"


@router.post("/translate")
async def translate(req: TranslateRequest, request: Request):
    _enforce_rate_limit(request)
    translator = _engine(request, "mt", "MT model unavailable")

    if req.direction not in Translator.DIRECTIONS:
        raise HTTPException(status_code=400, detail=f"Unknown direction: {req.direction}")
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Empty input text.")
    if len(req.text) > 500:
        raise HTTPException(status_code=400, detail="Text too long (max 500 chars).")

    translation = await run_engine_job(mt_sem, request.app.state.settings.translate_timeout, "Translation",
                                       translator.translate, req.direction, req.text.strip())
    record_request("mt")
    return {"translation": translation}


# ---------------------------------------------------------------------------
# Timestamper — forced alignment of audio against a transcript (async jobs)
# ---------------------------------------------------------------------------
# Runs the manx-p2 aligner inside its Apptainer image via scripts/run-timestamper.sh.
# Jobs are long (minutes for long recordings), so the API is ASYNCHRONOUS: POST
# returns a job id immediately; the client polls GET /timestamp/{id}, then downloads
# outputs from GET /timestamp/{id}/result?format=...  Only ONE job runs at a time
# (timestamp_sem) so each gets the full CPU (nj); the rest queue.

TIMESTAMPER_WRAPPER = os.environ.get(
    "TIMESTAMPER_WRAPPER",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "scripts", "run-timestamper.sh")),
)
TIMESTAMPER_SIF = os.environ.get(
    "TIMESTAMPER_SIF", "/exp/exp1/acp24csb/model_instances/manx_timestamper/timestamper.sif"
)
TIMESTAMP_JOBS_DIR = os.environ.get("TIMESTAMP_JOBS_DIR", "/exp/exp1/acp24csb/tmp/timestamp-jobs")  # created at startup
TIMESTAMP_NJ = int(os.environ.get("TIMESTAMP_NJ", "32"))
TIMESTAMP_MAX_UPLOAD_MB = int(os.environ.get("TIMESTAMP_MAX_UPLOAD_MB", "200"))
TIMESTAMP_MAX_DURATION_SEC = int(os.environ.get("TIMESTAMP_MAX_DURATION_SEC", "7200"))  # 2 h
TIMESTAMP_MAX_TRANSCRIPT_CHARS = int(os.environ.get("TIMESTAMP_MAX_TRANSCRIPT_CHARS", "500000"))
TIMESTAMP_TIMEOUT_SECONDS = int(os.environ.get("TIMESTAMP_TIMEOUT_SECONDS", "5400"))  # 90 min wall
TIMESTAMP_JOB_TTL_HOURS = int(os.environ.get("TIMESTAMP_JOB_TTL_HOURS", "24"))
INTERNAL_STEM = "recording"  # uploaded audio saved as this; outputs are recording_words.csv etc.

# One job at a time -> each gets all the cores.
timestamp_sem = asyncio.Semaphore(1)
# job_id -> {status, created, audio_name, stem, mode, formats, duration_sec, nj, results, error,
#          outdir, audio_path, transcript_path}; mirrored to disk by timestamp_store.
_timestamp_jobs = {}

# download key -> (output-file suffix, media type)
_TIMESTAMP_FORMATS = {
    "words_csv":   ("_words.csv",   "text/csv"),
    "words_srt":   ("_words.srt",   "application/x-subrip"),
    "words_txt":   ("_words.txt",   "text/plain; charset=utf-8"),
    "phrases_csv": ("_phrases.csv", "text/csv"),
    "phrases_srt": ("_phrases.srt", "application/x-subrip"),
    "phrases_txt": ("_phrases.txt", "text/plain; charset=utf-8"),
    "ctm":         (".ctm",         "text/plain; charset=utf-8"),
}

TIMESTAMP_AUDIO_TYPES = {"audio/wav", "audio/wave", "audio/x-wav", "audio/mpeg",
                         "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac",
                         "audio/ogg", "audio/webm", "audio/flac", "audio/x-flac",
                         "application/octet-stream"}


def timestamp_available():
    """The timestamper is a subprocess tool, not a resident model: it's 'available'
    when its wrapper and image are present. Kept OUT of model_status so it never
    flips the watched all-models health signal."""
    return os.path.isfile(TIMESTAMPER_WRAPPER) and os.path.isfile(TIMESTAMPER_SIF)


def _valid_job_id(job_id: str) -> bool:
    return len(job_id) == 32 and all(c in "0123456789abcdef" for c in job_id)


def cleanup_old_timestamp_jobs():
    """Delete timestamp job dirs older than TIMESTAMP_JOB_TTL_HOURS and forget them."""
    import shutil
    try:
        cutoff = time.time() - TIMESTAMP_JOB_TTL_HOURS * 3600
        for job_id in list(_timestamp_jobs.keys()):
            job = _timestamp_jobs.get(job_id)
            if not job or job.get("created", 0) >= cutoff:
                continue
            if job.get("status") in ("queued", "running"):
                continue  # never GC an active job
            shutil.rmtree(os.path.join(TIMESTAMP_JOBS_DIR, job_id), ignore_errors=True)
            _timestamp_jobs.pop(job_id, None)
        # Sweep orphan dirs with no in-memory record (e.g. left by a restart).
        for name in os.listdir(TIMESTAMP_JOBS_DIR):
            p = os.path.join(TIMESTAMP_JOBS_DIR, name)
            if os.path.isdir(p) and name not in _timestamp_jobs and os.path.getmtime(p) < cutoff:
                shutil.rmtree(p, ignore_errors=True)
    except Exception as e:
        logger.exception(f"Timestamp job cleanup failed: {e}")


def _effective_nj(duration_sec):
    """Parallel jobs are bounded by how many ~30 s segments the recording yields —
    Kaldi refuses to split N utterances across more than N jobs. Cap nj by duration
    so short clips don't crash the split, while long recordings still use all cores."""
    if not duration_sec or duration_sec <= 0:
        return min(TIMESTAMP_NJ, 4)          # unknown duration: modest, safe default
    return max(1, min(TIMESTAMP_NJ, int(duration_sec // 30)))


def _run_timestamper_blocking(audio_path, transcript_path, outdir, mode, formats, nj):
    """Blocking: invoke the wrapper script. Returns (returncode, tail_of_output)."""
    proc = subprocess.run(
        [TIMESTAMPER_WRAPPER, "--nj", str(nj),
         "--mode", mode, "--formats", formats,
         audio_path, transcript_path, outdir],
        capture_output=True, text=True, timeout=TIMESTAMP_TIMEOUT_SECONDS,
    )
    tail = "\n".join((proc.stdout + proc.stderr).strip().splitlines()[-8:])
    return proc.returncode, tail


def _save_job(job_id):
    try:
        timestamp_store.save(TIMESTAMP_JOBS_DIR, job_id, _timestamp_jobs[job_id])
    except Exception:
        logger.exception(f"[timestamp {job_id}] could not save job state")


async def _process_timestamp_job(job_id):
    job = _timestamp_jobs[job_id]
    audio_path, transcript_path, outdir = job["audio_path"], job["transcript_path"], job["outdir"]
    stem, mode, formats, nj = job["stem"], job["mode"], job["formats"], job["nj"]
    loop = asyncio.get_running_loop()
    async with timestamp_sem:              # one at a time -> full CPU each
        job["status"] = "running"
        job["started"] = time.time()
        _save_job(job_id)
        logger.info(f"[timestamp {job_id}] running (mode={mode}, formats={formats}, nj={nj})")
        try:
            rc, tail = await asyncio.wait_for(
                loop.run_in_executor(None, _run_timestamper_blocking,
                                     audio_path, transcript_path, outdir, mode, formats, nj),
                timeout=TIMESTAMP_TIMEOUT_SECONDS + 120,
            )
            if rc == 0:
                job["results"] = [k for k, (suf, _) in _TIMESTAMP_FORMATS.items()
                                  if os.path.isfile(os.path.join(outdir, stem + suf))]
                job["status"] = "done"
                logger.info(f"[timestamp {job_id}] done — {len(job['results'])} outputs")
            else:
                job["status"] = "error"
                job["error"] = f"Alignment failed (exit {rc}). {tail}".strip()
                logger.error(f"[timestamp {job_id}] failed rc={rc}: {tail}")
        except asyncio.TimeoutError:
            job["status"] = "error"
            job["error"] = f"Alignment timed out (over {TIMESTAMP_TIMEOUT_SECONDS}s)."
            logger.error(f"[timestamp {job_id}] timeout")
        except Exception as e:
            job["status"] = "error"
            job["error"] = f"Alignment error: {e}"
            logger.exception(f"[timestamp {job_id}] crashed")
        finally:
            job["finished"] = time.time()
            _save_job(job_id)
            # Uploaded audio + transcript are no longer needed once results exist.
            for p in (audio_path, transcript_path):
                try:
                    if os.path.exists(p):
                        os.unlink(p)
                except Exception:
                    pass


def _active_jobs_before(job_id):
    """Queue position: count queued/running jobs inserted before this one (0 == next/running)."""
    n = 0
    for jid, j in _timestamp_jobs.items():
        if jid == job_id:
            break
        if j["status"] in ("queued", "running"):
            n += 1
    return n


@router.post("/timestamp")
async def timestamp_submit(
    request: Request,
    audio: UploadFile = File(...),
    transcript: str = Form(...),
    mode: str = Form("both"),
    formats: str = Form("csv,srt,txt"),
):
    import shutil
    _enforce_rate_limit(request)

    if not timestamp_available():
        raise HTTPException(status_code=503, detail="Timestamper is unavailable on this server.")

    # Validate options
    if mode not in ("word", "phrase", "both"):
        raise HTTPException(status_code=400, detail="mode must be 'word', 'phrase', or 'both'.")
    fmt_list = [f.strip() for f in formats.split(",") if f.strip()]
    if not fmt_list or any(f not in ("csv", "srt", "txt") for f in fmt_list):
        raise HTTPException(status_code=400, detail="formats must be a comma list of csv, srt, txt.")

    if not transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript is empty.")
    if len(transcript) > TIMESTAMP_MAX_TRANSCRIPT_CHARS:
        raise HTTPException(status_code=400,
                            detail=f"Transcript too long (max {TIMESTAMP_MAX_TRANSCRIPT_CHARS} chars).")
    if not audio.content_type or audio.content_type not in TIMESTAMP_AUDIO_TYPES:
        raise HTTPException(status_code=400,
                            detail=f"Unsupported or missing audio type: {audio.content_type}")

    free_mb, enough = check_disk_space(request.app.state.settings)
    if not enough:
        raise HTTPException(status_code=507, detail="Server is low on disk space. Try again later.")

    job_id = uuid.uuid4().hex
    outdir = os.path.join(TIMESTAMP_JOBS_DIR, job_id)
    os.makedirs(outdir, exist_ok=True)
    audio_path = os.path.join(outdir, INTERNAL_STEM + ".bin")   # ffmpeg detects format from content
    transcript_path = os.path.join(outdir, "transcript.txt")

    # Stream the upload to disk with a hard size cap (avoid buffering a huge file in RAM).
    max_bytes = TIMESTAMP_MAX_UPLOAD_MB * 1024 * 1024
    written = 0
    try:
        with open(audio_path, "wb") as f:
            while True:
                chunk = await audio.read(1024 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > max_bytes:
                    raise HTTPException(status_code=413,
                                        detail=f"Audio too large (max {TIMESTAMP_MAX_UPLOAD_MB} MB).")
                f.write(chunk)
        if written == 0:
            raise HTTPException(status_code=400, detail="Empty audio file.")
        with open(transcript_path, "w", encoding="utf-8") as f:
            f.write(transcript)
    except HTTPException:
        shutil.rmtree(outdir, ignore_errors=True)
        raise
    except Exception as e:
        shutil.rmtree(outdir, ignore_errors=True)
        logger.exception("timestamp upload failed")
        raise HTTPException(status_code=500, detail=f"Upload failed: {e}")

    # Duration guard (ffprobe reads any format; bounds runtime/disk before we queue).
    # Unreadable duration (None) -> let the aligner attempt it.
    duration = audio_duration(audio_path, timeout=15)
    if duration is not None and duration > TIMESTAMP_MAX_DURATION_SEC:
        shutil.rmtree(outdir, ignore_errors=True)
        raise HTTPException(
            status_code=400,
            detail=f"Audio too long ({duration/60:.1f} min). Maximum is "
                   f"{TIMESTAMP_MAX_DURATION_SEC // 60} minutes.")

    nj = _effective_nj(duration)
    _timestamp_jobs[job_id] = {
        "status": "queued",
        "created": time.time(),
        "audio_name": audio.filename or "recording",
        "stem": INTERNAL_STEM,
        "mode": mode,
        "formats": ",".join(fmt_list),
        "duration_sec": duration,
        "nj": nj,
        "results": [],
        "error": None,
        "outdir": outdir,
        "audio_path": audio_path,
        "transcript_path": transcript_path,
    }
    _save_job(job_id)
    asyncio.create_task(_process_timestamp_job(job_id))
    logger.info(f"[timestamp {job_id}] queued ({written/1e6:.1f} MB, "
                f"{'%.0fs' % duration if duration else 'unknown dur'}, nj={nj})")

    return {"job_id": job_id, "status": "queued", "queue_position": _active_jobs_before(job_id)}


@router.get("/timestamp/{job_id}")
async def timestamp_status(job_id: str):
    if not _valid_job_id(job_id):
        raise HTTPException(status_code=400, detail="Invalid job id.")
    job = _timestamp_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found (it may have expired).")
    resp = {
        "job_id": job_id,
        "status": job["status"],
        "mode": job["mode"],
        "formats": job["formats"],
        "audio_name": job["audio_name"],
        "duration_sec": job.get("duration_sec"),
    }
    if job["status"] == "done":
        resp["results"] = job["results"]
    elif job["status"] == "error":
        resp["error"] = job["error"]
    elif job["status"] in ("queued", "running"):
        resp["queue_position"] = _active_jobs_before(job_id)
    return resp


@router.get("/timestamp/{job_id}/result")
async def timestamp_result(job_id: str, format: str):
    if not _valid_job_id(job_id):
        raise HTTPException(status_code=400, detail="Invalid job id.")
    job = _timestamp_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found (it may have expired).")
    if job["status"] != "done":
        raise HTTPException(status_code=409, detail=f"Job not finished (status: {job['status']}).")
    if format not in _TIMESTAMP_FORMATS:
        raise HTTPException(status_code=400, detail=f"Unknown format: {format}")
    suffix, media = _TIMESTAMP_FORMATS[format]
    path = os.path.join(TIMESTAMP_JOBS_DIR, job_id, job["stem"] + suffix)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail=f"Result '{format}' not available for this job.")
    base = os.path.splitext(job["audio_name"])[0] or "timestamps"
    return FileResponse(path, media_type=media, filename=base + suffix)


# ---------------------------------------------------------------------------
# Feedback — anonymous form relayed by email
# ---------------------------------------------------------------------------

FEEDBACK_TO = os.environ.get("FEEDBACK_TO", "csjbartley1@sheffield.ac.uk")
FEEDBACK_FROM = os.environ.get("FEEDBACK_FROM", "Gaelg AI <csjbartley1@sheffield.ac.uk>")
FEEDBACK_SMTP_HOST = os.environ.get("FEEDBACK_SMTP_HOST", "mailhost.shef.ac.uk")
FEEDBACK_SMTP_PORT = int(os.environ.get("FEEDBACK_SMTP_PORT", "25"))
FEEDBACK_MAX_CHARS = 4000
FEEDBACK_TIMEOUT_SECONDS = 25


class FeedbackRequest(BaseModel):
    message: str
    topic: Optional[str] = None
    website: Optional[str] = None  # honeypot — real users never fill this


def send_feedback_email(topic: str, message: str):
    import smtplib
    from email.message import EmailMessage

    msg = EmailMessage()
    msg["Subject"] = f"[Gaelg AI feedback] {topic}"
    msg["From"] = FEEDBACK_FROM
    msg["To"] = FEEDBACK_TO
    # Deliberately no IP / user agent: the form is anonymous.
    msg.set_content(
        "Anonymous feedback submitted on the Gaelg AI website.\n\n"
        f"Topic: {topic}\n"
        f"Submitted: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n\n"
        f"{message}\n"
    )
    with smtplib.SMTP(FEEDBACK_SMTP_HOST, FEEDBACK_SMTP_PORT, timeout=20) as s:
        s.send_message(msg)


@router.post("/feedback")
async def feedback(req: FeedbackRequest, request: Request):
    _enforce_rate_limit(request)

    # Honeypot filled -> almost certainly a bot; pretend success, send nothing.
    if req.website:
        return {"ok": True}

    message = req.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Empty feedback message.")
    if len(message) > FEEDBACK_MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"Feedback too long (max {FEEDBACK_MAX_CHARS} chars).")

    # Single header line, no CR/LF (header-injection guard), sensible length.
    topic = " ".join((req.topic or "General").split())[:80] or "General"

    loop = asyncio.get_running_loop()
    try:
        await asyncio.wait_for(
            loop.run_in_executor(None, send_feedback_email, topic, message),
            timeout=FEEDBACK_TIMEOUT_SECONDS,
        )
        return {"ok": True}
    except asyncio.TimeoutError:
        logger.exception("Feedback email timeout")
        raise HTTPException(status_code=504, detail="Could not send feedback right now — please try again later.")
    except Exception:
        logger.exception("Feedback email failed")
        raise HTTPException(status_code=500, detail="Could not send feedback right now — please try again later.")


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

def create_app(settings=None, engines=None):
    """Build the app. Production passes nothing: settings come from the
    environment and the real engines load at startup. Tests pass fakes."""
    settings = settings or Settings.from_env()
    os.makedirs(settings.output_dir, exist_ok=True)

    app = FastAPI(title="Manx Language Platform", version="0.2.0")
    app.state.settings = settings
    app.state.engines = engines if engines is not None else build_registry(settings)
    app.state.rate_limiter = RateLimiter(settings.rate_limit_requests, settings.rate_limit_window)
    app.state.cleanup_task = None

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    if os.path.isdir(FRONTEND_DIR):
        app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")
    app.include_router(router)

    @app.on_event("startup")
    async def startup():
        # Engines load synchronously — CUDA contexts must be created in a consistent
        # thread, and uvicorn won't serve requests until startup completes. One engine
        # failing leaves the others serving.
        log_gpu_memory(settings, prefix="Initial ")
        app.state.engines.load_all()

        os.makedirs(TIMESTAMP_JOBS_DIR, exist_ok=True)
        # Bring back Timestamper jobs from before the restart; rerun interrupted ones.
        jobs, rerun = timestamp_store.load_all(TIMESTAMP_JOBS_DIR)
        _timestamp_jobs.update(jobs)
        for job_id in rerun:
            asyncio.create_task(_process_timestamp_job(job_id))
        if jobs:
            logger.info(f"✓ Timestamper: {len(jobs)} saved jobs restored, {len(rerun)} queued again")

        # Verify the output directory is writable before serving any requests
        try:
            probe = os.path.join(settings.output_dir, ".write_test")
            with open(probe, "w") as f:
                f.write("ok")
            os.unlink(probe)
            logger.info(f"✓ Output directory writable: {settings.output_dir}")
        except Exception as e:
            logger.error(f"✗ Output directory not writable: {settings.output_dir} — {e}")

        app.state.cleanup_task = asyncio.create_task(cleanup_loop(settings))
        logger.info(f"✓ Output cleanup scheduled (TTL: {settings.output_ttl_hours:g}h, interval: {settings.cleanup_interval_minutes:g}m)")

        status = app.state.engines.status()
        available = [k for k, ready in status.items() if ready]
        unavailable = [k for k, ready in status.items() if not ready]
        if available:
            logger.info(f"✓ Startup complete. Available: {', '.join(available)}")
        if unavailable:
            logger.warning(f"⚠️  Unavailable: {', '.join(unavailable)}")
        log_gpu_memory(settings, prefix="After startup: ")

    @app.on_event("shutdown")
    async def shutdown():
        """Stop the cleanup task."""
        task = app.state.cleanup_task
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        logger.info("Shutdown complete")

    return app


app = create_app()
