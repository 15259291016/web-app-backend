from pathlib import Path
from uuid import uuid4

import boto3

from .config import settings


class StorageBackend:
    name = "base"

    async def save(self, filename: str, content_type: str, content: bytes) -> tuple[str, str]:
        raise NotImplementedError


class LocalStorageBackend(StorageBackend):
    name = "local"

    def __init__(self) -> None:
        self.upload_dir = Path(settings.upload_dir)
        self.upload_dir.mkdir(parents=True, exist_ok=True)

    async def save(self, filename: str, content_type: str, content: bytes) -> tuple[str, str]:
        extension = Path(filename).suffix
        object_key = f"{uuid4().hex}{extension}"
        target = self.upload_dir / object_key
        target.write_bytes(content)
        return object_key, ""


class S3StorageBackend(StorageBackend):
    name = "s3"

    def __init__(self) -> None:
        self.bucket_name = settings.s3_bucket_name
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key_id,
            aws_secret_access_key=settings.s3_secret_access_key,
            region_name=settings.s3_region,
        )

    async def save(self, filename: str, content_type: str, content: bytes) -> tuple[str, str]:
        extension = Path(filename).suffix
        object_key = f"uploads/{uuid4().hex}{extension}"
        self.client.put_object(
            Bucket=self.bucket_name,
            Key=object_key,
            Body=content,
            ContentType=content_type,
        )
        return object_key, self.bucket_name


def get_storage_backend() -> StorageBackend:
    if settings.storage_backend == "s3":
        return S3StorageBackend()
    return LocalStorageBackend()
