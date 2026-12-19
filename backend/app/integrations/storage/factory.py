from functools import lru_cache
from pathlib import Path

import boto3
from botocore.exceptions import BotoCoreError

from app.core.config import settings
from app.integrations.storage.base import DocumentStorage, StorageError
from app.integrations.storage.local import LocalDocumentStorage
from app.integrations.storage.s3 import S3DocumentStorage


@lru_cache
def get_document_storage() -> DocumentStorage:
    if settings.document_storage_backend == "local":
        if settings.environment.lower() != "development":
            raise StorageError("Local document storage is only allowed in development.")
        default_path = Path(__file__).resolve().parents[3] / ".local-private-documents"
        return LocalDocumentStorage(
            settings.document_storage_local_path or default_path,
            settings.jwt_secret,
        )

    bucket = settings.document_storage_bucket
    region = settings.document_storage_region
    access_key = settings.document_storage_access_key_id
    secret_key = settings.document_storage_secret_access_key
    if not all((bucket, region, access_key, secret_key)):
        raise StorageError("S3 document storage is not fully configured.")
    try:
        client = boto3.client(
            "s3",
            region_name=region,
            endpoint_url=settings.document_storage_endpoint_url,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
        )
    except (BotoCoreError, ValueError) as exc:
        raise StorageError("S3 document storage configuration is invalid.") from exc
    return S3DocumentStorage(client, bucket)
