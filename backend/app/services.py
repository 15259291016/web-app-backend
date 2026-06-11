import csv
import json
from datetime import datetime
from io import StringIO

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Job, JobStatus, StoredFile, User, UserRole
from .queue import enqueue_job
from .storage import get_storage_backend


def ensure_admin_user(db: Session, username: str, hashed_password: str) -> None:
    existing = db.scalar(select(User).where(User.username == username))
    if existing is None:
        db.add(User(username=username, hashed_password=hashed_password, role=UserRole.ADMIN.value))
        db.commit()


async def save_upload(owner_id: int, file: UploadFile, db: Session) -> StoredFile:
    storage = get_storage_backend()
    content = await file.read()
    object_key, bucket_name = await storage.save(
        filename=file.filename or "upload.bin",
        content_type=file.content_type or "application/octet-stream",
        content=content,
    )

    item = StoredFile(
        owner_id=owner_id,
        original_name=file.filename or object_key,
        object_key=object_key,
        storage_backend=storage.name,
        bucket_name=bucket_name,
        content_type=file.content_type or "application/octet-stream",
        size=len(content),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def normalize_dataset(raw: str) -> list[float]:
    values: list[float] = []
    for item in raw.replace("\n", ",").split(","):
        stripped = item.strip()
        if not stripped:
            continue
        try:
            values.append(float(stripped))
        except ValueError:
            continue
    return values[:16] or [12, 28, 18, 34, 22, 30]


def extract_numeric_dataset_from_bytes(content: bytes) -> list[float]:
    text = content.decode("utf-8-sig", errors="ignore")
    reader = csv.reader(StringIO(text))
    values: list[float] = []

    for row in reader:
        for cell in row:
            stripped = cell.strip()
            if not stripped:
                continue
            try:
                values.append(float(stripped))
            except ValueError:
                continue

    return values[:16] or [12, 28, 18, 34, 22, 30]


def extract_numeric_dataset_from_csv(content: bytes, value_column: str = "") -> list[float]:
    text = content.decode("utf-8-sig", errors="ignore")
    rows = list(csv.reader(StringIO(text)))
    if not rows:
        return [12, 28, 18, 34, 22, 30]

    header = [cell.strip() for cell in rows[0]]
    normalized_column = value_column.strip().lower()

    if normalized_column and any(cell for cell in header):
        try:
            column_index = next(
                index for index, cell in enumerate(header) if cell.strip().lower() == normalized_column
            )
        except StopIteration:
            column_index = 0

        values: list[float] = []
        for row in rows[1:]:
            if column_index >= len(row):
                continue
            cell = row[column_index].strip()
            if not cell:
                continue
            try:
                values.append(float(cell))
            except ValueError:
                continue
        return values[:16] or extract_numeric_dataset_from_bytes(content)

    return extract_numeric_dataset_from_bytes(content)


def build_visualization_payload(dataset: list[float], accent: str, scene_mode: str) -> str:
    max_value = max(dataset) if dataset else 1
    bars = []
    scatter = []
    wave = []

    for index, value in enumerate(dataset):
        height = round(max(value / max_value * 3.4, 0.45), 3)
        x = round((index - (len(dataset) - 1) / 2) * 0.7, 3)
        z = round(((index % 2) - 0.5) * 0.9, 3)

        bars.append(
            {
                "id": index + 1,
                "value": value,
                "height": height,
                "x": x,
                "z": z,
            }
        )
        scatter.append(
            {
                "id": index + 1,
                "value": value,
                "size": round(max(value / max_value * 0.4, 0.12), 3),
                "x": x,
                "y": round(height * 0.5, 3),
                "z": round((((index % 3) - 1) * 0.7) + z * 0.5, 3),
            }
        )
        wave.append(
            {
                "id": index + 1,
                "value": value,
                "x": x,
                "y": round((value / max_value) * 1.8, 3),
                "z": round((index - len(dataset) / 2) * 0.22, 3),
            }
        )

    return json.dumps(
        {
            "scene_mode": scene_mode,
            "accent": accent,
            "dataset": dataset,
            "bars": bars,
            "scatter": scatter,
            "wave": wave,
            "summary": {
                "count": len(dataset),
                "max": max_value,
                "avg": round(sum(dataset) / len(dataset), 2),
            },
        }
    )


def create_job(
    owner_id: int,
    title: str,
    dataset: str,
    accent: str,
    scene_mode: str,
    db: Session,
) -> Job:
    normalized = normalize_dataset(dataset)
    job = Job(
        owner_id=owner_id,
        title=title,
        status=JobStatus.QUEUED.value,
        progress=0,
        detail="Dataset queued for backend processing",
        queue_name="default",
        result_payload=build_visualization_payload(normalized, accent, scene_mode),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    enqueue_job(
        {
            "job_id": job.id,
            "owner_id": owner_id,
            "dataset": normalized,
            "accent": accent,
            "scene_mode": scene_mode,
        }
    )
    return job


def update_job_progress(
    *,
    db: Session,
    job_id: int,
    status: str,
    progress: int,
    detail: str,
    result_payload: str = "",
) -> Job | None:
    job = db.get(Job, job_id)
    if job is None:
        return None

    job.status = status
    job.progress = progress
    job.detail = detail
    if result_payload:
        job.result_payload = result_payload
    job.updated_at = datetime.utcnow()
    db.add(job)
    db.commit()
    db.refresh(job)
    return job
