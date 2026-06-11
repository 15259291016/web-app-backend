from datetime import UTC, datetime, timedelta
from functools import wraps
from uuid import uuid4

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import RefreshToken, User, UserRole


pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
bearer_scheme = HTTPBearer()


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    return pwd_context.verify(password, hashed_password)


def _create_token(user: User, token_type: str, expires_delta: timedelta, token_id: str | None = None) -> str:
    expire = datetime.now(UTC) + expires_delta
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "type": token_type,
        "jti": token_id or uuid4().hex,
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def create_access_token(user: User) -> str:
    return _create_token(
        user=user,
        token_type="access",
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


def create_refresh_token(user: User, db: Session) -> str:
    token_id = uuid4().hex
    expires_at = datetime.utcnow() + timedelta(days=settings.refresh_token_expire_days)
    row = RefreshToken(owner_id=user.id, token_id=token_id, expires_at=expires_at, revoked=False)
    db.add(row)
    db.commit()
    return _create_token(
        user=user,
        token_type="refresh",
        expires_delta=timedelta(days=settings.refresh_token_expire_days),
        token_id=token_id,
    )


def decode_token(token: str, expected_type: str | None = None) -> dict:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc

    if expected_type and payload.get("type") != expected_type:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
    return payload


def revoke_refresh_token(token_id: str, db: Session) -> None:
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_id == token_id))
    if row is not None:
        row.revoked = True
        db.add(row)
        db.commit()


def rotate_refresh_token(token: str, db: Session) -> tuple[str, str]:
    payload = decode_token(token, expected_type="refresh")
    token_id = payload["jti"]
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_id == token_id))
    if row is None or row.revoked or row.expires_at < datetime.utcnow():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token is invalid")

    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not available")

    row.revoked = True
    db.add(row)
    db.commit()

    return create_access_token(user), create_refresh_token(user, db)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_token(credentials.credentials, expected_type="access")
    user_id = payload.get("sub")
    user = db.get(User, int(user_id)) if user_id else None
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


def require_role(*roles: UserRole):
    allowed = {role.value for role in roles}

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user

    return dependency
