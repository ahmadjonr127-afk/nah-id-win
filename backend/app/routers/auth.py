from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.rate_limit import client_ip, rate_limiter
from app.core.security import (
    create_ws_ticket,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.session import get_db
from app.models import RefreshToken, User, UserRole
from app.schemas import (
    AuthResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateMeRequest,
    UserOut,
    VerifyContactRequest,
)
from app.services.auth_service import (
    clear_refresh_cookie,
    get_current_user,
    issue_session_tokens,
    rotate_refresh_token,
)
from app.services.email_service import send_otp_email
from app.services.verification_service import (
    exposes_demo_otp,
    issue_verification_code,
    mask_email,
    mask_phone,
    verify_latest_code,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=AuthResponse, status_code=201)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"register:{client_ip(request)}", max_requests=10, window_seconds=60)
    email = payload.email.strip().lower()
    phone = payload.phone.strip()

    existing = await db.execute(
        select(User).where(or_(User.email == email, User.phone == phone))
    )
    if existing.scalar_one_or_none():
        raise AppError("USER_EXISTS", "A user with this email or phone already exists", 409)

    if not payload.accept_terms:
        raise AppError("TERMS_REQUIRED", "Please accept the terms of service to register", 400)

    user = User(
        email=email,
        phone=phone,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.USER.value,
        is_active=True,
        language=payload.language,
        city=payload.city.strip() if payload.city else None,
        default_address=payload.default_address.strip() if payload.default_address else None,
        birth_date=payload.birth_date.strip() if payload.birth_date else None,
        avatar_color=(payload.avatar_color or "#0066FF").strip()[:24],
        marketing_opt_in=bool(payload.marketing_opt_in),
        terms_accepted_at=datetime.now(timezone.utc),
        is_verified=False,
    )
    db.add(user)
    await db.flush()

    access_token = await issue_session_tokens(db, user, response)
    await db.commit()
    await db.refresh(user)

    return AuthResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"login:{client_ip(request)}", max_requests=15, window_seconds=60)
    identifier = payload.login.strip().lower()
    res = await db.execute(
        select(User).where(or_(User.email == identifier, User.phone == payload.login.strip()))
    )
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError("INVALID_CREDENTIALS", "Invalid login or password", 401)
    if not user.is_active:
        raise AppError("USER_DISABLED", "Account is disabled", 403)

    access_token = await issue_session_tokens(db, user, response)
    await db.commit()
    await db.refresh(user)

    return AuthResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/refresh", response_model=AuthResponse)
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    raw_cookie = request.cookies.get(settings.COOKIE_NAME)
    if not raw_cookie:
        raise AppError("REFRESH_MISSING", "Refresh cookie missing", 401)
    user, access_token = await rotate_refresh_token(db, raw_cookie, response)
    return AuthResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/logout", status_code=204)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    raw_cookie = request.cookies.get(settings.COOKIE_NAME)
    if raw_cookie:
        th = hash_token(raw_cookie)
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == th, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(timezone.utc))
        )
        await db.commit()
    clear_refresh_cookie(response)
    return Response(status_code=204)


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UpdateMeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.language is not None:
        user.language = payload.language
    if payload.phone is not None and payload.phone.strip() != user.phone:
        dup = await db.execute(select(User).where(User.phone == payload.phone.strip(), User.id != user.id))
        if dup.scalar_one_or_none():
            raise AppError("PHONE_EXISTS", "This phone number is already used by another account", 409)
        user.phone = payload.phone.strip()
        user.is_verified = False
        user.verified_at = None
    if payload.city is not None:
        user.city = payload.city.strip() or None
    if payload.default_address is not None:
        user.default_address = payload.default_address.strip() or None
    if payload.birth_date is not None:
        user.birth_date = payload.birth_date.strip() or None
    if payload.avatar_color is not None:
        user.avatar_color = payload.avatar_color.strip()[:24]
    if payload.marketing_opt_in is not None:
        user.marketing_opt_in = payload.marketing_opt_in
    await db.commit()
    await db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/send-verification")
async def send_verification_code(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"send_verif:{user.id}:{client_ip(request)}", max_requests=8, window_seconds=60)
    if user.is_verified:
        return {"already_verified": True, "masked_target": mask_email(user.email)}
    masked = mask_email(user.email)
    _rec, raw_code = await issue_verification_code(
        db=db,
        user_id=user.id,
        purpose="verify_contact",
        target=masked,
        ttl_seconds=600,
    )
    if not exposes_demo_otp():
        await send_otp_email(user.email, "verify_contact", raw_code)
    await db.commit()
    resp: dict = {
        "sent": True,
        "delivery": "email",
        "masked_target": masked,
        "expires_in_seconds": 600,
    }
    if exposes_demo_otp():
        resp["demo_code"] = raw_code
    return resp


@router.post("/verify-contact", response_model=UserOut)
async def verify_contact(
    payload: VerifyContactRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user.is_verified:
        return UserOut.model_validate(user)
    await verify_latest_code(db, user.id, "verify_contact", payload.code)
    user.is_verified = True
    user.verified_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/forgot-password")
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"forgot:{client_ip(request)}", max_requests=10, window_seconds=60)
    identifier = payload.login.strip().lower()
    res = await db.execute(
        select(User).where(or_(User.email == identifier, User.phone == payload.login.strip()))
    )
    user = res.scalar_one_or_none()
    if not user:
        return {"sent": True, "expires_in_seconds": 600}
    masked = mask_email(user.email)
    _rec, raw_code = await issue_verification_code(
        db=db,
        user_id=user.id,
        purpose="reset_password",
        target=masked,
        ttl_seconds=600,
    )
    if not exposes_demo_otp():
        await send_otp_email(user.email, "reset_password", raw_code)
    await db.commit()
    resp: dict = {"sent": True, "delivery": "email", "masked_target": masked, "expires_in_seconds": 600}
    if exposes_demo_otp():
        resp["demo_code"] = raw_code
    return resp


@router.post("/reset-password")
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"reset:{client_ip(request)}", max_requests=10, window_seconds=60)
    identifier = payload.login.strip().lower()
    res = await db.execute(
        select(User).where(or_(User.email == identifier, User.phone == payload.login.strip()))
    )
    user = res.scalar_one_or_none()
    if not user:
        raise AppError("OTP_NOT_FOUND", "Invalid login or verification code", 400)
    await verify_latest_code(db, user.id, "reset_password", payload.code)
    user.password_hash = hash_password(payload.new_password)
    # Revoke all existing sessions for security
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return {"reset": True}


@router.post("/change-password")
async def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise AppError("INVALID_CURRENT_PASSWORD", "Current password is incorrect", 400)
    user.password_hash = hash_password(payload.new_password)
    await db.commit()
    return {"changed": True}


@router.post("/telegram-link")
async def create_telegram_link(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    token = secrets.token_urlsafe(24)
    user.telegram_link_token = token
    user.telegram_link_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    await db.commit()
    bot_username = settings.TELEGRAM_BOT_USERNAME
    return {
        "token": token,
        "bot_username": bot_username,
        "deep_link": f"https://t.me/{bot_username}?start={token}",
        "expires_in_seconds": 1800,
    }


@router.post("/ws-ticket")
async def issue_ws_ticket(user: User = Depends(get_current_user)):
    ticket = create_ws_ticket(user.id, user.role)
    return {
        "ticket": ticket,
        "expires_in_seconds": settings.WS_TICKET_EXPIRE_SECONDS,
    }
