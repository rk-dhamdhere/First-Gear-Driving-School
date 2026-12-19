from collections.abc import Mapping
from typing import Any


class AppException(Exception):
    def __init__(
        self,
        status_code: int,
        message: str,
        headers: Mapping[str, str] | None = None,
        extra: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.headers = dict(headers) if headers else None
        # More fields for the JSON body, such as alternative slots.
        self.extra = dict(extra or {})
