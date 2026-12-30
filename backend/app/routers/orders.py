from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models import CartItem, Order, OrderItem, OrderStatus, Payment, Product, ProductVariant, User
from app.schemas import (
    MarkPaidRequest,
    OrderCreateItem,
    OrderCreateRequest,
    OrderItemImeiRequest,
    OrderOut,
    OrderStatusUpdateRequest,
    PaginatedOrders,
    PaymentConfirmRequest,
    PaymentInitiateRequest,
    PaymentSummaryOut,
)
from app.services.auth_service import get_current_user, require_staff, total_pages
from app.services.order_service import (
    _load_full_order,
    compute_installment,
    create_order,
    evaluate_promo,
    get_new_year_settings,
    serialize_order,
    transition_order_status,
)
from app.services.payment_service import (
    confirm_order_payment,
    initiate_order_payment,
    mark_order_paid_by_staff,
    serialize_payment_summary,
    verify_payment_signature,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/orders", tags=["orders"])


class OrderPreviewRequest(BaseModel):
    delivery_method: str = "delivery"
    gift_wrap: bool = False
    promo_code: str | None = None
    installment_months: int | None = None
    items: list[OrderCreateItem] | None = None


@router.post("/preview")
async def preview_order_totals(
    payload: OrderPreviewRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    line_items: list[tuple[Product, ProductVariant, int]] = []
    if payload.items:
        for req_it in payload.items:
            v = await db.get(ProductVariant, req_it.variant_id)
            p = await db.get(Product, req_it.product_id)
            if v and p and not p.is_deleted and v.product_id == p.id:
                line_items.append((p, v, req_it.quantity))
    else:
        cart_res = await db.execute(
            select(CartItem)
            .options(selectinload(CartItem.product), selectinload(CartItem.variant))
            .where(CartItem.user_id == user.id)
        )
        for c in cart_res.scalars().all():
            if c.product and c.variant and not c.product.is_deleted:
                line_items.append((c.product, c.variant, c.quantity))

    subtotal = sum(v.price * qty for _p, v, qty in line_items)
    site_cfg = await get_new_year_settings(db)
    gift_wrap_fee = int(site_cfg["gift_wrap_price"]) if payload.gift_wrap and subtotal > 0 else 0
    free_threshold = int(site_cfg["free_delivery_threshold"])
    delivery_fee = (
        int(site_cfg["delivery_fee"])
        if payload.delivery_method == "delivery" and subtotal > 0 and subtotal < free_threshold
        else 0
    )

    discount_amount = 0
    promo_applied: str | None = None
    promo_error: str | None = None
    if payload.promo_code and payload.promo_code.strip() and line_items:
        try:
            promo_obj, discount_amount, _elig = await evaluate_promo(
                db, payload.promo_code, user.id, line_items, lock_for_update=False
            )
            promo_applied = promo_obj.code
        except AppError as exc:
            promo_error = exc.message

    total = max(0, subtotal - discount_amount + gift_wrap_fee + delivery_fee)
    inst = compute_installment(total, payload.installment_months) if payload.installment_months in (3, 6, 12) else None
    return {
        "subtotal": subtotal,
        "discount_amount": discount_amount,
        "promo_code": promo_applied,
        "promo_error": promo_error,
        "gift_wrap_fee": gift_wrap_fee,
        "delivery_fee": delivery_fee,
        "free_delivery_threshold": free_threshold,
        "total": total,
        "installment_schedule": inst.model_dump() if inst else None,
    }


@router.post("", response_model=OrderOut, status_code=201)
async def place_order(
    payload: OrderCreateRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await create_order(db, user, payload, idempotency_key=idempotency_key)


@router.get("/my", response_model=list[OrderOut])
async def my_orders(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.status_history),
            selectinload(Order.user),
            selectinload(Order.payments),
        )
        .where(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
    )
    return [serialize_order(o, viewer_user_id=user.id) for o in res.scalars().all()]


@router.get("/my-manga-collection")
async def my_manga_collection(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """P2: Track which Jujutsu Kaisen volumes the user has purchased."""
    res = await db.execute(
        select(OrderItem.product_id)
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            Order.user_id == user.id,
            OrderItem.product_type_snapshot == "manga",
            Order.status != OrderStatus.CANCELLED.value,
        )
        .distinct()
    )
    owned_product_ids = [row[0] for row in res.all()]
    return {"owned_product_ids": owned_product_ids}


@router.get("", response_model=PaginatedOrders)
async def list_all_orders(
    status: str | None = None,
    payment_status: str | None = None,
    scope: str = Query(default="all", pattern="^(all|mine|others)$"),
    user_id: int | None = None,
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Order)
        .join(User, Order.user_id == User.id)
        .options(
            selectinload(Order.items),
            selectinload(Order.status_history),
            selectinload(Order.user),
            selectinload(Order.payments),
        )
    )
    count_stmt = select(func.count(Order.id)).join(User, Order.user_id == User.id)
    if status:
        stmt = stmt.where(Order.status == status)
        count_stmt = count_stmt.where(Order.status == status)
    if payment_status:
        stmt = stmt.where(Order.payment_status == payment_status)
        count_stmt = count_stmt.where(Order.payment_status == payment_status)
    if scope == "mine":
        stmt = stmt.where(Order.user_id == staff.id)
        count_stmt = count_stmt.where(Order.user_id == staff.id)
    elif scope == "others":
        stmt = stmt.where(Order.user_id != staff.id)
        count_stmt = count_stmt.where(Order.user_id != staff.id)
    if user_id is not None:
        stmt = stmt.where(Order.user_id == user_id)
        count_stmt = count_stmt.where(Order.user_id == user_id)
    if search:
        like = f"%{search.strip()}%"
        cond = (
            Order.order_number.ilike(like)
            | Order.contact_name.ilike(like)
            | Order.contact_phone.ilike(like)
            | User.email.ilike(like)
            | User.full_name.ilike(like)
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = (await db.execute(count_stmt)).scalar_one()
    res = await db.execute(
        stmt.order_by(Order.created_at.desc(), Order.id.desc()).offset((page - 1) * size).limit(size)
    )
    orders = [serialize_order(o, viewer_user_id=staff.id) for o in res.scalars().all()]
    return PaginatedOrders(items=orders, total=total, page=page, size=size, pages=total_pages(total, size))


@router.get("/{order_id}", response_model=OrderOut)
async def get_order(
    order_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.status_history),
            selectinload(Order.user),
            selectinload(Order.payments),
        )
        .where(Order.id == order_id)
    )
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)
    # Return 404 for another user's order to avoid revealing existence
    if order.user_id != user.id and user.role not in ("admin", "manager"):
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)
    return serialize_order(order, viewer_user_id=user.id)


