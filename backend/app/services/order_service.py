from datetime import datetime, timezone
import logging
import secrets

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.models import (
    CartItem,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    Payment,
    PaymentMethod,
    PaymentStatus,
    Product,
    ProductVariant,
    PromoCode,
    SiteSetting,
    User,
)
from app.schemas import (
    InstallmentSchedule,
    OrderCreateRequest,
    OrderItemOut,
    OrderOut,
    OrderStatusHistoryOut,
    PaymentSummaryOut,
)
from app.services.payment_service import refund_paid_card_payments, serialize_payment_summary
from app.services.telegram_service import notify_admins_new_order, notify_user_status_changed
from app.services.ws_manager import ws_manager

logger = logging.getLogger("kori.orders")

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    OrderStatus.NEW.value: {OrderStatus.CONFIRMED.value, OrderStatus.CANCELLED.value},
    OrderStatus.CONFIRMED.value: {OrderStatus.IN_PROGRESS.value, OrderStatus.CANCELLED.value},
    OrderStatus.IN_PROGRESS.value: {OrderStatus.COMPLETED.value, OrderStatus.CANCELLED.value},
    OrderStatus.COMPLETED.value: set(),
    OrderStatus.CANCELLED.value: set(),
}

DEFAULT_SETTINGS = {
    "seasonal_decor_enabled": True,
    "snow_default_enabled": True,
    "garland_enabled": True,
    "season_start": "2026-12-01T00:00:00+05:00",
    "target_new_year": "2027-01-01T00:00:00+05:00",
    "season_end": "2027-01-15T23:59:59+05:00",
    "gift_wrap_price": 35000,
    "delivery_fee": 25000,
    "free_delivery_threshold": 1000000,
}


def compute_installment(total: int, months: int) -> InstallmentSchedule:
    monthly = total // months
    remainder = total % months
    return InstallmentSchedule(
        months=months,
        monthly_payment=monthly,
        last_payment=monthly + remainder,
        total=total,
        is_demo=True,
    )


async def get_new_year_settings(db: AsyncSession) -> dict:
    res = await db.execute(select(SiteSetting).where(SiteSetting.key == "new_year"))
    row = res.scalar_one_or_none()
    if not row:
        return dict(DEFAULT_SETTINGS)
    merged = dict(DEFAULT_SETTINGS)
    merged.update(row.value or {})
    return merged


def serialize_order(
    order: Order,
    include_imei: bool = True,
    viewer_user_id: int | None = None,
) -> OrderOut:
    items_out = [
        OrderItemOut(
            id=i.id,
            product_id=i.product_id,
            variant_id=i.variant_id,
            quantity=i.quantity,
            unit_price_at_purchase=i.unit_price_at_purchase,
            line_total=i.line_total,
            title_snapshot=i.title_snapshot,
            variant_label_snapshot=i.variant_label_snapshot,
            product_type_snapshot=i.product_type_snapshot,
            image_snapshot=i.image_snapshot,
            imei=i.imei if include_imei else None,
        )
        for i in order.items
    ]
    history_out = [
        OrderStatusHistoryOut(
            id=h.id,
            from_status=h.from_status,
            to_status=h.to_status,
            changed_by_user_id=h.changed_by_user_id,
            source=h.source,
            note=h.note,
            created_at=h.created_at,
        )
        for h in order.status_history
    ]
    inst = None
    if order.installment_months in (3, 6, 12):
        inst = compute_installment(order.total, order.installment_months)

    owner = order.__dict__.get("user")
    payments_list = list(order.__dict__.get("payments") or [])
    latest_pay: PaymentSummaryOut | None = None
    if payments_list:
        paid_ones = [p for p in payments_list if p.status in (PaymentStatus.PAID.value, PaymentStatus.REFUNDED.value)]
        chosen = sorted(paid_ones or payments_list, key=lambda p: p.id)[-1]
        latest_pay = PaymentSummaryOut(**serialize_payment_summary(chosen))

    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        user_id=order.user_id,
        status=order.status,
        payment_status=order.payment_status,
        payment_method=order.payment_method,
        installment_months=order.installment_months,
        installment_schedule=inst,
        subtotal=order.subtotal,
        discount_amount=order.discount_amount,
        gift_wrap_requested=order.gift_wrap_requested,
        gift_wrap_fee=order.gift_wrap_fee,
        delivery_fee=order.delivery_fee,
        total=order.total,
        promo_code_snapshot=order.promo_code_snapshot,
        contact_name=order.contact_name,
        contact_phone=order.contact_phone,
        delivery_method=order.delivery_method,
        address=order.address,
        comment=order.comment,
        customer_email=owner.email if owner else None,
        customer_full_name=owner.full_name if owner else None,
        customer_role=owner.role if owner else None,
        is_self_order=(viewer_user_id is not None and order.user_id == viewer_user_id),
        latest_payment=latest_pay,
        created_at=order.created_at,
        updated_at=order.updated_at,
        items=items_out,
        status_history=history_out,
    )


