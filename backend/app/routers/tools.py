"""Tool registry and the convert / merge / compress endpoints."""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

from fastapi import APIRouter, File, Form, UploadFile

from app.config import get_settings
from app.services import compress, convert, merge, verify
from app.utils import storage, validation
from app.utils.errors import UserFacingError, ValidationFailed
from app.utils.jobs import Reporter, ToolResult, jobs

router = APIRouter(prefix="/api/tools", tags=["tools"])


@dataclass(frozen=True)
class Tool:
    id: str
    category: str
    accepts: frozenset[str]
    multiple: bool
    output: str  # pdf | docx | pptx
    suffix: str = ""


TOOLS: dict[str, Tool] = {t.id: t for t in [
    Tool("word-to-pdf", "convert", frozenset({"doc", "docx"}), False, "pdf"),
    Tool("word-to-pptx", "convert", frozenset({"doc", "docx"}), False, "pptx"),
    Tool("pdf-to-word", "convert", frozenset({"pdf"}), False, "docx"),
    Tool("pdf-to-pptx", "convert", frozenset({"pdf"}), False, "pptx"),
    Tool("pptx-to-word", "convert", frozenset({"ppt", "pptx"}), False, "docx"),
    Tool("pptx-to-pdf", "convert", frozenset({"ppt", "pptx"}), False, "pdf"),
    Tool("merge-pdf", "merge", frozenset({"pdf"}), True, "pdf"),
    Tool("merge-word", "merge", frozenset({"doc", "docx"}), True, "docx"),
    Tool("merge-pptx", "merge", frozenset({"ppt", "pptx"}), True, "pptx"),
    Tool("compress-pdf", "compress", frozenset({"pdf"}), False, "pdf", "-compressed"),
    Tool("compress-word", "compress", frozenset({"doc", "docx"}), False, "docx", "-compressed"),
    Tool("compress-pptx", "compress", frozenset({"ppt", "pptx"}), False, "pptx", "-compressed"),
]}


@router.get("")
def list_tools() -> dict:
    return {"tools": [{"id": t.id, "category": t.category, "multiple": t.multiple} for t in TOOLS.values()]}


@router.post("/{tool_id}")
async def run_tool(
    tool_id: str,
    files: list[UploadFile] = File(...),
    level: str = Form("recommended"),
    mode: str = Form("editable"),
) -> dict:
    tool = TOOLS.get(tool_id)
    if tool is None:
        raise UserFacingError("Unknown tool.", 404, "unknown_tool")
    settings = get_settings()
    if not files:
        raise ValidationFailed("Please choose a file.", "no_file")
    if not tool.multiple and len(files) != 1:
        raise ValidationFailed("This tool accepts one file at a time.", "too_many_files")
    if tool.multiple and len(files) < 2:
        raise ValidationFailed("Please add at least two files to merge.", "need_two_files")
    if len(files) > settings.max_files_per_request:
        raise ValidationFailed(f"You can upload up to {settings.max_files_per_request} files at once.", "too_many_files")
    if level not in compress.LEVELS:
        raise ValidationFailed("Unknown compression level.", "bad_level")
    if mode not in {"editable", "layout"}:
        raise ValidationFailed("Unknown conversion mode.", "bad_mode")

    token, workdir = storage.create_workdir("jobs")
    try:
        saved: list[tuple[Path, str, str]] = []  # path, kind, display name
        total = 0
        for idx, up in enumerate(files):
            dest = workdir / "in" / f"{idx:02d}_{storage.new_token()[:12]}.bin"
            total += await validation.save_upload(up, dest)
            if total > settings.max_total_upload_size:
                raise ValidationFailed("The files are too large together.", "file_too_large")
            kind = validation.validate_file(dest, up.filename, set(tool.accepts))
            final = dest.with_suffix("." + kind)
            dest.rename(final)
            saved.append((final, kind, storage.safe_display_name(up.filename)))
    except Exception:
        storage.remove_workdir(workdir)
        raise

    job = jobs.create(tool.id, token, workdir)
    jobs.submit(job, lambda rep: _execute(tool, saved, workdir, level, mode, rep))
    return {"job_id": token}


def _execute(tool: Tool, saved: list[tuple[Path, str, str]], workdir: Path, level: str, mode: str, rep: Reporter) -> ToolResult:
    out_dir = workdir / "out"
    work = workdir / "work"
    work.mkdir(exist_ok=True)
    first_path, first_kind, first_name = saved[0]
    stem = storage.stem_of(first_name)
    tid = tool.id
    details: dict
    if tid == "word-to-pdf":
        path, details = convert.to_pdf(first_path, first_kind, out_dir, rep)
    elif tid == "pptx-to-pdf":
        path, details = convert.to_pdf(first_path, first_kind, out_dir, rep)
    elif tid == "pdf-to-word":
        path, details = convert.pdf_to_docx(first_path, out_dir, rep)
    elif tid == "pdf-to-pptx":
        path, details = convert.pdf_to_pptx(first_path, out_dir, rep)
    elif tid == "word-to-pptx":
        path, details = convert.docx_to_pptx(first_path, first_kind, out_dir, rep, mode)
    elif tid == "pptx-to-word":
        path, details = convert.pptx_to_docx(first_path, first_kind, out_dir, rep, mode)
    elif tid == "merge-pdf":
        path = out_dir / "merged.pdf"
        details = merge.merge_pdfs([p for p, _, _ in saved], path, rep)
        stem = "merged"
    elif tid == "merge-word":
        path = out_dir / "merged.docx"
        details = merge.merge_docx([(p, k) for p, k, _ in saved], path, work, rep)
        stem = "merged"
    elif tid == "merge-pptx":
        path = out_dir / "merged.pptx"
        details = merge.merge_pptx([(p, k) for p, k, _ in saved], path, work, rep)
        stem = "merged"
    elif tid == "compress-pdf":
        path, details = compress.compress_pdf(first_path, out_dir, level, rep)
    elif tid in {"compress-word", "compress-pptx"}:
        path, details = compress.compress_ooxml(first_path, first_kind, out_dir, level, rep)
    else:  # pragma: no cover
        raise UserFacingError("Unknown tool.", 404, "unknown_tool")

    verify.verify(path, tool.output)
    details.setdefault("input_size", first_path.stat().st_size if first_path.exists() else None)
    filename = f"{stem}{tool.suffix}.{tool.output}"
    return ToolResult(path, filename, verify.MEDIA_TYPES[tool.output], details)
