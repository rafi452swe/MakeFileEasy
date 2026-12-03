"""Image-to-PDF session endpoints.

Flow: the client uploads images one at a time (or many). Each upload is
validated and automatically enhanced in the background. When the user presses
"Convert to PDF" the chosen order is sent and a PDF is assembled from the
processed images.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.config import get_settings
from app.services import image_pdf, scan
from app.utils import storage, validation
from app.utils.errors import UserFacingError, ValidationFailed
from app.utils.jobs import Reporter, ToolResult, jobs

router = APIRouter(prefix="/api/images", tags=["image-to-pdf"])


@dataclass
class ImageEntry:
    id: str
    name: str
    size: int
    status: str = "processing"  # processing | ready | error
    error: str | None = None
    note: str | None = None
    cropped: bool = False
    width: int = 0
    height: int = 0
    created: float = field(default_factory=time.time)


_sessions: dict[str, dict[str, ImageEntry]] = {}
_lock = threading.Lock()


def _entry_public(e: ImageEntry) -> dict:
    return {
        "id": e.id, "name": e.name, "size": e.size, "status": e.status, "error": e.error,
        "note": e.note, "cropped": e.cropped, "width": e.width, "height": e.height,
    }


def _session_dir(session: str) -> Path:
    d = storage.get_workdir("sessions", session)
    if d is None:
        raise UserFacingError("Session expired. Please upload your images again.", 404, "session_expired")
    return d


def _process(session: str, entry: ImageEntry, original: Path, dest: Path, thumb: Path) -> None:
    try:
        res = scan.process_image(original, dest, auto=True)
        scan.make_thumbnail(dest, thumb)
        entry.cropped, entry.note = res.cropped, res.note
        entry.width, entry.height = res.width, res.height
        entry.status = "ready"
    except Exception:  # noqa: BLE001
        import logging

        logging.getLogger(__name__).exception("image processing failed for %s", entry.name)
        entry.status = "error"
        entry.error = "This image could not be processed."
    finally:
        storage.touch(original.parent.parent)


@router.post("")
async def upload_images(files: list[UploadFile] = File(...), session: str | None = Form(None)) -> dict:
    settings = get_settings()
    if session:
        workdir = _session_dir(session)
    else:
        session, workdir = storage.create_workdir("sessions")
    with _lock:
        existing = _sessions.setdefault(session, {})
        if len(existing) + len(files) > settings.max_images_per_session:
            raise ValidationFailed(f"You can add up to {settings.max_images_per_session} images.", "too_many_files")
    added: list[ImageEntry] = []
    errors: list[dict] = []
    for up in files:
        image_id = storage.new_token()[:16]
        original = workdir / "in" / f"{image_id}.bin"
        try:
            size = await validation.save_upload(up, original)
            kind = validation.validate_file(original, up.filename, {"image"})
            assert kind == "image"
        except UserFacingError as exc:
            original.unlink(missing_ok=True)
            errors.append({"name": storage.safe_display_name(up.filename), "error": exc.message})
            continue
        entry = ImageEntry(id=image_id, name=storage.safe_display_name(up.filename), size=size)
        with _lock:
            _sessions[session][image_id] = entry
        added.append(entry)
        dest = workdir / "out" / f"{image_id}.jpg"
        thumb = workdir / "out" / f"{image_id}_thumb.jpg"
        jobs.executor.submit(_process, session, entry, original, dest, thumb)
    storage.touch(workdir)
    return {"session": session, "images": [_entry_public(e) for e in added], "errors": errors}


@router.get("/{session}")
def list_images(session: str) -> dict:
    _session_dir(session)
    with _lock:
        return {"session": session, "images": [_entry_public(e) for e in _sessions.get(session, {}).values()]}


@router.get("/{session}/{image_id}/thumb")
def thumbnail(session: str, image_id: str):
    workdir = _session_dir(session)
    with _lock:
        entry = _sessions.get(session, {}).get(image_id)
    if entry is None or entry.status != "ready":
        raise UserFacingError("Preview not ready.", 404, "not_ready")
    path = workdir / "out" / f"{entry.id}_thumb.jpg"
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=600"})


@router.delete("/{session}/{image_id}")
def remove_image(session: str, image_id: str) -> dict:
    workdir = _session_dir(session)
    with _lock:
        entry = _sessions.get(session, {}).pop(image_id, None)
    if entry:
        for p in (workdir / "in" / f"{entry.id}.bin", workdir / "out" / f"{entry.id}.jpg", workdir / "out" / f"{entry.id}_thumb.jpg"):
            p.unlink(missing_ok=True)
    return {"ok": True}


@router.delete("/{session}")
def clear_session(session: str) -> dict:
    workdir = storage.get_workdir("sessions", session)
    with _lock:
        _sessions.pop(session, None)
    storage.remove_workdir(workdir)
    return {"ok": True}


class ConvertBody(BaseModel):
    order: list[str]


@router.post("/{session}/convert")
def convert_images(session: str, body: ConvertBody) -> dict:
    workdir = _session_dir(session)
    with _lock:
        entries = _sessions.get(session, {})
        chosen = [entries.get(i) for i in body.order]
    if not chosen or any(e is None for e in chosen):
        raise ValidationFailed("Add at least one image first.", "no_images")
    if any(e.status == "processing" for e in chosen):  # type: ignore[union-attr]
        raise ValidationFailed("Images are still being enhanced. Please wait a moment.", "still_processing")
    if any(e.status != "ready" for e in chosen):  # type: ignore[union-attr]
        raise ValidationFailed("Remove images that failed to process, then try again.", "image_failed")
    paths = [workdir / "out" / f"{e.id}.jpg" for e in chosen]  # type: ignore[union-attr]

    token, jobdir = storage.create_workdir("jobs")
    job = jobs.create("image-to-pdf", token, jobdir)

    def run(rep: Reporter) -> ToolResult:
        out = jobdir / "out" / "images.pdf"
        details = image_pdf.build_pdf(paths, out, rep)
        return ToolResult(out, "images.pdf", "application/pdf", details)

    jobs.submit(job, run)
    return {"job_id": token}