async def evaluate_promo(
    db: AsyncSession,
    code: str,
    user_id: int | None,
    line_items: list[tuple[Product, ProductVariant, int]],
    lock_for_update: bool = False,
) -> tuple[PromoCode, int, int]:
    cleaned = code.strip().upper()
    stmt = select(PromoCode).where(PromoCode.code == cleaned)
    if lock_for_update and settings.is_postgres:
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    promo = res.scalar_one_or_none()
    if not promo or not promo.is_active:
        raise AppError("PROMO_INVALID", "Promo code not found or inactive", 400)

    now = datetime.now(timezone.utc)
    if promo.starts_at:
        starts = promo.starts_at if promo.starts_at.tzinfo else promo.starts_at.replace(tzinfo=timezone.utc)
        if now < starts:
            raise AppError("PROMO_NOT_STARTED", "Promo code is not active yet", 400)
    if promo.ends_at:
        ends = promo.ends_at if promo.ends_at.tzinfo else promo.ends_at.replace(tzinfo=timezone.utc)
        if now > ends:
            raise AppError("PROMO_EXPIRED", "Promo code has expired", 400)

    if promo.usage_limit is not None and promo.used_count >= promo.usage_limit:
        raise AppError("PROMO_LIMIT_REACHED", "Promo code usage limit reached", 400)

    if user_id is not None:
        user_uses_res = await db.execute(
            select(func.count(Order.id)).where(
                Order.user_id == user_id,
                Order.promo_id == promo.id,
                Order.status != OrderStatus.CANCELLED.value,
            )
        )
        used_by_user = user_uses_res.scalar_one()
        if used_by_user >= promo.per_user_limit:
            raise AppError("PROMO_USER_LIMIT_REACHED", "You have already used this promo code", 400)

    full_subtotal = sum(variant.price * qty for _prod, variant, qty in line_items)
    if full_subtotal < promo.min_order_amount:
        raise AppError(
            "PROMO_MIN_AMOUNT",
            f"Minimum order amount is {promo.min_order_amount} UZS",
            400,
            {"min_order_amount": promo.min_order_amount},
        )

    if promo.applies_to == "all":
        eligible_subtotal = full_subtotal
    else:
        eligible_subtotal = sum(
            variant.price * qty
            for prod, variant, qty in line_items
            if prod.product_type == promo.applies_to
        )
    if eligible_subtotal <= 0:
        raise AppError(
            "PROMO_NOT_APPLICABLE",
            f"Promo code applies only to {promo.applies_to} items",
            400,
            {"applies_to": promo.applies_to},
        )

    if promo.discount_type == "percent":
        discount = (eligible_subtotal * promo.discount_value) // 100
    else:
        discount = min(promo.discount_value, eligible_subtotal)

    discount = max(0, min(discount, full_subtotal))
    return promo, discount, eligible_subtotal


async def _load_full_order(db: AsyncSession, order_id: int) -> Order:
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
    return order


