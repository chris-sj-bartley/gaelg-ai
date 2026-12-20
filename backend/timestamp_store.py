"""Timestamper jobs kept on disk, so a service restart doesn't lose them.

Each job's record is job.json inside its own directory under the jobs dir,
rewritten whenever its status changes.
"""
import json
import logging
import os

logger = logging.getLogger(__name__)

JOB_FILE = "job.json"
INTERRUPTED = "Interrupted by a server restart. Please submit it again."


def save(jobs_dir, job_id, job):
    """Write a job's record atomically (a crash mid-write leaves the old one)."""
    path = os.path.join(jobs_dir, job_id, JOB_FILE)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(job, f)
    os.replace(tmp, path)


def load_all(jobs_dir):
    """Every saved job, oldest first, and the ids of those to run again.

    A job that was queued or running when the service stopped is queued again
    if its audio and transcript are still on disk; otherwise it becomes an error
    telling the user to resubmit.
    """
    jobs, rerun = {}, []
    if not os.path.isdir(jobs_dir):
        return jobs, rerun
    for name in os.listdir(jobs_dir):
        try:
            with open(os.path.join(jobs_dir, name, JOB_FILE), encoding="utf-8") as f:
                jobs[name] = json.load(f)
        except FileNotFoundError:
            continue
        except Exception:
            logger.exception(f"[timestamp {name}] unreadable {JOB_FILE}; skipped")
    jobs = dict(sorted(jobs.items(), key=lambda item: item[1].get("created", 0)))
    for job_id, job in jobs.items():
        if job.get("status") not in ("queued", "running"):
            continue
        inputs = (job.get("audio_path"), job.get("transcript_path"))
        if all(p and os.path.isfile(p) for p in inputs):
            job["status"] = "queued"
            rerun.append(job_id)
        else:
            job["status"], job["error"] = "error", INTERRUPTED
        save(jobs_dir, job_id, job)
    return jobs, rerun
