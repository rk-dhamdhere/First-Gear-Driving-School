from dataclasses import dataclass
from typing import Protocol
from uuid import UUID


class StorageError(Exception):
    pass


@dataclass(frozen=True)
class ObjectMetadata:
    filename: str
    content_type: str
    size: int


class DocumentStorage(Protocol):
    is_local: bool

    def put(
        self, key: str, content: bytes, content_type: str, filename: str
    ) -> None: ...

    def delete(self, key: str) -> None: ...

    def head(self, key: str) -> ObjectMetadata: ...

    def presign_download(
        self,
        key: str,
        document_id: UUID,
        filename: str,
        content_type: str,
        expires_in: int,
        content_url: str,
    ) -> str: ...

    def read_signed(
        self, key: str, expires_at: int, signature: str
    ) -> tuple[bytes, ObjectMetadata]: ...
