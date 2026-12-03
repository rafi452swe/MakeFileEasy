"""Image -> PDF: per-image automatic enhancement + A4 PDF assembly."""

from __future__ import annotations

from pathlib import Path
from typing import Callable

import fitz

from app.services import verify
from app.utils.errors import ProcessingFailed

Progress = Callable[[float | None, str], None]

A4_W, A4_H = 595.28, 841.89
MARGIN = 18.0


def build_pdf(images: list[Path], out: Path, progress: Progress) -> dict:
    if not images:
        raise ProcessingFailed("Add at least one image first.", code="no_images")
    doc = fitz.open()
    try:
        total = len(images)
        for i, img in enumerate(images, start=1):
            progress(5 + 85 * (i - 1) / total, f"Adding image {i} of {total}")
            try:
                pix = fitz.Pixmap(str(img))
                iw, ih = pix.width, pix.height
                pix = None
            except Exception as exc:  # noqa: BLE001
                raise ProcessingFailed(f"Image {i} could not be read.") from exc
            landscape = iw > ih * 1.15
            pw, ph = (A4_H, A4_W) if landscape else (A4_W, A4_H)
            page = doc.new_page(width=pw, height=ph)
            box = fitz.Rect(MARGIN, MARGIN, pw - MARGIN, ph - MARGIN)
            ratio = min(box.width / iw, box.height / ih)  # fit proportionally, never stretch
            w, h = iw * ratio, ih * ratio
            x0 = box.x0 + (box.width - w) / 2
            y0 = box.y0 + (box.height - h) / 2
            page.insert_image(fitz.Rect(x0, y0, x0 + w, y0 + h), filename=str(img), keep_proportion=True)
        progress(94, "Writing PDF")
        doc.save(out, garbage=3, deflate=True)
    finally:
        doc.close()
    pages = verify.verify_pdf(out, min_pages=len(images))
    return {"pages": pages}
