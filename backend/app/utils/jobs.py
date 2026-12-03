"""In-process background job runner with real progress reporting.

Heavy work (LibreOffice, rendering, image processing) runs in a bounded
thread pool so the API stays responsive. Clients poll the job status, which
reflects real processing stages reported by the services.

Note: the store lives in memory, so the backend must run as a single process
(one uvicorn worker). Scale vertically or put a shared store in front if you
need more instances.
"""

from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from app.config import get_settings
from app.utils import storage
from app.utils.errors import UserFacingError

logger = logging.getLogger(__name__)


@dataclass
class ToolResult:
    path: Path
    filename: str
    media_type: str
    details: dict[str, Any] = field(default_factory=dict)


class Reporter:
    """Passed to services so they can publish real progress."""

    def __init__(self, job: "Job") -> None:
        self._job = job

    def __call__(self, progress: float | None, stage: str) -> None:
        if progress is not None:
            progress = max(0.0, min(100.0, float(progress)))
        self._job.progress = progress
        self._job.stage = stage
        self._job.updated_at = time.time()

    def step(self, index: int, total: int, stage: str, start: float = 0, end: float = 100) -> None:
        frac = (index / total) if total else 1
        self(start + (end - start) * frac, stage)


@dataclass
class Job:
    id: str
    tool: str
    workdir: Path
    status: str = "queued"
    progress: float | None = 0.0
    stage: str = "Waiting in queue"
    error: str | None = None
    error_code: str | None = None
    result: ToolResult | None = None
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)

    def public(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "tool": self.tool,
            "status": self.status,
            "progress": None if self.progress is None else round(self.progress, 1),
            "stage": self.stage,
            "error": self.error,
            "error_code": self.error_code,
            "expires_at": int(self.created_at + get_settings().retention_seconds),
        }
        if self.result is not None:
            data["result"] = {
                "filename": self.result.filename,
                "size": self.result.path.stat().st_size if self.result.path.exists() else 0,
                "media_type": self.result.media_type,
                "details": self.result.details,
            }
        return data


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._executor: ThreadPoolExecutor | None = None

    @property
    def executor(self) -> ThreadPoolExecutor:
        if self._executor is None:
            self._executor = ThreadPoolExecutor(
                max_workers=max(1, get_settings().max_workers), thread_name_prefix="mfe-job"
            )
        return self._executor

    def create(self, tool: str, token: str, workdir: Path) -> Job:
        job = Job(id=token, tool=tool, workdir=workdir)
        with self._lock:
            self._jobs[job.id] = job
        return job

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    def submit(self, job: Job, fn: Callable[[Reporter], ToolResult]) -> None:
        self.executor.submit(self._run, job, fn)

    def _run(self, job: Job, fn: Callable[[Reporter], ToolResult]) -> None:
        reporter = Reporter(job)
        job.status = "processing"
        reporter(0, "Starting")
        try:
            result = fn(reporter)
            if not result.path.exists() or result.path.stat().st_size == 0:
                raise UserFacingError("Processing produced an empty file.", 422, "empty_output")
            job.result = result
            job.status = "done"
            reporter(100, "Done")
        except UserFacingError as exc:
            job.status = "error"
            job.error = exc.message
            job.error_code = exc.code
            job.progress = None
            job.stage = "Failed"
            logger.info("job %s (%s) failed: %s", job.id, job.tool, exc.message)
        except Exception:  # noqa: BLE001
            logger.exception("job %s (%s) crashed", job.id, job.tool)
            job.status = "error"
            job.error = (
                "Something went wrong while processing your file. "
                "The file may be damaged or use features we cannot process."
            )
            job.error_code = "internal_error"
            job.progress = None
            job.stage = "Failed"
        finally:
            job.updated_at = time.time()
            self._delete_inputs(job)

    @staticmethod
    def _delete_inputs(job: Job) -> None:
        """Uploaded originals are not needed once processing ends."""
        import shutil

        shutil.rmtree(job.workdir / "in", ignore_errors=True)
        shutil.rmtree(job.workdir / "work", ignore_errors=True)

    def delete(self, job_id: str) -> bool:
        with self._lock:
            job = self._jobs.pop(job_id, None)
        if job:
            storage.remove_workdir(job.workdir)
            return True
        return False

    def purge_expired(self) -> int:
        cutoff = time.time() - get_settings().retention_seconds
        with self._lock:
            expired = [j for j in self._jobs.values() if j.created_at < cutoff and j.status in {"done", "error"}]
            for j in expired:
                self._jobs.pop(j.id, None)
        for j in expired:
            storage.remove_workdir(j.workdir)
        return len(expired)

    def shutdown(self) -> None:
        if self._executor is not None:
            self._executor.shutdown(wait=False, cancel_futures=True)
            self._executor = None


jobs = JobManager()
