"""Merge tools: PDF (pypdf), Word (docxcompose), PowerPoint (package merge)."""

from __future__ import annotations

from pathlib import Path
from typing import Callable

from pypdf import PdfReader, PdfWriter

from app.services import libreoffice, verify
from app.services.pptx_merge import merge_presentations
from app.utils.errors import ProcessingFailed

Progress = Callable[[float | None, str], None]


def merge_pdfs(paths: list[Path], out: Path, progress: Progress) -> dict:
    writer = PdfWriter()
    for i, p in enumerate(paths, start=1):
        progress(5 + 85 * (i - 1) / len(paths), f"Adding file {i} of {len(paths)}")
        try:
            reader = PdfReader(str(p))
            for page in reader.pages:
                writer.add_page(page)
        except Exception as exc:  # noqa: BLE001
            raise ProcessingFailed(f"File {i} could not be read as a PDF.") from exc
    progress(92, "Writing merged PDF")
    with out.open("wb") as fh:
        writer.write(fh)
    pages = verify.verify_pdf(out)
    return {"pages": pages, "files": len(paths)}


def merge_docx(paths: list[tuple[Path, str]], out: Path, work: Path, progress: Progress) -> dict:
    from docx import Document
    from docxcompose.composer import Composer

    normalized: list[Path] = []
    for i, (p, kind) in enumerate(paths, start=1):
        if kind == "doc":
            progress(5 + 30 * (i - 1) / len(paths), f"Converting legacy file {i}")
            p, _ = libreoffice.normalize_ooxml(p, "doc", work)
        normalized.append(p)
    master = Document(str(normalized[0]))
    composer = Composer(master)
    for i, p in enumerate(normalized[1:], start=2):
        progress(40 + 50 * (i - 2) / max(len(normalized) - 1, 1), f"Merging document {i} of {len(normalized)}")
        try:
            master.add_page_break()
            composer.append(Document(str(p)))
        except Exception as exc:  # noqa: BLE001
            raise ProcessingFailed(f"Document {i} could not be merged.") from exc
    progress(92, "Saving merged document")
    composer.save(str(out))
    blocks = verify.verify_docx(out)
    return {"files": len(paths), "blocks": blocks}


def merge_pptx(paths: list[tuple[Path, str]], out: Path, work: Path, progress: Progress) -> dict:
    normalized: list[Path] = []
    for i, (p, kind) in enumerate(paths, start=1):
        if kind == "ppt":
            progress(5 + 25 * (i - 1) / len(paths), f"Converting legacy file {i}")
            p, _ = libreoffice.normalize_ooxml(p, "ppt", work)
        normalized.append(p)

    def rep(idx: int, total: int, stage: str) -> None:
        progress(30 + 60 * idx / total, stage)

    try:
        stats = merge_presentations(normalized, out, rep)
    except ProcessingFailed:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ProcessingFailed("The presentations could not be merged.") from exc
    slides = verify.verify_pptx(out)
    if slides != stats["slides"]:
        raise ProcessingFailed("The merged presentation has an unexpected slide count.")
    return {"files": len(paths), **stats}
