from urllib.parse import quote, unquote
from uuid import UUID

from botocore.client import BaseClient
from botocore.exceptions import BotoCoreError, ClientError

from app.integrations.storage.base import ObjectMetadata, StorageError


class S3DocumentStorage:
    is_local = False

    def __init__(
        self, client: BaseClient, signing_client: BaseClient, bucket: str
    ) -> None:
        self.client = client
        # Browsers may reach the storage at another address than this server does.
        self.signing_client = signing_client
        self.bucket = bucket

    def put(
        self, key: str, content: bytes, content_type: str, filename: str
    ) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=content,
                ContentType=content_type,
                Metadata={"original-filename": quote(filename, safe="")},
            )
        except (BotoCoreError, ClientError) as exc:
            raise StorageError("Private document storage is unavailable.") from exc

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except (BotoCoreError, ClientError) as exc:
            raise StorageError("Could not clean up the stored document.") from exc

    def head(self, key: str) -> ObjectMetadata:
        try:
            result = self.client.head_object(Bucket=self.bucket, Key=key)
            return ObjectMetadata(
                # A file sent to a signed upload URL has no name.
                filename=unquote(
                    result["Metadata"].get("original-filename", key.rsplit("/")[-1])
                ),
                content_type=result["ContentType"],
                size=result["ContentLength"],
            )
        except (BotoCoreError, ClientError, KeyError) as exc:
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
        disposition = f"attachment; filename*=UTF-8''{quote(filename, safe='')}"
        try:
            return self.signing_client.generate_presigned_url(
                "get_object",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "ResponseContentDisposition": disposition,
                    "ResponseContentType": content_type,
                },
                ExpiresIn=expires_in,
            )
        except (BotoCoreError, ClientError) as exc:
            raise StorageError("Could not create a secure download link.") from exc

    def read_signed(
        self, key: str, expires_at: int, signature: str
    ) -> tuple[bytes, ObjectMetadata]:
        raise StorageError("Direct downloads are available through signed S3 URLs.")