@router.patch("/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    return await transition_order_status(
        db=db,
        order_id=order_id,
        new_status=payload.status,
        actor_user_id=staff.id,
        source="site",
        note=payload.note,
    )


@router.patch("/{order_id}/items/{item_id}/imei", response_model=OrderOut)
async def set_item_imei(
    order_id: int,
    item_id: int,
    payload: OrderItemImeiRequest,
    _staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(OrderItem).where(OrderItem.id == item_id, OrderItem.order_id == order_id)
    )
    item = res.scalar_one_or_none()
    if not item:
        raise AppError("ORDER_ITEM_NOT_FOUND", "Order item not found", 404)
    item.imei = payload.imei.strip()
    await db.commit()

    full_order = await _load_full_order(db, order_id)
    return serialize_order(full_order, viewer_user_id=_staff.id)


@router.post("/{order_id}/payments/initiate")
async def initiate_payment(
    order_id: int,
    payload: PaymentInitiateRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)
    if order.user_id != user.id and user.role != "admin":
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)

    return await initiate_order_payment(
        db=db,
        order=order,
        user=user,
        card_id=payload.card_id,
        inline_card=payload.inline_card.model_dump() if payload.inline_card else None,
        idempotency_key=idempotency_key,
    )


@router.post("/{order_id}/payments/{payment_id}/confirm")
async def confirm_payment(
    order_id: int,
    payment_id: int,
    payload: PaymentConfirmRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)
    if order.user_id != user.id and user.role != "admin":
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)

    payment, already_paid = await confirm_order_payment(db, order, payment_id, user, payload.otp_code)
    full_order = await _load_full_order(db, order.id)
    serialized = serialize_order(full_order, viewer_user_id=user.id)

    if not already_paid:
        try:
            await ws_manager.send_to_owner_and_staff(
                order.user_id,
                {
                    "type": "order.status_changed",
                    "data": {
                        "order_id": serialized.id,
                        "order_number": serialized.order_number,
                        "status": serialized.status,
                        "payment_status": serialized.payment_status,
                        "source": "payment_3ds_verified",
                    },
                    "ts": datetime.now(timezone.utc).isoformat(),
                },
            )
        except Exception:
            pass

    return {
        "verified": verify_payment_signature(payment),
        "payment": PaymentSummaryOut(**serialize_payment_summary(payment)),
        "order": serialized,
    }


@router.get("/{order_id}/payments/verify")
async def verify_order_payment_receipt(
    order_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)
    if order.user_id != user.id and user.role not in ("admin", "manager"):
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)

    pay_res = await db.execute(
        select(Payment).where(Payment.order_id == order.id).order_by(Payment.id.desc())
    )
    payments = list(pay_res.scalars().all())
    paid = next((p for p in payments if p.status in ("paid", "refunded")), None)
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "payment_status": order.payment_status,
        "verified": verify_payment_signature(paid) if paid else False,
        "receipt": serialize_payment_summary(paid) if paid else None,
        "attempts": [serialize_payment_summary(p) for p in payments],
    }


@router.patch("/{order_id}/mark-paid", response_model=OrderOut)
async def mark_order_paid(
    order_id: int,
    payload: MarkPaidRequest,
    staff: User = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)

    await mark_order_paid_by_staff(db, order, staff, payload.note)
    full_order = await _load_full_order(db, order.id)
    serialized = serialize_order(full_order, viewer_user_id=staff.id)
    try:
        await ws_manager.send_to_owner_and_staff(
            order.user_id,
            {
                "type": "order.status_changed",
                "data": {
                    "order_id": serialized.id,
                    "order_number": serialized.order_number,
                    "status": serialized.status,
                    "payment_status": serialized.payment_status,
                    "source": "admin_cash",
                },
                "ts": datetime.now(timezone.utc).isoformat(),
            },
        )
    except Exception:
        pass
    return serialized


@router.post("/{order_id}/pay")
async def legacy_blind_pay_blocked(
    order_id: int,
    _user: User = Depends(get_current_user),
):
    raise AppError(
        "PAYMENT_VERIFICATION_REQUIRED",
        "Direct payment confirmation is disabled. Use /payments/initiate and /payments/{payment_id}/confirm with a verified card and 3DS code.",
        400,
    )
