import tempfile
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    app_name: str = "Luminous API"
    secret_key: str = "change-this-secret-in-production"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14
    algorithm: str = "HS256"
    database_url: str = f"sqlite:///{(Path(tempfile.gettempdir()) / 'luminous-api.db').as_posix()}"
    cors_origins: list[str] = ["http://localhost:3000"]

    storage_backend: str = "local"
    upload_dir: str = str(BASE_DIR / "data" / "uploads")
    s3_endpoint_url: str | None = None
    s3_access_key_id: str | None = None
    s3_secret_access_key: str | None = None
    s3_bucket_name: str = "luminous-files"
    s3_region: str = "auto"

    redis_url: str = "redis://localhost:6379/0"
    redis_queue_name: str = "luminous:jobs:queue"
    redis_events_channel: str = "luminous:jobs:events"

    default_admin_username: str = "admin"
    default_admin_password: str = "admin123456"

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("storage_backend")
    @classmethod
    def validate_storage_backend(cls, value: str) -> str:
        normalized = value.lower()
        if normalized not in {"local", "s3"}:
            raise ValueError("storage_backend must be 'local' or 's3'")
        return normalized


settings = Settings()
