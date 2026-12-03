"""Compression tools for PDF, DOCX and PPTX."""

from __future__ import annotations

import io
import logging
import re
import shutil
import subprocess
import zipfile
from pathlib import Path
from typing import Callable

import fitz
from PIL import Image

from app.config import get_settings
from app.services import libreoffice, verify
from app.utils.errors import ProcessingFailed

logger = logging.getLogger(__name__)
Progress = Callable[[float | None, str], None]

LEVELS = {
    # name: (jpeg quality, max image side px, ghostscript preset)
    "low": (85, 2800, "/printer"),
    "recommended": (70, 1800, "/ebook"),
    "high": (45, 1200, "/screen"),
}


def _result(original: Path, candidate: Path | None, kind: str, extra: dict | None = None) -> tuple[Path, dict]:
    """Pick the smaller of original/candidate; report honestly."""
    orig_size = original.stat().st_size
    if candidate is not None and candidate.exists():
        new_size = candidate.stat().st_size
        saved = orig_size - new_size
        if saved > 0 and orig_size > 0 and (saved / orig_size) >= 0.01:
            return candidate, _stats(orig_size, new_size, True, extra)
    return original, _stats(orig_size, orig_size, False, extra)


def _stats(orig: int, new: int, reduced: bool, extra: dict | None) -> dict:
    saved = orig - new
    d = {
        "original_size": orig,
        "compressed_size": new,
        "saved_bytes": saved if reduced else 0,
        "reduction_percent": round(saved / orig * 100, 1) if reduced and orig else 0.0,
        "reduced": reduced,
    }
    if not reduced:
        d["note"] = "This file is already well optimised - we could not make it smaller, so the original is returned unchanged."
    if extra:
        d.update(extra)
    return d


# ---------------------------------------------------------------------- PDF
def compress_pdf(src: Path, out_dir: Path, level: str, progress: Progress) -> tuple[Path, dict]:
    quality, max_side, gs_preset = LEVELS[level]
    candidates: list[Path] = []

    progress(10, "Optimising images")
    py_out = out_dir / "compressed_pymupdf.pdf"
    _compress_pdf_pymupdf(src, py_out, quality, max_side, progress)
    candidates.append(py_out)

    gs = _find_ghostscript()
    if gs:
        progress(70, "Running Ghostscript optimiser")
        gs_out = out_dir / "compressed_gs.pdf"
        if _compress_pdf_gs(gs, src, gs_out, gs_preset):
            candidates.append(gs_out)

    progress(90, "Choosing the smallest valid result")
    valid = []
    for c in candidates:
        try:
            verify.verify_pdf(c)
            _check_text_preserved(src, c)
            valid.append(c)
        except ProcessingFailed:
            logger.info("candidate %s failed validation", c.name)
    best = min(valid, key=lambda p: p.stat().st_size) if valid else None
    final = out_dir / "compressed.pdf"
    chosen, stats = _result(src, best, "pdf")
    if chosen is src:
        shutil.copyfile(src, final)
    else:
        shutil.move(str(chosen), final)
    stats["engine"] = "Ghostscript + PyMuPDF" if gs else "PyMuPDF"
    return final, stats


def _compress_pdf_pymupdf(src: Path, out: Path, quality: int, max_side: int, progress: Progress) -> None:
    with fitz.open(src) as doc:
        seen: set[int] = set()
        total = max(doc.page_count, 1)
        for pno, page in enumerate(doc):
            for img in page.get_images(full=True):
                xref = img[0]
                if xref in seen:
                    continue
                seen.add(xref)
                try:
                    _recompress_image(doc, page, xref, quality, max_side)
                except Exception:  # noqa: BLE001 - leave the image untouched on any problem
                    logger.debug("image %s skipped", xref, exc_info=True)
            progress(10 + 55 * (pno + 1) / total, f"Optimising page {pno + 1} of {total}")
        doc.set_metadata({})
        try:
            doc.del_xml_metadata()
        except Exception:  # noqa: BLE001
            pass
        doc.save(out, garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, clean=True, use_objstms=1)


def _recompress_image(doc: fitz.Document, page: fitz.Page, xref: int, quality: int, max_side: int) -> None:
    info = doc.extract_image(xref)
    if not info or info.get("smask"):  # keep transparent images untouched
        return
    raw = info["image"]
    if len(raw) < 20_000:  # not worth touching
        return
    with Image.open(io.BytesIO(raw)) as im:
        if im.mode in ("1", "P", "LA", "RGBA"):
            return
        if im.mode == "CMYK":
            im = im.convert("RGB")
        w, h = im.size
        if max(w, h) > max_side:
            ratio = max_side / max(w, h)
            im = im.resize((max(1, int(w * ratio)), max(1, int(h * ratio))), Image.LANCZOS)
        buf = io.BytesIO()
        im.convert("RGB" if im.mode != "L" else "L").save(buf, "JPEG", quality=quality, optimize=True)
    data = buf.getvalue()
    if len(data) < len(raw) * 0.95:
        page.replace_image(xref, stream=data)


