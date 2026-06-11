from datetime import datetime

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(RegisterRequest):
    pass


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenPairResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: int
    username: str
    role: str
    is_active: bool
    created_at: datetime


class FileResponse(BaseModel):
    id: int
    original_name: str
    object_key: str
    storage_backend: str
    bucket_name: str
    content_type: str
    size: int
    created_at: datetime


class JobCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    dataset: str = Field(default="12,28,18,34,22,30", max_length=2000)
    accent: str = Field(default="#c46c2f", max_length=20)
    scene_mode: str = Field(default="bars", max_length=40)
    value_column: str = Field(default="", max_length=120)


class JobResponse(BaseModel):
    id: int
    title: str
    status: str
    progress: int
    detail: str
    queue_name: str
    result_payload: str
    created_at: datetime
    updated_at: datetime


class JobEvent(BaseModel):
    job_id: int
    status: str
    progress: int
    detail: str
    updated_at: datetime


class AdminSummaryResponse(BaseModel):
    total_users: int
    total_files: int
    total_jobs: int