async def create_order(
    db: AsyncSession,
    user: User,
    payload: OrderCreateRequest,
    idempotency_key: str | None = None,
) -> OrderOut:
    # Capture user_id before potential rollback expires ORM instance
    owner_user_id = user.id
    # Idempotency check
    if idempotency_key:
        existing_res = await db.execute(
            select(Order)
            .options(
                selectinload(Order.items),
                selectinload(Order.status_history),
                selectinload(Order.user),
                selectinload(Order.payments),
            )
            .where(Order.idempotency_key == idempotency_key, Order.user_id == owner_user_id)
        )
        existing = existing_res.scalar_one_or_none()
        if existing:
            return serialize_order(existing, viewer_user_id=owner_user_id)

    # Determine requested items (explicit payload or server cart)
    requested: list[tuple[int, int, int]] = []
    from_server_cart = False
    if payload.items and len(payload.items) > 0:
        for item in payload.items:
            requested.append((item.product_id, item.variant_id, item.quantity))
    else:
        from_server_cart = True
        cart_res = await db.execute(select(CartItem).where(CartItem.user_id == user.id))
        cart_rows = cart_res.scalars().all()
        if not cart_rows:
            raise AppError("CART_EMPTY", "Your cart is empty", 400)
        for c in cart_rows:
            requested.append((c.product_id, c.variant_id, c.quantity))

    # Deduplicate by variant_id
    qty_by_variant: dict[int, tuple[int, int]] = {}
    for prod_id, var_id, qty in requested:
        if var_id in qty_by_variant:
            existing_pid, existing_qty = qty_by_variant[var_id]
            qty_by_variant[var_id] = (existing_pid, existing_qty + qty)
        else:
            qty_by_variant[var_id] = (prod_id, qty)

    if payload.delivery_method == "delivery" and not (payload.address and payload.address.strip()):
        raise AppError("ADDRESS_REQUIRED", "Delivery address is required", 400)

    if payload.payment_method == "installment" and payload.installment_months not in (3, 6, 12):
        raise AppError("INSTALLMENT_TERM_REQUIRED", "Select 3, 6, or 12 months", 400)

    site_cfg = await get_new_year_settings(db)

    # Atomic stock check and deduction with SELECT ... FOR UPDATE (on PostgreSQL)
    sorted_variant_ids = sorted(qty_by_variant.keys())
    line_items: list[tuple[Product, ProductVariant, int]] = []

    for var_id in sorted_variant_ids:
        prod_id, qty = qty_by_variant[var_id]
        v_stmt = select(ProductVariant).where(
            ProductVariant.id == var_id,
            ProductVariant.product_id == prod_id,
            ProductVariant.is_active.is_(True),
        )
        if settings.is_postgres:
            v_stmt = v_stmt.with_for_update()
        v_res = await db.execute(v_stmt)
        variant = v_res.scalar_one_or_none()
        if not variant:
            raise AppError("VARIANT_NOT_FOUND", "Product variant not found", 404, {"variant_id": var_id})

        p_res = await db.execute(
            select(Product)
            .options(selectinload(Product.images))
            .where(Product.id == prod_id, Product.is_deleted.is_(False), Product.is_active.is_(True))
        )
        product = p_res.scalar_one_or_none()
        if not product:
            raise AppError("PRODUCT_NOT_AVAILABLE", "Product is no longer available", 404)

        if variant.stock < qty:
            raise AppError(
                "OUT_OF_STOCK",
                f"Insufficient stock for {product.name.get('ru', 'product')} ({variant.label})",
                409,
                {"variant_id": var_id, "available": variant.stock, "requested": qty},
            )
        line_items.append((product, variant, qty))

    # Calculate subtotal strictly on backend (integer UZS)
    subtotal = sum(variant.price * qty for _prod, variant, qty in line_items)

    # Promo code validation & reservation
    promo_obj: PromoCode | None = None
    discount_amount = 0
    if payload.promo_code and payload.promo_code.strip():
        promo_obj, discount_amount, _eligible = await evaluate_promo(
            db, payload.promo_code, user.id, line_items, lock_for_update=True
        )
        promo_obj.used_count += 1

    gift_wrap_fee = int(site_cfg["gift_wrap_price"]) if payload.gift_wrap else 0
    delivery_fee = 0
    if payload.delivery_method == "delivery" and subtotal < int(site_cfg["free_delivery_threshold"]):
        delivery_fee = int(site_cfg["delivery_fee"])

    total = max(0, subtotal - discount_amount + gift_wrap_fee + delivery_fee)

    # Deduct stock atomically
    for product, variant, qty in line_items:
        variant.stock -= qty
        product.sold_count += qty

    order_number = f"KR-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"
    order = Order(
        order_number=order_number,
        user_id=user.id,
        idempotency_key=idempotency_key,
        status=OrderStatus.NEW.value,
        payment_status=PaymentStatus.PENDING.value,
        payment_method=payload.payment_method,
        installment_months=payload.installment_months if payload.payment_method == "installment" else None,
        subtotal=subtotal,
        discount_amount=discount_amount,
        gift_wrap_requested=payload.gift_wrap,
        gift_wrap_fee=gift_wrap_fee,
        delivery_fee=delivery_fee,
        total=total,
        promo_id=promo_obj.id if promo_obj else None,
        promo_code_snapshot=promo_obj.code if promo_obj else None,
        contact_name=payload.contact_name.strip(),
        contact_phone=payload.contact_phone.strip(),
        delivery_method=payload.delivery_method,
        address=payload.address.strip() if payload.address else None,
        comment=payload.comment.strip() if payload.comment else None,
    )
    db.add(order)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        if idempotency_key:
            existing_res = await db.execute(
                select(Order)
                .options(selectinload(Order.items), selectinload(Order.status_history))
                .where(Order.idempotency_key == idempotency_key, Order.user_id == owner_user_id)
            )
            existing = existing_res.scalar_one_or_none()
            if existing:
                return serialize_order(existing)
        raise AppError("ORDER_CONFLICT", "Concurrent order conflict, please retry", 409)

    for product, variant, qty in line_items:
        first_image = product.images[0].url if product.images else None
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                variant_id=variant.id,
                quantity=qty,
                unit_price_at_purchase=variant.price,
                line_total=variant.price * qty,
                title_snapshot=product.name,
                variant_label_snapshot=variant.label,
                product_type_snapshot=product.product_type,
                image_snapshot=first_image,
            )
        )

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=None,
            to_status=OrderStatus.NEW.value,
            changed_by_user_id=user.id,
            source="site",
            note="Order created",
        )
    )

    if from_server_cart:
        cart_res = await db.execute(select(CartItem).where(CartItem.user_id == user.id))
        for row in cart_res.scalars().all():
            await db.delete(row)

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        if idempotency_key:
            existing_res = await db.execute(
                select(Order)
                .options(selectinload(Order.items), selectinload(Order.status_history))
                .where(Order.idempotency_key == idempotency_key, Order.user_id == owner_user_id)
            )
            existing = existing_res.scalar_one_or_none()
            if existing:
                return serialize_order(existing)
        raise AppError("ORDER_CONFLICT", "Concurrent order conflict, please retry", 409)

    full_order = await _load_full_order(db, order.id)
    serialized = serialize_order(full_order, viewer_user_id=owner_user_id)

    # Notify staff via WebSocket (best-effort)
    ws_event = {
        "type": "order.created",
        "data": {
            "order_id": serialized.id,
            "order_number": serialized.order_number,
            "status": serialized.status,
            "payment_status": serialized.payment_status,
            "total": serialized.total,
            "contact_name": serialized.contact_name,
        },
        "ts": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await ws_manager.send_to_staff(ws_event)
    except Exception as exc:
        logger.warning("WS order.created error: %s", exc)

    # Notify admins in Telegram after commit (failures never break order creation)
    try:
        await notify_admins_new_order(serialized.model_dump(mode="json"))
    except Exception as exc:
        logger.warning("Telegram notify error: %s", exc)

    return serialized


async def transition_order_status(
    db: AsyncSession,
    order_id: int,
    new_status: str,
    actor_user_id: int | None = None,
    source: str = "site",
    note: str | None = None,
) -> OrderOut:
    """Single shared service function for status changes from Admin UI, API, and Telegram."""
    stmt = (
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.status_history), selectinload(Order.user))
        .where(Order.id == order_id)
    )
    if settings.is_postgres:
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    order = res.scalar_one_or_none()
    if not order:
        raise AppError("ORDER_NOT_FOUND", "Order not found", 404)

    current_status = order.status
    if new_status == current_status:
        raise AppError(
            "STATUS_ALREADY_SET",
            f"Order is already in status '{current_status}'",
            409,
            {"status": current_status},
        )
    allowed = ALLOWED_TRANSITIONS.get(current_status, set())
    if new_status not in allowed:
        raise AppError(
            "INVALID_STATUS_TRANSITION",
            f"Cannot transition order from '{current_status}' to '{new_status}'",
            409,
            {"from_status": current_status, "to_status": new_status},
        )

    # Return stock exactly once when cancelling
    if new_status == OrderStatus.CANCELLED.value and not order.stock_restored:
        for item in order.items:
            v_stmt = select(ProductVariant).where(ProductVariant.id == item.variant_id)
            if settings.is_postgres:
                v_stmt = v_stmt.with_for_update()
            v_res = await db.execute(v_stmt)
            variant = v_res.scalar_one_or_none()
            if variant:
                variant.stock += item.quantity
            p_res = await db.execute(select(Product).where(Product.id == item.product_id))
            product = p_res.scalar_one_or_none()
            if product:
                product.sold_count = max(0, product.sold_count - item.quantity)
        order.stock_restored = True
        if order.payment_status == PaymentStatus.PAID.value:
            await refund_paid_card_payments(db, order)
            order.payment_status = PaymentStatus.REFUNDED.value

    order.status = new_status
    order.updated_at = datetime.now(timezone.utc)
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=current_status,
            to_status=new_status,
            changed_by_user_id=actor_user_id,
            source=source,
            note=note,
        )
    )
    await db.commit()

    full_order = await _load_full_order(db, order.id)
    serialized = serialize_order(full_order, viewer_user_id=actor_user_id)

    ws_event = {
        "type": "order.status_changed",
        "data": {
            "order_id": serialized.id,
            "order_number": serialized.order_number,
            "from_status": current_status,
            "status": serialized.status,
            "payment_status": serialized.payment_status,
            "source": source,
        },
        "ts": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await ws_manager.send_to_owner_and_staff(order.user_id, ws_event)
    except Exception as exc:
        logger.warning("WS status_changed error: %s", exc)

    try:
        owner = order.user
        if owner and owner.telegram_chat_id:
            await notify_user_status_changed(
                owner.telegram_chat_id, owner.language, order.order_number, new_status
            )
    except Exception as exc:
        logger.warning("Telegram user notify error: %s", exc)

    return serialized


async def process_sandbox_payment(
    db: AsyncSession,
    order: Order,
    outcome: str,
) -> OrderOut:
    if order.status == OrderStatus.CANCELLED.value:
        raise AppError("ORDER_CANCELLED", "Cannot pay for a cancelled order", 409)
    if order.payment_status == PaymentStatus.PAID.value:
        raise AppError("ALREADY_PAID", "Order is already paid", 409)

    ref = f"SBX-{secrets.token_hex(6).upper()}"
    new_pay_status = PaymentStatus.PAID.value if outcome == "success" else PaymentStatus.FAILED.value
    order.payment_status = new_pay_status
    order.updated_at = datetime.now(timezone.utc)
    db.add(
        Payment(
            order_id=order.id,
            provider="sandbox",
            status=new_pay_status,
            amount=order.total,
            transaction_ref=ref,
            payload={"outcome": outcome, "sandbox": True},
        )
    )
    await db.commit()
    full_order = await _load_full_order(db, order.id)
    serialized = serialize_order(full_order)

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
                    "source": "sandbox_payment",
                },
                "ts": datetime.now(timezone.utc).isoformat(),
            },
        )
    except Exception as exc:
        logger.warning("WS payment notify error: %s", exc)

    return serialized
