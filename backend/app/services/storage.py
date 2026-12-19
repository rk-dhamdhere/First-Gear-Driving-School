"""Signed URLs for private document storage. Signing is offline: no network call."""

from functools import lru_cache
from typing import Any

import boto3
from botocore.config import Config

from app.core.config import settings

URL_EXPIRES_IN = 300


@lru_cache
def _client() -> Any:
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            # Otherwise the signature would demand a checksum of an empty file.
            request_checksum_calculation="when_required",
        ),
    )


def sign_upload(key: str, content_type: str, size_bytes: int) -> dict[str, Any]:
    url = _client().generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.s3_bucket,
            "Key": key,
            "ContentType": content_type,
            "ContentLength": size_bytes,
            # One upload per URL, so a file cannot be swapped after it was verified.
            "IfNoneMatch": "*",
        },
        ExpiresIn=URL_EXPIRES_IN,
    )
    return {
        "url": url,
        "expires_in": URL_EXPIRES_IN,
        "headers": {"Content-Type": content_type, "If-None-Match": "*"},
    }


def sign_download(key: str) -> dict[str, Any]:
    url = _client().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.s3_bucket, "Key": key},
        ExpiresIn=URL_EXPIRES_IN,
    )
    return {"url": url, "expires_in": URL_EXPIRES_IN}
