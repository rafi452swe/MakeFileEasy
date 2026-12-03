"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
import tempfile
from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = Field(default="development", alias="APP_ENV")

    # Comma separated list of allowed browser origins, e.g.
    # "https://makefileeasy.netlify.app,http://localhost:3000"
    cors_allowed_origins: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000", alias="CORS_ALLOWED_ORIGINS"
    )

    # Maximum size of a single uploaded file in bytes (default 50 MB).
    max_upload_size: int = Field(default=50 * 1024 * 1024, alias="MAX_UPLOAD_SIZE")
    # Maximum combined size of all files in one request (default 150 MB).
    max_total_upload_size: int = Field(default=150 * 1024 * 1024, alias="MAX_TOTAL_UPLOAD_SIZE")
    max_files_per_request: int = Field(default=20, alias="MAX_FILES_PER_REQUEST")
    max_images_per_session: int = Field(default=50, alias="MAX_IMAGES_PER_SESSION")

    # How long uploaded and generated files are kept before automatic deletion.
    file_retention_minutes: int = Field(default=30, alias="FILE_RETENTION_MINUTES")
    cleanup_interval_seconds: int = Field(default=60, alias="CLEANUP_INTERVAL_SECONDS")

    storage_dir: str = Field(
        default_factory=lambda: str(Path(tempfile.gettempdir()) / "makefileeasy"),
        alias="STORAGE_DIR",
    )

    # Concurrency of heavy processing jobs.
    max_workers: int = Field(default=2, alias="MAX_WORKERS")
    libreoffice_path: str | None = Field(default=None, alias="LIBREOFFICE_PATH")
    libreoffice_timeout: int = Field(default=180, alias="LIBREOFFICE_TIMEOUT")
    ghostscript_path: str | None = Field(default=None, alias="GHOSTSCRIPT_PATH")

    # Rate limiting (requests per minute per client IP).
    rate_limit_uploads_per_minute: int = Field(default=30, alias="RATE_LIMIT_UPLOADS_PER_MINUTE")
    rate_limit_requests_per_minute: int = Field(default=600, alias="RATE_LIMIT_REQUESTS_PER_MINUTE")
    # Trust the first X-Forwarded-For hop (enable behind Render/Railway/NGINX proxies).
    trust_proxy: bool = Field(default=True, alias="TRUST_PROXY")

    @field_validator("max_upload_size", "max_total_upload_size")
    @classmethod
    def _positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("must be positive")
        return v

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_allowed_origins.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.storage_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def retention_seconds(self) -> int:
        return max(1, self.file_retention_minutes) * 60


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()


os.environ.setdefault("PYTHONIOENCODING", "utf-8")
