from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.rate_limit import client_ip, rate_limiter
from app.db.session import get_db
from app.models import SavedCard, User
from app.schemas import CardBindConfirmRequest, CardBindStartRequest, CardTopUpRequest, SavedCardOut
from app.services.auth_service import get_current_user
from app.services.payment_service import confirm_card_bind, serialize_card, start_card_bind
from app.services.verification_service import exposes_demo_otp

router = APIRouter(prefix="/cards", tags=["cards"])


@router.get("", response_model=list[SavedCardOut])
async def list_my_cards(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(SavedCard)
        .where(SavedCard.user_id == user.id, SavedCard.is_active.is_(True), SavedCard.is_verified.is_(True))
        .order_by(SavedCard.is_default.desc(), SavedCard.id.desc())
    )
    return [SavedCardOut(**serialize_card(c)) for c in res.scalars().all()]


@router.post("/bind/start", status_code=201)
async def bind_card_start(
    payload: CardBindStartRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"card_bind:{client_ip(request)}", max_requests=15, window_seconds=60)
    return await start_card_bind(
        db=db,
        user=user,
        card_number=payload.card_number,
        exp_month=payload.exp_month,
        exp_year=payload.exp_year,
        cvv=payload.cvv,
        holder_name=payload.holder_name,
        bank_name=payload.bank_name,
        card_theme=payload.card_theme,
    )


@router.post("/{card_id}/bind/confirm", response_model=SavedCardOut)
async def bind_card_confirm(
    card_id: int,
    payload: CardBindConfirmRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    card = await confirm_card_bind(db, user, card_id, payload.code)
    return SavedCardOut(**serialize_card(card))


@router.patch("/{card_id}/default", response_model=SavedCardOut)
async def set_default_card(
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    card = await db.get(SavedCard, card_id)
    if not card or card.user_id != user.id or not card.is_active or not card.is_verified:
        raise AppError("CARD_NOT_FOUND", "Card not found", 404)
    await db.execute(
        update(SavedCard)
        .where(SavedCard.user_id == user.id)
        .values(is_default=False)
    )
    card.is_default = True
    await db.commit()
    await db.refresh(card)
    return SavedCardOut(**serialize_card(card))


@router.post("/{card_id}/topup", response_model=SavedCardOut)
async def topup_sandbox_card(
    card_id: int,
    payload: CardTopUpRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if settings.ENV.lower() not in ("development", "test", "local"):
        raise AppError("SANDBOX_ONLY", "Card top-up is only available in sandbox mode", 403)
    card = await db.get(SavedCard, card_id)
    if not card or card.user_id != user.id or not card.is_active or not card.is_verified:
        raise AppError("CARD_NOT_FOUND", "Card not found", 404)
    card.demo_balance = min(500_000_000, card.demo_balance + payload.amount)
    await db.commit()
    await db.refresh(card)
    return SavedCardOut(**serialize_card(card))


@router.delete("/{card_id}", status_code=204)
async def unbind_card(
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    card = await db.get(SavedCard, card_id)
    if not card or card.user_id != user.id or not card.is_active:
        raise AppError("CARD_NOT_FOUND", "Card not found", 404)
    was_default = card.is_default
    card.is_active = False
    card.is_default = False
    if was_default:
        other_res = await db.execute(
            select(SavedCard)
            .where(
                SavedCard.user_id == user.id,
                SavedCard.id != card.id,
                SavedCard.is_active.is_(True),
                SavedCard.is_verified.is_(True),
            )
            .order_by(SavedCard.id.desc())
            .limit(1)
        )
        other = other_res.scalar_one_or_none()
        if other:
            other.is_default = True
    await db.commit()
    return Response(status_code=204)
