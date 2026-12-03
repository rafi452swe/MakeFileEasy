"""LibreOffice headless wrapper.

Each conversion runs with its own throw-away user profile so several
conversions can run concurrently and a crashed instance never poisons later
runs. Uploaded documents are only *converted*; macros are never executed
(LibreOffice's default macro security blocks them in headless conversion).
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import sys
import tempfile
from functools import lru_cache
from pathlib import Path

from app.config import get_settings
from app.utils.errors import DependencyUnavailable, ProcessingFailed

logger = logging.getLogger(__name__)

_CANDIDATES = [
    r"C:\Program Files\LibreOffice\program\soffice.exe",
    r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    "/usr/bin/soffice",
    "/usr/bin/libreoffice",
    "/usr/lib/libreoffice/program/soffice",
    "/opt/libreoffice/program/soffice",
    "/Applications/LibreOffice.app/Contents/MacOS/soffice",
]


@lru_cache
def find_soffice() -> str | None:
    configured = get_settings().libreoffice_path
    if configured and Path(configured).exists():
        return configured
    for name in ("soffice", "libreoffice"):
        found = shutil.which(name)
        if found:
            return found
    for cand in _CANDIDATES:
        if Path(cand).exists():
            return cand
    return None


def available() -> bool:
    return find_soffice() is not None


def require() -> str:
    path = find_soffice()
    if not path:
        raise DependencyUnavailable(
            "This conversion needs LibreOffice, which is not installed on the server. "
            "Please contact the site owner."
        )
    return path


# target extension -> LibreOffice filter
FILTERS = {
    "pdf_writer": "pdf:writer_pdf_Export",
    "pdf_impress": "pdf:impress_pdf_Export",
    "docx": 'docx:MS Word 2007 XML',
    "pptx": 'pptx:Impress MS PowerPoint 2007 XML',
}


def convert(src: Path, out_dir: Path, target: str, expected_ext: str) -> Path:
    """Convert *src* with LibreOffice. *target* is a key of FILTERS."""
    soffice = require()
    out_dir.mkdir(parents=True, exist_ok=True)
    profile = Path(tempfile.mkdtemp(prefix="lo_profile_", dir=get_settings().storage_path))
    cmd = [
        soffice,
        f"-env:UserInstallation={profile.resolve().as_uri()}",
        "--headless",
        "--invisible",
        "--nologo",
        "--nodefault",
        "--nofirststartwizard",
        "--nolockcheck",
        "--norestore",
        "--convert-to",
        FILTERS[target],
        "--outdir",
        str(out_dir),
        str(src),
    ]
    env = os.environ.copy()
    env.setdefault("HOME", str(profile))
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            timeout=get_settings().libreoffice_timeout,
            env=env,
            creationflags=creationflags,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise ProcessingFailed(
            "The conversion took too long and was stopped. Try a smaller document."
        ) from exc
    finally:
        shutil.rmtree(profile, ignore_errors=True)

    produced = out_dir / f"{src.stem}.{expected_ext}"
    if proc.returncode != 0 or not produced.exists() or produced.stat().st_size == 0:
        logger.warning(
            "LibreOffice failed rc=%s stdout=%s stderr=%s",
            proc.returncode,
            proc.stdout[-500:],
            proc.stderr[-500:],
        )
        raise ProcessingFailed(
            "The document could not be converted. It may be damaged or use unsupported features."
        )
    return produced


def to_pdf(src: Path, out_dir: Path, kind: str) -> Path:
    target = "pdf_impress" if kind in {"pptx", "ppt"} else "pdf_writer"
    return convert(src, out_dir, target, "pdf")


def normalize_ooxml(src: Path, kind: str, out_dir: Path) -> tuple[Path, str]:
    """Convert legacy .doc/.ppt to .docx/.pptx. OOXML files are returned unchanged."""
    if kind == "doc":
        return convert(src, out_dir, "docx", "docx"), "docx"
    if kind == "ppt":
        return convert(src, out_dir, "pptx", "pptx"), "pptx"
    return src, kind
