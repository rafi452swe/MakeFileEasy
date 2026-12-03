"""Job status, download and deletion + health."""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import FileResponse

from app import __version__
from app.services import compress, libreoffice
from app.utils import storage
from app.utils.errors import UserFacingError
from app.utils.jobs import jobs

router = APIRouter(tags=["jobs"])


def _job_or_404(job_id: str):
    job = jobs.get(job_id) if storage.is_valid_token(job_id) else None
    if job is None:
        raise UserFacingError("This result has expired or does not exist.", 404, "job_not_found")
    return job


@router.get("/api/jobs/{job_id}")
def job_status(job_id: str) -> dict:
    return _job_or_404(job_id).public()


@router.get("/api/jobs/{job_id}/download")
def job_download(job_id: str):
    job = _job_or_404(job_id)
    if job.status != "done" or job.result is None or not job.result.path.exists():
        raise UserFacingError("The file is not ready.", 409, "not_ready")
    return FileResponse(
        job.result.path,
        media_type=job.result.media_type,
        filename=job.result.filename,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/api/jobs/{job_id}")
def job_delete(job_id: str) -> dict:
    jobs.delete(job_id)
    return {"ok": True}


@router.get("/health")
@router.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "version": __version__,
        "libreoffice": libreoffice.available(),
        "ghostscript": compress._find_ghostscript() is not None,
    }
