import asyncio
import os
import tempfile
import time
import unittest

from fastapi import HTTPException

from backend.jobs import audio_duration, run_engine_job


def run(coro):
    return asyncio.run(coro)


class RunEngineJobTest(unittest.TestCase):
    def test_returns_the_result(self):
        async def go():
            return await run_engine_job(asyncio.Lock(), 1, "Translation", lambda a, b: a + b, 2, 3)
        self.assertEqual(run(go()), 5)

    def test_slow_job_is_504_and_removes_its_output(self):
        out = tempfile.NamedTemporaryFile(delete=False).name

        def slow():
            time.sleep(0.3)

        async def go():
            await run_engine_job(asyncio.Lock(), 0.05, "Synthesis", slow, output_path=out)
        with self.assertRaises(HTTPException) as ctx:
            run(go())
        self.assertEqual(ctx.exception.status_code, 504)
        self.assertEqual(ctx.exception.detail, "Synthesis timeout (max 0.05s)")
        self.assertFalse(os.path.exists(out))

    def test_failing_job_is_500_with_the_reason_and_removes_its_output(self):
        out = tempfile.NamedTemporaryFile(delete=False).name

        def broken():
            raise ValueError("symbol outside table")

        async def go():
            await run_engine_job(asyncio.Lock(), 1, "Synthesis", broken, output_path=out)
        with self.assertRaises(HTTPException) as ctx:
            run(go())
        self.assertEqual(ctx.exception.status_code, 500)
        self.assertEqual(ctx.exception.detail, "Synthesis error: symbol outside table")
        self.assertFalse(os.path.exists(out))

    def test_lock_runs_one_job_at_a_time(self):
        running, peak = [0], [0]

        def job():
            running[0] += 1
            peak[0] = max(peak[0], running[0])
            time.sleep(0.05)
            running[0] -= 1

        async def go():
            lock = asyncio.Lock()
            await asyncio.gather(*(run_engine_job(lock, 1, "Transcription", job) for _ in range(3)))
        run(go())
        self.assertEqual(peak[0], 1)


class AudioDurationTest(unittest.TestCase):
    def test_unreadable_audio_has_unknown_duration(self):
        with tempfile.NamedTemporaryFile(suffix=".bin") as f:
            f.write(b"not audio")
            f.flush()
            self.assertIsNone(audio_duration(f.name))

    def test_missing_file_has_unknown_duration(self):
        self.assertIsNone(audio_duration("/nonexistent/clip.wav"))


if __name__ == "__main__":
    unittest.main()
