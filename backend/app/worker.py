import json
import time

from .config import settings
from .db import SessionLocal
from .models import JobStatus
from .queue import get_redis, publish_job_event
from .services import build_visualization_payload, update_job_progress


def emit_event(job) -> None:
    publish_job_event(
        {
            "job_id": job.id,
            "owner_id": job.owner_id,
            "status": job.status,
            "progress": job.progress,
            "detail": job.detail,
            "updated_at": job.updated_at.isoformat(),
        }
    )


def process_job(job_id: int, dataset: list[float], accent: str, scene_mode: str) -> None:
    db = SessionLocal()
    try:
        steps = [
            (JobStatus.RUNNING.value, 15, "Validating input dataset"),
            (JobStatus.RUNNING.value, 45, "Computing 3D layout"),
            (JobStatus.RUNNING.value, 80, "Building visualization payload"),
            (JobStatus.COMPLETED.value, 100, "3D scene data ready"),
        ]

        for status, progress, detail in steps:
            result_payload = ""
            if progress == 100:
                result_payload = build_visualization_payload(dataset, accent, scene_mode)
            job = update_job_progress(
                db=db,
                job_id=job_id,
                status=status,
                progress=progress,
                detail=detail,
                result_payload=result_payload,
            )
            if job is None:
                return
            emit_event(job)
            time.sleep(1.2)
    except Exception as exc:
        job = update_job_progress(
            db=db,
            job_id=job_id,
            status=JobStatus.FAILED.value,
            progress=100,
            detail=f"Worker failed: {exc}",
        )
        if job is not None:
            emit_event(job)
    finally:
        db.close()


def run_worker() -> None:
    client = get_redis()
    print(f"Worker listening on {settings.redis_queue_name}")
    while True:
        payload = client.blpop(settings.redis_queue_name, timeout=0)
        if payload is None:
            continue
        _, raw = payload
        data = json.loads(raw)
        process_job(
            int(data["job_id"]),
            data.get("dataset", []),
            data.get("accent", "#c46c2f"),
            data.get("scene_mode", "bars"),
        )


if __name__ == "__main__":
    run_worker()
