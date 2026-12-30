from datetime import datetime, timedelta, timezone
from pathlib import Path
import secrets

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.models import (
    Order,
    OrderStatus,
    PaymentStatus,
    Product,
    ProductVariant,
    PromoCode,
    Review,
    SiteSetting,
    Slide,
    User,
    UserRole,
)
from app.schemas import (
    NewYearSettings,
    PromoCreate,
    PromoOut,
    PromoUpdate,
    RoleUpdateRequest,
    SlideCreate,
    SlideOut,
    SlideUpdate,
    UserOut,
)
from app.services.auth_service import require_admin, require_staff
from app.services.order_service import get_new_year_settings, serialize_order

router = APIRouter(prefix="/admin", tags=["admin"])

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": (".jpg", [b"\xff\xd8\xff"]),
    "image/png": (".png", [b"\x89PNG\r\n\x1a\n"]),
    "image/webp": (".webp", [b"RIFF"]),
}


@router.get("/dashboard")
async def dashboard(
    days: int = Query(default=30, ge=7, le=90),
    staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)

    orders_res = await db.execute(
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.status_history),
            selectinload(Order.user),
            selectinload(Order.payments),
        )
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    all_orders = list(orders_res.scalars().all())
    active_orders = [o for o in all_orders if o.status != OrderStatus.CANCELLED.value]
    total_revenue = sum(o.total for o in active_orders)
    paid_revenue = sum(o.total for o in active_orders if o.payment_status == PaymentStatus.PAID.value)
    new_count = sum(1 for o in all_orders if o.status == OrderStatus.NEW.value)
    completed_count = sum(1 for o in all_orders if o.status == OrderStatus.COMPLETED.value)

    users_count = (await db.execute(select(func.count(User.id)))).scalar_one()
    products_count = (
        await db.execute(select(func.count(Product.id)).where(Product.is_deleted.is_(False)))
    ).scalar_one()

    # Build daily chart series
    series_map: dict[str, dict] = {}
    for offset in range(days - 1, -1, -1):
        d = (now - timedelta(days=offset)).strftime("%Y-%m-%d")
        series_map[d] = {"date": d, "label": d[5:], "revenue": 0, "orders": 0}

    for o in all_orders:
        created = o.created_at if o.created_at.tzinfo else o.created_at.replace(tzinfo=timezone.utc)
        if created >= since and o.status != OrderStatus.CANCELLED.value:
            d = created.strftime("%Y-%m-%d")
            if d in series_map:
                series_map[d]["revenue"] += o.total
                series_map[d]["orders"] += 1

    # Low stock variants (stock <= 5)
    low_res = await db.execute(
        select(ProductVariant)
        .options(selectinload(ProductVariant.product))
        .where(ProductVariant.stock <= 5, ProductVariant.is_active.is_(True))
        .order_by(ProductVariant.stock)
        .limit(12)
    )
    low_stock = []
    for v in low_res.scalars().all():
        if v.product and not v.product.is_deleted:
            low_stock.append(
                {
                    "variant_id": v.id,
                    "product_id": v.product_id,
                    "product_name": v.product.name,
                    "sku": v.sku,
                    "label": v.label,
                    "stock": v.stock,
                    "price": v.price,
                }
            )

    # Category split revenue
    tech_rev = 0
    manga_rev = 0
    for o in active_orders:
        for item in o.items:
            if item.product_type_snapshot == "manga":
                manga_rev += item.line_total
            else:
                tech_rev += item.line_total

    recent_orders = [serialize_order(o, viewer_user_id=staff.id).model_dump(mode="json") for o in all_orders[:12]]
    self_orders_count = sum(1 for o in all_orders if o.user_id == staff.id)
    verified_paid_count = sum(1 for o in all_orders if o.payment_status == PaymentStatus.PAID.value)
    return {
        "kpi": {
            "total_revenue": total_revenue,
            "paid_revenue": paid_revenue,
            "total_orders": len(all_orders),
            "new_orders": new_count,
            "completed_orders": completed_count,
            "self_orders": self_orders_count,
            "verified_paid_orders": verified_paid_count,
            "users_count": users_count,
            "products_count": products_count,
            "tech_revenue": tech_rev,
            "manga_revenue": manga_rev,
        },
        "chart": list(series_map.values()),
        "recent_orders": recent_orders,
        "low_stock": low_stock,
    }


