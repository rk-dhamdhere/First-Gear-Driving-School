from datetime import time
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    app_name: str = "FirstGear API"
    app_version: str = "1.0.0"
    environment: str = "development"
    debug: bool = True
    database_url: str = Field(min_length=1)
    school_timezone: str = "Asia/Kolkata"
    school_open_time: str = "06:00"
    school_close_time: str = "20:00"
    # A SPLIT instructor works both shifts.
    morning_shift_start: time = time(6)
    morning_shift_end: time = time(13)
    evening_shift_start: time = time(13)
    evening_shift_end: time = time(20)
    default_travel_buffer_minutes: int = Field(default=15, ge=0)
    default_turnaround_buffer_minutes: int = Field(default=15, ge=15, le=30)
    slot_step_minutes: int = Field(default=15, ge=5)
    simulator_session_minutes: int = Field(default=30, gt=0)
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
        ]
    )
    log_level: str = "INFO"
    jwt_secret: str = Field(min_length=32)
    # Sent by FastAPI to n8n webhooks.
    n8n_webhook_secret: str = Field(min_length=32)
    # Sent by n8n to FastAPI.
    n8n_service_api_key: str = Field(min_length=32)
    n8n_webhook_url: str = "http://n8n:5678/webhook/firstgear-events"
    n8n_base_url: str | None = None
    n8n_api_key: str | None = None
    # Test-mode secrets only; a webhook is refused while its secret is unset.
    razorpay_test_webhook_secret: str | None = None
    cashfree_test_client_secret: str | None = None
    document_storage_backend: Literal["s3", "local"] = "s3"
    document_storage_bucket: str | None = None
    document_storage_region: str | None = None
    document_storage_endpoint_url: str | None = None
    document_storage_access_key_id: str | None = None
    document_storage_secret_access_key: str | None = None
    document_storage_local_path: Path | None = None
    # One working shift. Deactivating a user still takes effect on the next request.
    jwt_expires_minutes: int = Field(default=480, gt=0)
    # Telegram charges per code. Past this many in 24 hours, codes go by email only. 0: never.
    telegram_codes_per_day: int = Field(default=50, ge=0)
    # Browsers open the signed URLs, so this must be reachable from them. Unset for AWS S3.
    s3_endpoint_url: str | None = None
    s3_region: str = "us-east-1"
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    s3_bucket: str = "firstgear-documents"
    # Added to school fees, never to government fees. Confirm with the accountant.
    gst_rate_percent: Decimal = Field(default=Decimal(18), ge=0, le=100)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        parsed_url = make_url(value)
        if parsed_url.drivername != "postgresql+psycopg":
            raise ValueError("DATABASE_URL must use the postgresql+psycopg driver.")
        return value

    @field_validator("log_level")
    @classmethod
    def validate_log_level(cls, value: str) -> str:
        normalized = value.upper()
        if normalized not in {"CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG"}:
            raise ValueError("LOG_LEVEL must be a valid Python logging level.")
        return normalized


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
