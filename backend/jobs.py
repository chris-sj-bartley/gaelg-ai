"""Running blocking work for a request: engine calls and audio probing."""
import asyncio
import logging
import os
import subprocess

from fastapi import HTTPException

logger = logging.getLogger(__name__)


async def run_engine_job(lock, timeout, what, fn, *args, output_path=None):
    """Run fn(*args) in a worker thread, holding lock (one job per engine at a time).

    Returns fn's result. A job slower than timeout seconds becomes a 504, any other
    failure a 500 with the reason; either way a half-written output_path is removed.
    `what` names the job in messages, e.g. "Synthesis" -> "Synthesis timeout (max 30s)".
    """
    loop = asyncio.get_running_loop()
    async with lock:
        try:
            return await asyncio.wait_for(loop.run_in_executor(None, fn, *args), timeout=timeout)
        except asyncio.TimeoutError:
            logger.exception(f"{what} timeout (>{timeout:g}s)")
            _remove(output_path)
            raise HTTPException(status_code=504, detail=f"{what} timeout (max {timeout:g}s)")
        except Exception as e:
            logger.exception(f"{what} failed")
            _remove(output_path)
            raise HTTPException(status_code=500, detail=f"{what} error: {e}")


def audio_duration(path, timeout=5):
    """Duration in seconds of any audio file ffprobe can read, or None if unknown."""
    try:
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", path],
            capture_output=True, text=True, timeout=timeout,
        )
        return float(probe.stdout.strip())
    except Exception:
        return None


def _remove(path):
    if path and os.path.exists(path):
        os.unlink(path)
