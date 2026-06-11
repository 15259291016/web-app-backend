import asyncio
import contextlib
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .auth import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password,
    require_role,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_password,
)
from .config import settings
from .db import Base, engine, get_db
from .models import Job, StoredFile, User, UserRole
from .queue import get_redis
from .schemas import (
    AdminSummaryResponse,
    FileResponse,
    JobCreateRequest,
    JobResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenPairResponse,
    UserResponse,
)
from .services import create_job, ensure_admin_user, extract_numeric_dataset_from_csv, save_upload
from .ws import manager


async def redis_event_listener() -> None:
    client = get_redis()
    pubsub = client.pubsub()
    pubsub.subscribe(settings.redis_events_channel)
    try:
        while True:
            message = pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if message and message.get("data"):
                payload = json.loads(message["data"])
                await manager.send_to_user(int(payload["owner_id"]), payload)
            await asyncio.sleep(0.1)
    finally:
        pubsub.close()
        client.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    if settings.database_url.startswith("sqlite:///"):
        db_path = Path(settings.database_url.removeprefix("sqlite:///"))
        db_path.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    db = Session(bind=engine)
    try:
        ensure_admin_user(db, settings.default_admin_username, hash_password(settings.default_admin_password))
    finally:
        db.close()

    listener = asyncio.create_task(redis_event_listener())
    try:
        yield
    finally:
        listener.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await listener


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "service": settings.app_name,
        "storage_backend": settings.storage_backend,
        "redis_queue": settings.redis_queue_name,
    }


@app.post("/auth/register", response_model=TokenPairResponse)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenPairResponse:
    existing = db.scalar(select(User).where(User.username == payload.username))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already exists")

    user = User(username=payload.username, hashed_password=hash_password(payload.password), role=UserRole.USER.value)
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenPairResponse(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user, db),
    )


@app.post("/auth/login", response_model=TokenPairResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenPairResponse:
    user = db.scalar(select(User).where(User.username == payload.username))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    return TokenPairResponse(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user, db),
    )


@app.post("/auth/refresh", response_model=TokenPairResponse)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)) -> TokenPairResponse:
    access_token, refresh_token = rotate_refresh_token(payload.refresh_token, db)
    return TokenPairResponse(access_token=access_token, refresh_token=refresh_token)


@app.post("/auth/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)) -> dict:
    token_payload = decode_token(payload.refresh_token, expected_type="refresh")
    revoke_refresh_token(token_payload["jti"], db)
    return {"ok": True}


@app.get("/auth/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(user, from_attributes=True)


@app.get("/admin/summary", response_model=AdminSummaryResponse)
def admin_summary(
    _: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminSummaryResponse:
    return AdminSummaryResponse(
        total_users=db.scalar(select(func.count(User.id))) or 0,
        total_files=db.scalar(select(func.count(StoredFile.id))) or 0,
        total_jobs=db.scalar(select(func.count(Job.id))) or 0,
    )


@app.post("/files", response_model=FileResponse)
async def upload_file(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    item = await save_upload(user.id, file, db)
    return FileResponse.model_validate(item, from_attributes=True)


@app.get("/files", response_model=list[FileResponse])
def list_files(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[FileResponse]:
    rows = db.scalars(
        select(StoredFile).where(StoredFile.owner_id == user.id).order_by(StoredFile.created_at.desc())
    ).all()
    return [FileResponse.model_validate(row, from_attributes=True) for row in rows]


@app.post("/jobs", response_model=JobResponse)
def create_background_job(
    payload: JobCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JobResponse:
    job = create_job(
        user.id,
        payload.title,
        payload.dataset,
        payload.accent,
        payload.scene_mode,
        db,
    )
    return JobResponse.model_validate(job, from_attributes=True)


@app.post("/jobs/from-file", response_model=JobResponse)
async def create_job_from_file(
    title: str = Form(...),
    accent: str = Form("#c46c2f"),
    scene_mode: str = Form("bars"),
    value_column: str = Form(""),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JobResponse:
    content = await file.read()
    dataset = extract_numeric_dataset_from_csv(content, value_column)
    job = create_job(
        user.id,
        title,
        ",".join(str(value) for value in dataset),
        accent,
        scene_mode,
        db,
    )
    return JobResponse.model_validate(job, from_attributes=True)


@app.get("/jobs", response_model=list[JobResponse])
def list_jobs(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[JobResponse]:
    rows = db.scalars(select(Job).where(Job.owner_id == user.id).order_by(Job.created_at.desc())).all()
    return [JobResponse.model_validate(row, from_attributes=True) for row in rows]


@app.websocket("/ws/jobs")
async def jobs_socket(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return

    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload["sub"])
    except Exception:
        await websocket.close(code=4401)
        return

    await manager.connect(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(user_id, websocket)
