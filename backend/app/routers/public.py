from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.rate_limit import client_ip, rate_limiter
from app.db.session import get_db
from app.models import CartItem, Product, ProductVariant, PromoCode, Slide, User
from app.routers.products import serialize_product
from app.schemas import (
    ProductOut,
    PromoValidateRequest,
    PromoValidateResponse,
    PublicSettingsOut,
    SlideOut,
)
from app.services.auth_service import get_optional_user
from app.services.order_service import evaluate_promo, get_new_year_settings

router = APIRouter(tags=["public"])


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "db_dialect": "postgresql" if settings.is_postgres else "sqlite",
        "ts": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/slides", response_model=list[SlideOut])
async def list_public_slides(db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    res = await db.execute(
        select(Slide).where(Slide.is_active.is_(True)).order_by(Slide.sort_order, Slide.id)
    )
    active = []
    for s in res.scalars().all():
        if s.starts_at:
            st = s.starts_at if s.starts_at.tzinfo else s.starts_at.replace(tzinfo=timezone.utc)
            if now < st:
                continue
        if s.ends_at:
            en = s.ends_at if s.ends_at.tzinfo else s.ends_at.replace(tzinfo=timezone.utc)
            if now > en:
                continue
        active.append(s)
    return active


@router.get("/settings/public", response_model=PublicSettingsOut)
async def public_settings(db: AsyncSession = Depends(get_db)):
    cfg = await get_new_year_settings(db)
    return PublicSettingsOut(
        **cfg,
        brand_name="bro.uz",
        timezone="Asia/Tashkent",
        telegram_bot_username=settings.TELEGRAM_BOT_USERNAME,
    )


@router.get("/compare", response_model=list[ProductOut])
async def compare_products(
    ids: str = Query(min_length=1, description="Comma-separated product IDs (max 4)"),
    db: AsyncSession = Depends(get_db),
):
    parsed_ids: list[int] = []
    for raw in ids.split(","):
        raw = raw.strip()
        if raw.isdigit():
            val = int(raw)
            if val not in parsed_ids:
                parsed_ids.append(val)
    if not parsed_ids:
        return []
    if len(parsed_ids) > 4:
        raise AppError("COMPARE_LIMIT", "You can compare at most 4 products", 400)

    res = await db.execute(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.id.in_(parsed_ids), Product.is_deleted.is_(False))
    )
    products = list(res.scalars().all())
    if len(products) > 1:
        cat_ids = {p.category_id for p in products}
        if len(cat_ids) > 1:
            raise AppError(
                "COMPARE_CATEGORY_MISMATCH",
                "Only products from the same category can be compared",
                400,
            )
    # Preserve requested order
    by_id = {p.id: p for p in products}
    return [serialize_product(by_id[i]) for i in parsed_ids if i in by_id]


@router.post("/promo/validate", response_model=PromoValidateResponse)
async def validate_promo(
    payload: PromoValidateRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"promo:{client_ip(request)}", max_requests=25, window_seconds=60)
    line_items: list[tuple[Product, ProductVariant, int]] = []

    if payload.items:
        for item in payload.items:
            v = await db.get(ProductVariant, item.variant_id)
            p = await db.get(Product, item.product_id)
            if v and p and not p.is_deleted:
                line_items.append((p, v, item.quantity))
    elif user:
        cart_res = await db.execute(
            select(CartItem)
            .options(selectinload(CartItem.product), selectinload(CartItem.variant))
            .where(CartItem.user_id == user.id)
        )
        for c in cart_res.scalars().all():
            if c.product and c.variant:
                line_items.append((c.product, c.variant, c.quantity))

    if not line_items:
        raise AppError("CART_EMPTY", "Add items to cart before applying a promo code", 400)

    promo, discount, eligible = await evaluate_promo(
        db, payload.code, user.id if user else None, line_items, lock_for_update=False
    )
    return PromoValidateResponse(
        code=promo.code,
        valid=True,
        discount_amount=discount,
        eligible_subtotal=eligible,
        discount_type=promo.discount_type,
        discount_value=promo.discount_value,
        applies_to=promo.applies_to,
        description=promo.description or {},
    )


BOSS_REWARD_CODE = "EYESLAYER"
BOSS_REWARD_PERCENT = 15
BOSS_REWARD_DAYS = 7


@router.post("/promo/claim-boss-reward")
async def claim_boss_reward(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Automatically activates the weekly secret promo code after defeating the pixel eye boss."""
    rate_limiter.check(f"boss_reward:{client_ip(request)}", max_requests=10, window_seconds=60)
    now = datetime.now(timezone.utc)
    res = await db.execute(select(PromoCode).where(PromoCode.code == BOSS_REWARD_CODE))
    promo = res.scalar_one_or_none()

    desc = {
        "ru": "Награда за победу над боссом-глазом (−15% на 7 дней)",
        "uz": "Ko‘z-bossni yengganingiz uchun mukofot (7 kunga −15%)",
        "en": "Eye Boss victory reward (−15% for 7 days)",
    }

    if not promo:
        ends = now + timedelta(days=BOSS_REWARD_DAYS)
        promo = PromoCode(
            code=BOSS_REWARD_CODE,
            discount_type="percent",
            discount_value=BOSS_REWARD_PERCENT,
            min_order_amount=0,
            applies_to="all",
            usage_limit=None,
            per_user_limit=1,
            starts_at=now,
            ends_at=ends,
            is_active=True,
            description=desc,
        )
        db.add(promo)
        await db.commit()
        await db.refresh(promo)
    else:
        existing_end = (
            promo.ends_at if promo.ends_at and promo.ends_at.tzinfo else promo.ends_at.replace(tzinfo=timezone.utc)
        ) if promo.ends_at else None
        if not promo.is_active or not existing_end or existing_end <= now:
            promo.is_active = True
            promo.discount_type = "percent"
            promo.discount_value = BOSS_REWARD_PERCENT
            promo.applies_to = "all"
            promo.min_order_amount = 0
            promo.per_user_limit = 1
            promo.starts_at = now
            promo.ends_at = now + timedelta(days=BOSS_REWARD_DAYS)
            promo.description = desc
            await db.commit()
            await db.refresh(promo)

    starts_iso = (
        promo.starts_at.replace(tzinfo=timezone.utc).isoformat()
        if promo.starts_at and not promo.starts_at.tzinfo
        else (promo.starts_at.isoformat() if promo.starts_at else now.isoformat())
    )
    ends_iso = (
        promo.ends_at.replace(tzinfo=timezone.utc).isoformat()
        if promo.ends_at and not promo.ends_at.tzinfo
        else (promo.ends_at.isoformat() if promo.ends_at else (now + timedelta(days=BOSS_REWARD_DAYS)).isoformat())
    )

    return {
        "code": promo.code,
        "discount_type": promo.discount_type,
        "discount_value": promo.discount_value,
        "applies_to": promo.applies_to,
        "starts_at": starts_iso,
        "ends_at": ends_iso,
        "days_valid": BOSS_REWARD_DAYS,
        "description": promo.description or desc,
    }
