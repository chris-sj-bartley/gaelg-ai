import json
import os
import tempfile
import unittest

from backend import timestamp_store


def make_job(jobs_dir, job_id, status, created, with_inputs=False):
    outdir = os.path.join(jobs_dir, job_id)
    os.makedirs(outdir)
    job = {"status": status, "created": created, "mode": "both", "formats": "csv", "stem": "recording",
           "nj": 4, "results": [], "error": None, "audio_name": "clip.wav", "outdir": outdir,
           "audio_path": os.path.join(outdir, "recording.bin"),
           "transcript_path": os.path.join(outdir, "transcript.txt")}
    if with_inputs:
        for p in (job["audio_path"], job["transcript_path"]):
            open(p, "w").close()
    timestamp_store.save(jobs_dir, job_id, job)
    return job


class TimestampStoreTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="ts-jobs-")

    def test_finished_jobs_come_back_unchanged_oldest_first(self):
        make_job(self.dir, "b" * 32, "done", created=200)
        make_job(self.dir, "a" * 32, "error", created=100)
        jobs, rerun = timestamp_store.load_all(self.dir)
        self.assertEqual(list(jobs), ["a" * 32, "b" * 32])
        self.assertEqual(jobs["b" * 32]["status"], "done")
        self.assertEqual(rerun, [])

    def test_interrupted_job_with_its_inputs_is_queued_again(self):
        make_job(self.dir, "c" * 32, "running", created=1, with_inputs=True)
        jobs, rerun = timestamp_store.load_all(self.dir)
        self.assertEqual(rerun, ["c" * 32])
        self.assertEqual(jobs["c" * 32]["status"], "queued")

    def test_interrupted_job_without_inputs_asks_for_a_resubmit(self):
        make_job(self.dir, "d" * 32, "queued", created=1)
        jobs, rerun = timestamp_store.load_all(self.dir)
        self.assertEqual(rerun, [])
        self.assertEqual(jobs["d" * 32]["status"], "error")
        self.assertEqual(jobs["d" * 32]["error"], timestamp_store.INTERRUPTED)
        with open(os.path.join(self.dir, "d" * 32, "job.json")) as f:   # persisted too
            self.assertEqual(json.load(f)["status"], "error")

    def test_dirs_without_a_readable_record_are_skipped(self):
        os.makedirs(os.path.join(self.dir, "e" * 32))
        os.makedirs(os.path.join(self.dir, "f" * 32))
        with open(os.path.join(self.dir, "f" * 32, "job.json"), "w") as f:
            f.write("{not json")
        self.assertEqual(timestamp_store.load_all(self.dir), ({}, []))

    def test_missing_jobs_dir_is_empty(self):
        self.assertEqual(timestamp_store.load_all(os.path.join(self.dir, "nope")), ({}, []))


if __name__ == "__main__":
    unittest.main()