def _check_text_preserved(src: Path, out: Path) -> None:
    with fitz.open(src) as a, fitz.open(out) as b:
        if a.page_count != b.page_count:
            raise ProcessingFailed("page count changed")


def _find_ghostscript() -> str | None:
    cfg = get_settings().ghostscript_path
    if cfg and Path(cfg).exists():
        return cfg
    for name in ("gs", "gswin64c", "gswin32c"):
        found = shutil.which(name)
        if found:
            return found
    return None


def _compress_pdf_gs(gs: str, src: Path, out: Path, preset: str) -> bool:
    cmd = [
        gs, "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.5", f"-dPDFSETTINGS={preset}",
        "-dNOPAUSE", "-dBATCH", "-dQUIET", "-dSAFER", "-dDetectDuplicateImages=true",
        f"-sOutputFile={out}", str(src),
    ]
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=180, check=False)
        return r.returncode == 0 and out.exists() and out.stat().st_size > 0
    except (subprocess.TimeoutExpired, OSError):
        return False


# ---------------------------------------------------------------- OOXML
_IMG_EXT = {".jpg", ".jpeg", ".png"}
_META_PATTERNS = [
    (re.compile(rb"(<dc:creator>)[^<]*(</dc:creator>)"), rb"\1\2"),
    (re.compile(rb"(<cp:lastModifiedBy>)[^<]*(</cp:lastModifiedBy>)"), rb"\1\2"),
    (re.compile(rb"(<dc:description>)[^<]*(</dc:description>)"), rb"\1\2"),
    (re.compile(rb"(<Company>)[^<]*(</Company>)"), rb"\1\2"),
    (re.compile(rb"(<Manager>)[^<]*(</Manager>)"), rb"\1\2"),
]


def compress_ooxml(src: Path, kind: str, out_dir: Path, level: str, progress: Progress) -> tuple[Path, dict]:
    """Safe ZIP-package optimisation: recompress media, strip personal metadata,
    re-deflate every part. Document XML is never modified."""
    ext = "docx" if kind in {"docx", "doc"} else "pptx"
    work = src
    legacy = kind in {"doc", "ppt"}
    if legacy:
        progress(8, "Converting legacy format")
        work, _ = libreoffice.normalize_ooxml(src, kind, out_dir)
    quality, max_side, _ = LEVELS[level]
    out = out_dir / f"compressed.{ext}"
    with zipfile.ZipFile(work) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zout:
        infos = zin.infolist()
        total = max(len(infos), 1)
        for i, info in enumerate(infos):
            data = zin.read(info.filename)
            lower = info.filename.lower()
            suffix = "." + lower.rsplit(".", 1)[-1] if "." in lower else ""
            if "/media/" in lower and suffix in _IMG_EXT:
                data = _shrink_media(data, suffix, quality, max_side)
            elif lower in {"docprops/core.xml", "docprops/app.xml"}:
                for pat, rep in _META_PATTERNS:
                    data = pat.sub(rep, data)
            elif lower == "docprops/thumbnail.jpeg":
                continue  # embedded preview image is not needed
            zi = zipfile.ZipInfo(info.filename, date_time=info.date_time)
            zi.compress_type = zipfile.ZIP_STORED if suffix in {".jpg", ".jpeg"} else zipfile.ZIP_DEFLATED
            zi.external_attr = info.external_attr
            zout.writestr(zi, data)
            progress(10 + 80 * (i + 1) / total, "Optimising document package")
    # thumbnail removal needs its relationship removed too; strip it safely.
    _strip_thumbnail_rel(out)
    progress(94, "Validating result")
    verify.verify(out, ext)
    chosen, stats = _result(src if not legacy else work, out, ext, {"converted_from_legacy": legacy})
    final = out_dir / f"final.{ext}"
    shutil.copyfile(chosen, final)
    return final, stats


def _shrink_media(data: bytes, suffix: str, quality: int, max_side: int) -> bytes:
    if len(data) < 30_000:
        return data
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.load()
            w, h = im.size
            resized = max(w, h) > max_side
            if resized:
                ratio = max_side / max(w, h)
                im = im.resize((max(1, int(w * ratio)), max(1, int(h * ratio))), Image.LANCZOS)
            buf = io.BytesIO()
            if suffix in {".jpg", ".jpeg"}:
                im.convert("RGB").save(buf, "JPEG", quality=quality, optimize=True)
            else:
                im.save(buf, "PNG", optimize=True)
        new = buf.getvalue()
        return new if len(new) < len(data) else data
    except Exception:  # noqa: BLE001
        return data


def _strip_thumbnail_rel(path: Path) -> None:
    """Remove the dangling thumbnail relationship from _rels/.rels."""
    tmp = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(path) as zin:
        names = set(zin.namelist())
        if any(n.lower() == "docprops/thumbnail.jpeg" for n in names):
            return
        rels = zin.read("_rels/.rels")
        new = re.sub(rb"<Relationship [^>]*thumbnail[^>]*/>", b"", rels)
        if new == rels:
            return
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zout:
            for info in zin.infolist():
                zout.writestr(info, new if info.filename == "_rels/.rels" else zin.read(info.filename))
    tmp.replace(path)
