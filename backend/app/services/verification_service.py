from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.models import VerificationCode


def _hash_otp(purpose: str, user_id: int, code: str) -> str:
    msg = f"{purpose}:{user_id}:{code.strip()}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def mask_email(email: str) -> str:
    parts = email.split("@", 1)
    if len(parts) != 2:
        return "***"
    local, domain = parts
    if len(local) <= 2:
        return f"{local[0]}*@{domain}"
    return f"{local[0]}{'*' * min(5, len(local) - 2)}{local[-1]}@{domain}"


def mask_phone(phone: str) -> str:
    clean = phone.strip()
    if len(clean) < 7:
        return "***"
    return f"{clean[:6]} *** ** {clean[-2:]}"


def exposes_demo_otp() -> bool:
    """Never show OTP codes on screen in real runtime; only expose in automated pytest suite or explicit opt-in."""
    return settings.ENV.lower() == "test" or bool(settings.EMAIL_SHOW_DEMO_OTP)


async def issue_verification_code(
    db: AsyncSession,
    user_id: int,
    purpose: str,
    target: str,
    ttl_seconds: int = 600,
    max_attempts: int = 5,
) -> tuple[VerificationCode, str]:
    now = datetime.now(timezone.utc)
    # Invalidate previous unconsumed codes for same user+purpose
    prev_res = await db.execute(
        select(VerificationCode).where(
            VerificationCode.user_id == user_id,
            VerificationCode.purpose == purpose,
            VerificationCode.consumed_at.is_(None),
        )
    )
    for old in prev_res.scalars().all():
        old.consumed_at = now

    raw_code = f"{secrets.randbelow(900000) + 100000}"
    record = VerificationCode(
        user_id=user_id,
        purpose=purpose,
        target=target,
        code_hash=_hash_otp(purpose, user_id, raw_code),
        attempts=0,
        max_attempts=max_attempts,
        expires_at=now + timedelta(seconds=ttl_seconds),
    )
    db.add(record)
    await db.flush()
    return record, raw_code


async def verify_code_record(
    db: AsyncSession,
    record: VerificationCode | None,
    user_id: int,
    purpose: str,
    submitted_code: str,
) -> None:
    if not record or record.user_id != user_id or record.purpose != purpose:
        raise AppError("OTP_NOT_FOUND", "Verification code not found or already used", 400)

    if record.consumed_at is not None:
        raise AppError("OTP_USED", "Verification code has already been used", 400)

    now = datetime.now(timezone.utc)
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires <= now:
        record.consumed_at = now
        await db.commit()
        raise AppError("OTP_EXPIRED", "Verification code has expired. Request a new code.", 400)

    if record.attempts >= record.max_attempts:
        record.consumed_at = now
        await db.commit()
        raise AppError(
            "OTP_ATTEMPTS_EXCEEDED",
            "Too many incorrect attempts. Request a new code.",
            429,
        )

    cleaned = submitted_code.strip()
    expected_hash = record.code_hash
    actual_hash = _hash_otp(purpose, user_id, cleaned)

    if not hmac.compare_digest(expected_hash, actual_hash):
        record.attempts += 1
        remaining = max(0, record.max_attempts - record.attempts)
        if remaining == 0:
            record.consumed_at = now
        await db.commit()
        if remaining == 0:
            raise AppError(
                "OTP_ATTEMPTS_EXCEEDED",
                "Too many incorrect attempts. Code locked.",
                429,
                {"attempts_left": 0},
            )
        raise AppError(
            "INVALID_OTP",
            f"Incorrect verification code. Attempts left: {remaining}",
            400,
            {"attempts_left": remaining},
        )

    record.consumed_at = now
    await db.flush()


async def verify_latest_code(
    db: AsyncSession,
    user_id: int,
    purpose: str,
    submitted_code: str,
) -> VerificationCode:
    res = await db.execute(
        select(VerificationCode)
        .where(
            VerificationCode.user_id == user_id,
            VerificationCode.purpose == purpose,
            VerificationCode.consumed_at.is_(None),
        )
        .order_by(VerificationCode.created_at.desc(), VerificationCode.id.desc())
        .limit(1)
    )
    record = res.scalar_one_or_none()
    await verify_code_record(db, record, user_id, purpose, submitted_code)
    assert record is not None
    return record
