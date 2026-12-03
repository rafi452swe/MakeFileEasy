"""FastAPI application entry point."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.config import get_settings
from app.routers import images, jobs as jobs_router, tools
from app.utils import storage
from app.utils.errors import UserFacingError
from app.utils.jobs import jobs
from app.utils.ratelimit import RateLimitMiddleware

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("makefileeasy")


async def _cleanup_loop() -> None:
    interval = get_settings().cleanup_interval_seconds
    while True:
        try:
            await asyncio.sleep(interval)
            jobs.purge_expired()
            storage.cleanup_expired()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            logger.exception("cleanup failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    # Anything left over from a previous run is stale: files are never kept permanently.
    storage.cleanup_expired()
    task = asyncio.create_task(_cleanup_loop())
    logger.info("MakeFileEasy backend started (origins: %s)", settings.cors_origins)
    try:
        yield
    finally:
        task.cancel()
        jobs.shutdown()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="MakeFileEasy API", version=__version__, lifespan=lifespan,
                  docs_url=None if settings.app_env == "production" else "/docs", redoc_url=None)

    app.add_middleware(RateLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition", "Retry-After"],
        max_age=600,
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

    @app.exception_handler(UserFacingError)
    async def user_error(_: Request, exc: UserFacingError):
        return JSONResponse({"detail": exc.message, "code": exc.code}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        return JSONResponse({"detail": "The request was not valid. Please check your files and options.", "code": "bad_request"}, status_code=422)

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception):
        logger.exception("unhandled error")
        return JSONResponse({"detail": "Something went wrong on the server.", "code": "internal_error"}, status_code=500)

    app.include_router(tools.router)
    app.include_router(images.router)
    app.include_router(jobs_router.router)
    return app


app = create_app()
