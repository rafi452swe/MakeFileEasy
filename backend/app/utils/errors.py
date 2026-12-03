"""User-safe error types. Messages are shown to end users, so they must never
contain filesystem paths, stack traces or other internal details."""

from __future__ import annotations


class UserFacingError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str = "bad_request") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class ValidationFailed(UserFacingError):
    def __init__(self, message: str, code: str = "invalid_file") -> None:
        super().__init__(message, 400, code)


class ProcessingFailed(UserFacingError):
    def __init__(self, message: str, code: str = "processing_failed") -> None:
        super().__init__(message, 422, code)


class DependencyUnavailable(UserFacingError):
    def __init__(self, message: str, code: str = "dependency_unavailable") -> None:
        super().__init__(message, 503, code)
