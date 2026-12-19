from collections.abc import Mapping
from typing import Any


class AppException(Exception):
    def __init__(
        self,
        status_code: int,
        message: str,
        headers: Mapping[str, str] | None = None,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        extra: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.headers = dict(headers) if headers else None
        self.code = code
        self.details = details or {}
        self.extra = dict(extra or {})
