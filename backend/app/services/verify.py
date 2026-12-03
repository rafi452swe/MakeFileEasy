"""Output verification. Every generated file is re-opened with an independent
parser before it is offered for download, so users never receive an empty or
corrupted document."""

from __future__ import annotations

import zipfile
from pathlib import Path

from app.utils.errors import ProcessingFailed

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


def verify_pdf(path: Path, min_pages: int = 1) -> int:
    import fitz
    from pypdf import PdfReader

    try:
        with fitz.open(path) as doc:
            pages = doc.page_count
            if pages < min_pages:
                raise ProcessingFailed("The generated PDF has no pages.")
            # Render a tiny thumbnail of the first page to prove it decodes.
            doc[0].get_pixmap(matrix=fitz.Matrix(0.1, 0.1))
        PdfReader(str(path), strict=False).pages[0]
    except ProcessingFailed:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ProcessingFailed("The generated PDF failed validation.") from exc
    return pages


def verify_docx(path: Path, require_content: bool = True) -> int:
    from docx import Document

    try:
        _zip_ok(path)
        doc = Document(str(path))
        blocks = len(doc.paragraphs) + len(doc.tables)
        has_text = any(p.text.strip() for p in doc.paragraphs) or bool(doc.tables)
        has_media = any(n.startswith("word/media/") for n in zipfile.ZipFile(path).namelist())
    except Exception as exc:  # noqa: BLE001
        raise ProcessingFailed("The generated Word document failed validation.") from exc
    if require_content and not (has_text or has_media):
        raise ProcessingFailed("The generated Word document is empty.")
    return blocks


def verify_pptx(path: Path, min_slides: int = 1) -> int:
    from pptx import Presentation

    try:
        _zip_ok(path)
        prs = Presentation(str(path))
        count = len(prs.slides)
        for slide in prs.slides:  # touch every slide part
            _ = slide.slide_layout
            list(slide.shapes)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingFailed("The generated PowerPoint file failed validation.") from exc
    if count < min_slides:
        raise ProcessingFailed("The generated presentation has no slides.")
    return count


def _zip_ok(path: Path) -> None:
    with zipfile.ZipFile(path) as zf:
        if zf.testzip() is not None:
            raise ProcessingFailed("The generated file is corrupted.")


def verify(path: Path, kind: str) -> int:
    if kind == "pdf":
        return verify_pdf(path)
    if kind == "docx":
        return verify_docx(path)
    if kind == "pptx":
        return verify_pptx(path)
    raise ValueError(kind)
