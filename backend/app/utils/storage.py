"""Isolated temporary storage with automatic expiry.

Every job or image session gets its own randomly named directory below the
configured storage root. Directory names are random hex tokens that are never
derived from user input, which prevents path traversal. Original uploads are
stored under a generated name; the user's filename is only kept as metadata
for the download name.
"""

from __future__ import annotations

import logging
import re
import secrets
import shutil
import time
from pathlib import Path

from app.config import get_settings

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"^[a-f0-9]{32}$")


def new_token() -> str:
    return secrets.token_hex(16)


def is_valid_token(token: str) -> bool:
    return bool(_TOKEN_RE.match(token or ""))


def _root(kind: str) -> Path:
    root = get_settings().storage_path / kind
    root.mkdir(parents=True, exist_ok=True)
    return root


def create_workdir(kind: str, token: str | None = None) -> tuple[str, Path]:
    token = token or new_token()
    if not is_valid_token(token):
        raise ValueError("invalid token")
    path = _root(kind) / token
    path.mkdir(parents=True, exist_ok=False)
    (path / "in").mkdir()
    (path / "out").mkdir()
    return token, path


def get_workdir(kind: str, token: str) -> Path | None:
    if not is_valid_token(token):
        return None
    path = _root(kind) / token
    # resolve() guards against symlink trickery; the token regex already
    # guarantees no separators or dots.
    try:
        path.resolve().relative_to(_root(kind).resolve())
    except ValueError:
        return None
    return path if path.is_dir() else None


def remove_workdir(path: Path | None) -> None:
    if path and path.exists():
        shutil.rmtree(path, ignore_errors=True)


_SAFE_CHARS = re.compile(r"[^A-Za-z0-9._ \-()\[\]]+")


def safe_display_name(name: str | None, default: str = "file") -> str:
    """Sanitise a user-supplied filename for use in Content-Disposition only."""
    name = (name or "").replace("\\", "/").split("/")[-1]
    name = _SAFE_CHARS.sub("_", name).strip(" ._")
    return (name or default)[:120]


def stem_of(name: str) -> str:
    base = safe_display_name(name)
    return base.rsplit(".", 1)[0] if "." in base else base


def cleanup_expired() -> int:
    """Delete workdirs older than the retention period. Returns count removed."""
    settings = get_settings()
    cutoff = time.time() - settings.retention_seconds
    removed = 0
    root = settings.storage_path
    for kind_dir in root.iterdir() if root.exists() else []:
        if not kind_dir.is_dir():
            continue
        for d in kind_dir.iterdir():
            try:
                if d.stat().st_mtime < cutoff:
                    shutil.rmtree(d, ignore_errors=True) if d.is_dir() else d.unlink(missing_ok=True)
                    removed += 1
            except FileNotFoundError:
                continue
    if removed:
        logger.info("cleanup removed %d expired item(s)", removed)
    return removed


def touch(path: Path) -> None:
    try:
        path.touch(exist_ok=True)
    except OSError:
        pass
