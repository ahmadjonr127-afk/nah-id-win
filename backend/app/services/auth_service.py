from datetime import datetime, timedelta, timezone
from math import ceil
import secrets

from fastapi import Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    decode_token,
    generate_opaque_token,
    hash_token,
)
from app.db.session import get_db
from app.models import RefreshToken, User, UserRole

bearer_scheme = HTTPBearer(auto_error=False)


def set_refresh_cookie(response: Response, raw_token: str) -> None:
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/",
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.COOKIE_NAME, path="/")


async def issue_session_tokens(
    db: AsyncSession,
    user: User,
    response: Response,
    family_id: str | None = None,
) -> str:
    raw_refresh = generate_opaque_token(48)
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    rt = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        family_id=family_id or secrets.token_hex(16),
        expires_at=expires_at,
    )
    db.add(rt)
    await db.flush()
    set_refresh_cookie(response, raw_refresh)
    return create_access_token(user.id, user.role)


async def rotate_refresh_token(
    db: AsyncSession,
    raw_token: str,
    response: Response,
) -> tuple[User, str]:
    token_hash = hash_token(raw_token)
    res = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    stored = res.scalar_one_or_none()
    if not stored:
        clear_refresh_cookie(response)
        raise AppError("INVALID_REFRESH_TOKEN", "Invalid refresh token", 401)

    now = datetime.now(timezone.utc)
    if stored.revoked_at is not None:
        # Refresh token reuse detected! Revoke entire token family for security.
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == stored.family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        await db.commit()
        clear_refresh_cookie(response)
        raise AppError(
            "REFRESH_TOKEN_REUSED",
            "Refresh token reuse detected. Session revoked for security.",
            401,
        )

    expires_at = stored.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        stored.revoked_at = now
        await db.commit()
        clear_refresh_cookie(response)
        raise AppError("REFRESH_TOKEN_EXPIRED", "Refresh token expired", 401)

    user_res = await db.execute(select(User).where(User.id == stored.user_id))
    user = user_res.scalar_one_or_none()
    if not user or not user.is_active:
        stored.revoked_at = now
        await db.commit()
        clear_refresh_cookie(response)
        raise AppError("USER_DISABLED", "Account is disabled", 401)

    # Rotate: revoke current token and issue a fresh token in same family
    stored.revoked_at = now
    new_access = await issue_session_tokens(db, user, response, family_id=stored.family_id)
    await db.commit()
    return user, new_access


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise AppError("UNAUTHORIZED", "Authentication required", 401)
    try:
        payload = decode_token(credentials.credentials, expected_type="access")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AppError("INVALID_TOKEN", "Invalid or expired access token", 401)

    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise AppError("UNAUTHORIZED", "User not found", 401)
    if not user.is_active:
        raise AppError("USER_DISABLED", "Your account has been disabled", 403)
    return user


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    if not credentials or credentials.scheme.lower() != "bearer":
        return None
    try:
        payload = decode_token(credentials.credentials, expected_type="access")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    res = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    return res.scalar_one_or_none()


def require_roles(*roles: str):
    async def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise AppError("FORBIDDEN", "Insufficient permissions", 403)
        return user

    return dependency


require_admin = require_roles(UserRole.ADMIN.value)
require_staff = require_roles(UserRole.ADMIN.value, UserRole.MANAGER.value)


def normalize_uzbek_text(text: str) -> str:
    return (
        text.lower()
        .replace("o‘", "o'")
        .replace("o’", "o'")
        .replace("o`", "o'")
        .replace("g‘", "g'")
        .replace("g’", "g'")
        .replace("g`", "g'")
        .replace("‘", "'")
        .replace("’", "'")
        .strip()
    )


def total_pages(total: int, size: int) -> int:
    return max(1, ceil(total / size)) if size > 0 else 1