# ---------- Users (admin only) ----------
@router.get("/users", response_model=list[UserOut])
async def list_users(
    search: str | None = None,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).order_by(User.id)
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(
            User.email.ilike(like) | User.full_name.ilike(like) | User.phone.ilike(like)
        )
    res = await db.execute(stmt)
    return [UserOut.model_validate(u) for u in res.scalars().all()]


@router.patch("/users/{user_id}/role", response_model=UserOut)
async def update_user_role(
    user_id: int,
    payload: RoleUpdateRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id:
        raise AppError("SELF_DEMOTION_FORBIDDEN", "Admin cannot change their own role", 409)
    target = await db.get(User, user_id)
    if not target:
        raise AppError("USER_NOT_FOUND", "User not found", 404)

    if target.role == UserRole.ADMIN.value and payload.role != UserRole.ADMIN.value:
        admin_count = (
            await db.execute(select(func.count(User.id)).where(User.role == UserRole.ADMIN.value))
        ).scalar_one()
        if admin_count <= 1:
            raise AppError("LAST_ADMIN", "Cannot demote the last admin", 409)

    target.role = payload.role
    await db.commit()
    await db.refresh(target)
    return UserOut.model_validate(target)


@router.patch("/users/{user_id}/toggle-active", response_model=UserOut)
async def toggle_user_active(
    user_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id:
        raise AppError("SELF_BLOCK_FORBIDDEN", "Admin cannot block themselves", 409)
    target = await db.get(User, user_id)
    if not target:
        raise AppError("USER_NOT_FOUND", "User not found", 404)
    target.is_active = not target.is_active
    await db.commit()
    await db.refresh(target)
    return UserOut.model_validate(target)


# ---------- Slides CRUD (admin only) ----------
@router.get("/slides", response_model=list[SlideOut])
async def list_all_slides(_admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Slide).order_by(Slide.sort_order, Slide.id))
    return list(res.scalars().all())


@router.post("/slides", response_model=SlideOut, status_code=201)
async def create_slide(
    payload: SlideCreate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    slide = Slide(
        title=payload.title.model_dump(),
        subtitle=payload.subtitle.model_dump(),
        cta_label=payload.cta_label.model_dump(),
        cta_link=payload.cta_link,
        image_url=payload.image_url,
        mobile_image_url=payload.mobile_image_url,
        theme_tag=payload.theme_tag,
        sort_order=payload.sort_order,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        is_active=payload.is_active,
    )
    db.add(slide)
    await db.commit()
    await db.refresh(slide)
    return slide


@router.patch("/slides/{slide_id}", response_model=SlideOut)
async def update_slide(
    slide_id: int,
    payload: SlideUpdate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    slide = await db.get(Slide, slide_id)
    if not slide:
        raise AppError("SLIDE_NOT_FOUND", "Slide not found", 404)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(slide, k, v)
    await db.commit()
    await db.refresh(slide)
    return slide


@router.delete("/slides/{slide_id}", status_code=204)
async def delete_slide(
    slide_id: int,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    slide = await db.get(Slide, slide_id)
    if not slide:
        raise AppError("SLIDE_NOT_FOUND", "Slide not found", 404)
    await db.delete(slide)
    await db.commit()
    return Response(status_code=204)


# ---------- Promo Codes CRUD (admin only) ----------
@router.get("/promo-codes", response_model=list[PromoOut])
async def list_promos(_admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(PromoCode).order_by(PromoCode.id))
    return list(res.scalars().all())


@router.post("/promo-codes", response_model=PromoOut, status_code=201)
async def create_promo(
    payload: PromoCreate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    code = payload.code.strip().upper()
    dup = await db.execute(select(PromoCode).where(PromoCode.code == code))
    if dup.scalar_one_or_none():
        raise AppError("PROMO_EXISTS", "Promo code already exists", 409)
    promo = PromoCode(
        code=code,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        min_order_amount=payload.min_order_amount,
        applies_to=payload.applies_to,
        usage_limit=payload.usage_limit,
        per_user_limit=payload.per_user_limit,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        is_active=payload.is_active,
        description=payload.description.model_dump(),
    )
    db.add(promo)
    await db.commit()
    await db.refresh(promo)
    return promo


@router.patch("/promo-codes/{promo_id}", response_model=PromoOut)
async def update_promo(
    promo_id: int,
    payload: PromoUpdate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    promo = await db.get(PromoCode, promo_id)
    if not promo:
        raise AppError("PROMO_NOT_FOUND", "Promo code not found", 404)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(promo, k, v)
    await db.commit()
    await db.refresh(promo)
    return promo


@router.delete("/promo-codes/{promo_id}", status_code=204)
async def delete_promo(
    promo_id: int,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    promo = await db.get(PromoCode, promo_id)
    if not promo:
        raise AppError("PROMO_NOT_FOUND", "Promo code not found", 404)
    await db.delete(promo)
    await db.commit()
    return Response(status_code=204)


# ---------- New Year Settings (admin only) ----------
@router.patch("/settings/new-year", response_model=NewYearSettings)
async def update_new_year_settings(
    payload: NewYearSettings,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(SiteSetting).where(SiteSetting.key == "new_year"))
    row = res.scalar_one_or_none()
    data = payload.model_dump()
    if not row:
        row = SiteSetting(key="new_year", value=data)
        db.add(row)
    else:
        row.value = data
    await db.commit()
    return NewYearSettings(**(await get_new_year_settings(db)))


# ---------- Review Moderation (staff) ----------
@router.get("/reviews")
async def list_all_reviews(_staff: User = Depends(require_staff), db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Review)
        .options(selectinload(Review.user), selectinload(Review.product))
        .order_by(Review.created_at.desc())
        .limit(100)
    )
    return [
        {
            "id": r.id,
            "product_id": r.product_id,
            "product_name": r.product.name if r.product else {},
            "user_name": r.user.full_name if r.user else "",
            "rating": r.rating,
            "comment": r.comment,
            "is_visible": r.is_visible,
            "created_at": r.created_at,
        }
        for r in res.scalars().all()
    ]


@router.patch("/reviews/{review_id}/toggle")
async def toggle_review(
    review_id: int,
    _staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    review = await db.get(Review, review_id)
    if not review:
        raise AppError("REVIEW_NOT_FOUND", "Review not found", 404)
    review.is_visible = not review.is_visible
    await db.flush()
    stats = await db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.product_id == review.product_id, Review.is_visible.is_(True)
        )
    )
    avg_val, cnt_val = stats.one()
    prod = await db.get(Product, review.product_id)
    if prod:
        prod.rating_avg = float(avg_val or 0.0)
        prod.reviews_count = int(cnt_val or 0)
    await db.commit()
    return {"id": review.id, "is_visible": review.is_visible}


# ---------- Safe File Upload (staff) ----------
@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    _staff: User = Depends(require_staff),
):
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise AppError("INVALID_FILE_TYPE", "Only JPEG, PNG, and WebP images are allowed", 400)
    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise AppError("FILE_TOO_LARGE", f"Max file size is {settings.MAX_UPLOAD_MB} MB", 400)

    ext, signatures = ALLOWED_IMAGE_TYPES[file.content_type]
    if not any(content.startswith(sig) for sig in signatures):
        raise AppError("INVALID_IMAGE_CONTENT", "File content does not match image format", 400)
    if file.content_type == "image/webp" and content[8:12] != b"WEBP":
        raise AppError("INVALID_IMAGE_CONTENT", "Invalid WebP header", 400)

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{secrets.token_hex(16)}{ext}"
    (upload_dir / filename).write_bytes(content)
    return {"url": f"/uploads/{filename}", "filename": filename}
