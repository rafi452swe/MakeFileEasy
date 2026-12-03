"""Upload validation: extension allow-lists, magic-byte signatures, size limits
and ZIP-bomb protection for OOXML packages."""

from __future__ import annotations

import zipfile
from pathlib import Path

from fastapi import UploadFile

from app.config import get_settings
from app.utils.errors import ValidationFailed

CHUNK = 1024 * 1024

# Logical kinds and the extensions that map to them.
EXTENSIONS: dict[str, str] = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".doc": "doc",
    ".pptx": "pptx",
    ".ppt": "ppt",
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
    ".webp": "image",
}

KIND_LABELS = {
    "pdf": "PDF",
    "docx": "Word (DOCX)",
    "doc": "Word (DOC)",
    "pptx": "PowerPoint (PPTX)",
    "ppt": "PowerPoint (PPT)",
    "image": "image (JPG, PNG, WEBP)",
}

OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
ZIP_MAGIC = b"PK\x03\x04"

# ZIP bomb guards for OOXML documents.
MAX_ZIP_ENTRIES = 10_000
MAX_ZIP_UNCOMPRESSED = 1024 * 1024 * 1024  # 1 GB
MAX_ZIP_RATIO = 200


def extension_kind(filename: str | None) -> str | None:
    name = (filename or "").lower().strip()
    if "." not in name:
        return None
    return EXTENSIONS.get("." + name.rsplit(".", 1)[-1])


async def save_upload(upload: UploadFile, dest: Path, max_bytes: int | None = None) -> int:
    """Stream an upload to *dest* enforcing the size limit. Returns the size."""
    limit = max_bytes or get_settings().max_upload_size
    size = 0
    try:
        with dest.open("wb") as fh:
            while True:
                chunk = await upload.read(CHUNK)
                if not chunk:
                    break
                size += len(chunk)
                if size > limit:
                    raise ValidationFailed(
                        f"'{_short(upload.filename)}' is larger than the "
                        f"{limit // (1024 * 1024)} MB upload limit.",
                        code="file_too_large",
                    )
                fh.write(chunk)
    except ValidationFailed:
        dest.unlink(missing_ok=True)
        raise
    if size == 0:
        dest.unlink(missing_ok=True)
        raise ValidationFailed(f"'{_short(upload.filename)}' is empty.", code="empty_file")
    return size


def _short(name: str | None) -> str:
    name = (name or "file").replace("\\", "/").split("/")[-1]
    return name if len(name) <= 60 else name[:57] + "..."


def _ole_streams(head: bytes) -> bytes:
    return head


def sniff_kind(path: Path) -> str | None:
    """Detect the real file type from its content."""
    with path.open("rb") as fh:
        head = fh.read(2048)
    if not head:
        return None
    if b"%PDF-" in head[:1024]:
        return "pdf"
    if head.startswith(b"\xff\xd8\xff"):
        return "image"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image"
    if head.startswith(ZIP_MAGIC):
        try:
            with zipfile.ZipFile(path) as zf:
                names = set(zf.namelist())
        except zipfile.BadZipFile:
            return None
        if "[Content_Types].xml" not in names:
            return None
        if "word/document.xml" in names:
            return "docx"
        if "ppt/presentation.xml" in names:
            return "pptx"
        return None
    if head.startswith(OLE_MAGIC):
        data = path.read_bytes()
        if "EncryptedPackage".encode("utf-16-le") in data:
            return "encrypted-ooxml"
        if "WordDocument".encode("utf-16-le") in data:
            return "doc"
        if "PowerPoint Document".encode("utf-16-le") in data:
            return "ppt"
        return None
    return None


def check_zip_safety(path: Path) -> None:
    try:
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                raise ValidationFailed("This document contains too many internal parts.")
            total = 0
            for info in infos:
                name = info.filename
                if name.startswith("/") or ".." in name.split("/"):
                    raise ValidationFailed("This document contains unsafe internal paths.")
                total += info.file_size
                if info.compress_size and info.file_size / max(info.compress_size, 1) > MAX_ZIP_RATIO and info.file_size > 50 * 1024 * 1024:
                    raise ValidationFailed("This document has a suspicious compression ratio.")
            if total > MAX_ZIP_UNCOMPRESSED:
                raise ValidationFailed("This document expands to an unsafe size.")
            bad = zf.testzip()
            if bad is not None:
                raise ValidationFailed("This document is damaged and cannot be read.")
    except zipfile.BadZipFile as exc:
        raise ValidationFailed("This document is damaged and cannot be read.") from exc


def validate_file(path: Path, original_name: str | None, allowed: set[str]) -> str:
    """Validate extension + signature. Returns the detected kind."""
    name = _short(original_name)
    ext_kind = extension_kind(original_name)
    allowed_labels = ", ".join(sorted({KIND_LABELS[k] for k in allowed}))
    if ext_kind is None or ext_kind not in allowed:
        raise ValidationFailed(
            f"'{name}' is not a supported file type. Allowed: {allowed_labels}.",
            code="unsupported_type",
        )
    real = sniff_kind(path)
    if real == "encrypted-ooxml":
        raise ValidationFailed(
            f"'{name}' is password-protected. Please remove the password and try again.",
            code="encrypted",
        )
    if real is None or real != ext_kind:
        raise ValidationFailed(
            f"'{name}' does not look like a valid {KIND_LABELS[ext_kind]} file. "
            "The file may be damaged or renamed.",
            code="signature_mismatch",
        )
    if real in {"docx", "pptx"}:
        check_zip_safety(path)
    if real == "pdf":
        _check_pdf(path, name)
    if real == "image":
        _check_image(path, name)
    return real


def _check_pdf(path: Path, name: str) -> None:
    import fitz  # PyMuPDF

    try:
        with fitz.open(path) as doc:
            if doc.needs_pass:
                raise ValidationFailed(
                    f"'{name}' is password-protected. Please unlock it and try again.",
                    code="encrypted",
                )
            if doc.page_count == 0:
                raise ValidationFailed(f"'{name}' has no pages.", code="empty_document")
    except ValidationFailed:
        raise
    except Exception as exc:  # noqa: BLE001 - any parser error means invalid input
        raise ValidationFailed(f"'{name}' is damaged and cannot be opened as a PDF.") from exc


def _check_image(path: Path, name: str) -> None:
    from PIL import Image

    try:
        with Image.open(path) as im:
            im.verify()
        with Image.open(path) as im:
            w, h = im.size
            if w < 8 or h < 8:
                raise ValidationFailed(f"'{name}' is too small to process.")
            if w * h > 200_000_000:
                raise ValidationFailed(f"'{name}' is too large ({w}x{h} pixels).")
    except ValidationFailed:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ValidationFailed(f"'{name}' is damaged and cannot be opened as an image.") from exc
