import hashlib
import hmac
import json
import time
from pathlib import Path
from urllib.parse import urlencode
from uuid import UUID

from app.integrations.storage.base import ObjectMetadata, StorageError


class LocalDocumentStorage:
    is_local = True

    def __init__(self, root: Path, signing_secret: str) -> None:
        self.root = root.resolve()
        self.signing_secret = signing_secret.encode()

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        try:
            path.relative_to(self.root)
        except ValueError as exc:
            raise StorageError("Invalid storage key.") from exc
        return path

    def put(
        self, key: str, content: bytes, content_type: str, filename: str
    ) -> None:
        path = self._path(key)
        metadata_path = path.with_suffix(".metadata")
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
            metadata_path.write_text(
                json.dumps(
                    {
                        "filename": filename,
                        "content_type": content_type,
                        "size": len(content),
                    }
                ),
                encoding="utf-8",
            )
        except OSError as exc:
            try:
                path.unlink(missing_ok=True)
                metadata_path.unlink(missing_ok=True)
            except OSError as cleanup_exc:
                raise StorageError(
                    "Local document storage failed and partial-file cleanup failed."
                ) from cleanup_exc
            raise StorageError("Local document storage is unavailable.") from exc

    def delete(self, key: str) -> None:
        path = self._path(key)
        try:
            path.unlink(missing_ok=True)
            path.with_suffix(".metadata").unlink(missing_ok=True)
        except OSError as exc:
            raise StorageError("Could not clean up the stored document.") from exc

    def head(self, key: str) -> ObjectMetadata:
        path = self._path(key)
        try:
            raw = json.loads(path.with_suffix(".metadata").read_text(encoding="utf-8"))
            return ObjectMetadata(
                filename=raw["filename"],
                content_type=raw["content_type"],
                size=raw["size"],
            )
        except (OSError, KeyError, TypeError, json.JSONDecodeError) as exc:
            raise StorageError("Stored document metadata is unavailable.") from exc

    def presign_download(
        self,
        key: str,
        document_id: UUID,
        filename: str,
        content_type: str,
        expires_in: int,
        content_url: str,
    ) -> str:
        expires_at = int(time.time()) + expires_in
        signature = self._signature(key, expires_at)
        return f"{content_url}?{urlencode({'expires': expires_at, 'signature': signature})}"

    def read_signed(
        self, key: str, expires_at: int, signature: str
    ) -> tuple[bytes, ObjectMetadata]:
        if expires_at <= int(time.time()) or not hmac.compare_digest(
            signature, self._signature(key, expires_at)
        ):
            raise StorageError("The download link is invalid or expired.")
        try:
            content = self._path(key).read_bytes()
        except OSError as exc:
            raise StorageError("Stored document is unavailable.") from exc
        return content, self.head(key)

    def _signature(self, key: str, expires_at: int) -> str:
        message = f"{key}:{expires_at}".encode()
        return hmac.new(self.signing_secret, message, hashlib.sha256).hexdigest()
