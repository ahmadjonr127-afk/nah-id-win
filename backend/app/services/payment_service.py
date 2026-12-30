from datetime import datetime, timezone
import hashlib
import hmac
import logging
import re
import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.models import (
    Order,
    OrderStatus,
    OrderStatusHistory,
    Payment,
    PaymentMethod,
    PaymentStatus,
    SavedCard,
    User,
    VerificationCode,
)
from app.services.email_service import send_otp_email
from app.services.verification_service import (
    exposes_demo_otp,
    issue_verification_code,
    mask_email,
    mask_phone,
    verify_code_record,
)

logger = logging.getLogger("kori.payments")

DIGITS_RE = re.compile(r"\D+")

BANK_BY_BRAND = {
    "uzcard": "Ipak Yo‘li / Uzcard Sandbox",
    "humo": "Kapitalbank / Humo Sandbox",
    "visa": "NBU / Visa Sandbox",
    "mastercard": "TBC / Mastercard Sandbox",
}

THEME_BY_BRAND = {
    "uzcard": "cobalt",
    "humo": "emerald",
    "visa": "obsidian",
    "mastercard": "crimson",
}


def clean_card_number(raw: str) -> str:
    return DIGITS_RE.sub("", raw or "")


def luhn_check(digits: str) -> bool:
    if not digits.isdigit() or len(digits) < 13 or len(digits) > 19:
        return False
    total = 0
    reverse_digits = digits[::-1]
    for i, ch in enumerate(reverse_digits):
        n = int(ch)
        if i % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def detect_card_brand(digits: str) -> str:
    if digits.startswith(("8600", "5614", "6262")):
        return "uzcard"
    if digits.startswith("9860"):
        return "humo"
    if digits.startswith("4"):
        return "visa"
    if digits.startswith(("51", "52", "53", "54", "55")):
        return "mastercard"
    if len(digits) >= 4 and 2221 <= int(digits[:4]) <= 2720:
        return "mastercard"
    raise AppError(
        "UNSUPPORTED_CARD_BRAND",
        "Supported cards: Uzcard (8600/5614/6262), Humo (9860), Visa (4...), Mastercard (51-55/2221-2720)",
        400,
    )


def validate_expiry(exp_month: int, exp_year: int) -> tuple[int, int]:
    if exp_month < 1 or exp_month > 12:
        raise AppError("CARD_INVALID_EXPIRY", "Expiry month must be between 01 and 12", 400)
    full_year = exp_year + 2000 if exp_year < 100 else exp_year
    now = datetime.now(timezone.utc)
    if (full_year, exp_month) < (now.year, now.month):
        raise AppError("CARD_EXPIRED", "Card has expired", 400)
    if full_year > now.year + 20:
        raise AppError("CARD_INVALID_EXPIRY", "Expiry year looks invalid", 400)
    return exp_month, full_year


def validate_card_payload(
    card_number: str,
    exp_month: int,
    exp_year: int,
    cvv: str,
    holder_name: str,
) -> dict:
    """Validates raw card details in memory ONLY. Never stores PAN or CVV."""
    digits = clean_card_number(card_number)
    if len(digits) != 16:
        raise AppError("CARD_INVALID_NUMBER", "Card number must contain 16 digits", 400)
    brand = detect_card_brand(digits)
    if not luhn_check(digits):
        raise AppError("CARD_INVALID_LUHN", "Invalid card number checksum (Luhn check failed)", 400)
    month, year = validate_expiry(exp_month, exp_year)
    clean_cvv = DIGITS_RE.sub("", cvv or "")
    if len(clean_cvv) != 3:
        raise AppError("CARD_INVALID_CVV", "CVV/CVC must be 3 digits", 400)
    clean_holder = " ".join((holder_name or "").strip().upper().split())
    if len(clean_holder) < 2:
        raise AppError("CARD_INVALID_HOLDER", "Cardholder name is required", 400)

    masked = f"{digits[:4]} {digits[4:6]}** **** {digits[-4:]}"
    return {
        "brand": brand,
        "bin_prefix": digits[:6],
        "last4": digits[-4:],
        "masked_number": masked,
        "exp_month": month,
        "exp_year": year,
        "holder_name": clean_holder,
    }


def compute_receipt_signature(
    payment_id: int,
    order_id: int,
    amount: int,
    transaction_ref: str,
    verified_at: datetime | None,
) -> str:
    if verified_at is None:
        ts = ""
    else:
        utc_dt = verified_at.replace(tzinfo=timezone.utc) if verified_at.tzinfo is None else verified_at.astimezone(timezone.utc)
        ts = utc_dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    payload = f"{payment_id}|{order_id}|{amount}|{transaction_ref}|{ts}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def verify_payment_signature(payment: Payment) -> bool:
    if not payment.verification_signature or payment.status not in (
        PaymentStatus.PAID.value,
        PaymentStatus.REFUNDED.value,
    ):
        return False
    expected = compute_receipt_signature(
        payment.id,
        payment.order_id,
        payment.amount,
        payment.transaction_ref,
        payment.verified_at,
    )
    return hmac.compare_digest(payment.verification_signature, expected)


def serialize_card(card: SavedCard) -> dict:
    return {
        "id": card.id,
        "token": card.token,
        "brand": card.brand,
        "last4": card.last4,
        "masked_number": card.masked_number,
        "exp_month": card.exp_month,
        "exp_year": card.exp_year,
        "holder_name": card.holder_name,
        "bank_name": card.bank_name,
        "card_theme": card.card_theme,
        "demo_balance": card.demo_balance,
        "is_verified": card.is_verified,
        "is_default": card.is_default,
        "created_at": card.created_at,
    }


def serialize_payment_summary(payment: Payment) -> dict:
    return {
        "id": payment.id,
        "order_id": payment.order_id,
        "provider": payment.provider,
        "status": payment.status,
        "amount": payment.amount,
        "transaction_ref": payment.transaction_ref,
        "card_id": payment.card_id,
        "card_brand": payment.card_brand,
        "card_last4": payment.card_last4,
        "masked_card": payment.masked_card,
        "failure_reason": payment.failure_reason,
        "verified": verify_payment_signature(payment),
        "signature_short": payment.verification_signature[:16] if payment.verification_signature else None,
        "verified_at": payment.verified_at,
        "created_at": payment.created_at,
    }


def compute_charge_amount(order: Order) -> int:
    if order.payment_method == PaymentMethod.INSTALLMENT.value and order.installment_months in (3, 6, 12):
        return order.total // order.installment_months
    return order.total


async def start_card_bind(
    db: AsyncSession,
    user: User,
    card_number: str,
    exp_month: int,
    exp_year: int,
    cvv: str,
    holder_name: str,
    bank_name: str | None = None,
    card_theme: str | None = None,
    demo_balance: int | None = None,
) -> dict:
    meta = validate_card_payload(card_number, exp_month, exp_year, cvv, holder_name)

    # Prevent duplicate active verified card with same last4+brand+expiry for user
    dup_res = await db.execute(
        select(SavedCard).where(
            SavedCard.user_id == user.id,
            SavedCard.is_active.is_(True),
            SavedCard.is_verified.is_(True),
            SavedCard.brand == meta["brand"],
            SavedCard.last4 == meta["last4"],
            SavedCard.exp_month == meta["exp_month"],
            SavedCard.exp_year == meta["exp_year"],
        )
    )
    if dup_res.scalar_one_or_none():
        raise AppError("CARD_ALREADY_BOUND", "This card is already bound to your account", 409)

    # Determine starting sandbox balance (special test cards!)
    if demo_balance is not None and settings.ENV.lower() in ("development", "test", "local"):
        initial_balance = max(0, min(demo_balance, 500_000_000))
    elif meta["last4"] == "0004":
        initial_balance = 50_000  # Intentionally low balance test card
    else:
        initial_balance = 50_000_000  # 50M UZS sandbox balance for testing flagship tech orders

    target_email = mask_email(user.email)
    verif, raw_otp = await issue_verification_code(
        db=db,
        user_id=user.id,
        purpose="bind_card",
        target=target_email,
        ttl_seconds=300,
    )
    if not exposes_demo_otp():
        await send_otp_email(
            user.email,
            "bind_card",
            raw_otp,
            context_note=f"Карта: {meta['brand'].upper()} {meta['masked_number']}",
        )

    card = SavedCard(
        user_id=user.id,
        token=f"tok_sbx_{secrets.token_hex(12)}",
        brand=meta["brand"],
        bin_prefix=meta["bin_prefix"],
        last4=meta["last4"],
        masked_number=meta["masked_number"],
        exp_month=meta["exp_month"],
        exp_year=meta["exp_year"],
        holder_name=meta["holder_name"],
        bank_name=(bank_name or "").strip()[:80] or BANK_BY_BRAND[meta["brand"]],
        card_theme=card_theme if card_theme in ("cobalt", "obsidian", "crimson", "emerald", "gold") else THEME_BY_BRAND[meta["brand"]],
        demo_balance=initial_balance,
        is_verified=False,
        is_default=False,
        is_active=True,
        verification_code_id=verif.id,
    )
    db.add(card)
    await db.commit()
    await db.refresh(card)

    resp = {
        "card": serialize_card(card),
        "requires_otp": True,
        "delivery": "email",
        "masked_phone": target_email,
        "masked_target": target_email,
        "expires_in_seconds": 300,
    }
    if exposes_demo_otp():
        resp["demo_otp"] = raw_otp
    return resp


async def confirm_card_bind(
    db: AsyncSession,
    user: User,
    card_id: int,
    otp_code: str,
) -> SavedCard:
    card = await db.get(SavedCard, card_id)
    if not card or card.user_id != user.id or not card.is_active:
        raise AppError("CARD_NOT_FOUND", "Card not found", 404)
    if card.is_verified:
        return card

    verif = await db.get(VerificationCode, card.verification_code_id) if card.verification_code_id else None
    await verify_code_record(db, verif, user.id, "bind_card", otp_code)

    # Check if user already has a default card
    existing_default = await db.execute(
        select(SavedCard).where(
            SavedCard.user_id == user.id,
            SavedCard.is_active.is_(True),
            SavedCard.is_verified.is_(True),
            SavedCard.is_default.is_(True),
        )
    )
    has_default = existing_default.scalar_one_or_none() is not None

    card.is_verified = True
    card.is_default = not has_default
    await db.commit()
    await db.refresh(card)
    return card


async def initiate_order_payment(
    db: AsyncSession,
    order: Order,
    user: User,
    card_id: int | None = None,
    inline_card: dict | None = None,
    idempotency_key: str | None = None,
) -> dict:
    if order.status == OrderStatus.CANCELLED.value:
        raise AppError("ORDER_CANCELLED", "Cannot pay for a cancelled order", 409)
    if order.payment_status == PaymentStatus.PAID.value:
        raise AppError("ALREADY_PAID", "Order is already paid", 409)
    if order.payment_method == PaymentMethod.CASH.value:
        raise AppError("CASH_PAYMENT_ORDER", "This order is marked for cash on delivery", 400)

    if idempotency_key:
        existing_res = await db.execute(
            select(Payment).where(
                Payment.idempotency_key == idempotency_key,
                Payment.order_id == order.id,
            )
        )
        existing = existing_res.scalar_one_or_none()
        if existing:
            return {
                "payment": serialize_payment_summary(existing),
                "requires_3ds": existing.status == PaymentStatus.REQUIRES_CONFIRMATION.value,
                "masked_phone": mask_phone(order.contact_phone or user.phone),
                "expires_in_seconds": 300,
                "charge_amount": existing.amount,
            }

    card: SavedCard | None = None
    card_meta: dict
    if card_id is not None:
        c_res = await db.execute(
            select(SavedCard).where(
                SavedCard.id == card_id,
                SavedCard.user_id == order.user_id,
                SavedCard.is_active.is_(True),
            )
        )
        card = c_res.scalar_one_or_none()
        if not card:
            raise AppError("CARD_NOT_FOUND", "Selected card not found", 404)
        if not card.is_verified:
            raise AppError("CARD_NOT_VERIFIED", "Confirm card binding with SMS code first", 400)
        validate_expiry(card.exp_month, card.exp_year)
        card_meta = {
            "brand": card.brand,
            "last4": card.last4,
            "masked_number": card.masked_number,
        }
    elif inline_card is not None:
        validated = validate_card_payload(
            inline_card["card_number"],
            inline_card["exp_month"],
            inline_card["exp_year"],
            inline_card["cvv"],
            inline_card["holder_name"],
        )
        card_meta = validated
        # Optionally save tokenized card if user requested
        if inline_card.get("save_card"):
            existing_default = await db.execute(
                select(SavedCard).where(
                    SavedCard.user_id == user.id,
                    SavedCard.is_active.is_(True),
                    SavedCard.is_verified.is_(True),
                    SavedCard.is_default.is_(True),
                )
            )
            has_default = existing_default.scalar_one_or_none() is not None
            initial_bal = 50_000 if validated["last4"] == "0004" else 50_000_000
            card = SavedCard(
                user_id=user.id,
                token=f"tok_sbx_{secrets.token_hex(12)}",
                brand=validated["brand"],
                bin_prefix=validated["bin_prefix"],
                last4=validated["last4"],
                masked_number=validated["masked_number"],
                exp_month=validated["exp_month"],
                exp_year=validated["exp_year"],
                holder_name=validated["holder_name"],
                bank_name=BANK_BY_BRAND[validated["brand"]],
                card_theme=THEME_BY_BRAND[validated["brand"]],
                demo_balance=initial_bal,
                is_verified=False,  # Becomes verified after 3DS OTP succeeds!
                is_default=not has_default,
                is_active=True,
            )
            db.add(card)
            await db.flush()
    else:
        raise AppError("PAYMENT_CARD_REQUIRED", "Select a saved card or enter card details", 400)

    charge_amount = compute_charge_amount(order)
    ref = f"PAY-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.token_hex(4).upper()}"

    # Simulate issuing-bank decline for test cards ending in 0002
    if card_meta["last4"] == "0002":
        failed_pay = Payment(
            order_id=order.id,
            provider="sandbox_card",
            status=PaymentStatus.FAILED.value,
            amount=charge_amount,
            transaction_ref=ref,
            card_id=card.id if card else None,
            card_brand=card_meta["brand"],
            card_last4=card_meta["last4"],
            masked_card=card_meta["masked_number"],
            failure_reason="CARD_DECLINED",
            idempotency_key=idempotency_key,
            payload={"reason": "Issuing bank declined transaction (test card *0002)"},
        )
        db.add(failed_pay)
        order.payment_status = PaymentStatus.FAILED.value
        order.updated_at = datetime.now(timezone.utc)
        await db.commit()
        raise AppError("CARD_DECLINED", "Card declined by issuing bank", 402, {"transaction_ref": ref})

    # Real balance check on bound card (or test card *0004)
    available_balance = card.demo_balance if card else (50_000 if card_meta["last4"] == "0004" else 50_000_000)
    if available_balance < charge_amount:
        failed_pay = Payment(
            order_id=order.id,
            provider="sandbox_card",
            status=PaymentStatus.FAILED.value,
            amount=charge_amount,
            transaction_ref=ref,
            card_id=card.id if card else None,
            card_brand=card_meta["brand"],
            card_last4=card_meta["last4"],
            masked_card=card_meta["masked_number"],
            failure_reason="INSUFFICIENT_FUNDS",
            idempotency_key=idempotency_key,
            payload={"available": available_balance, "required": charge_amount},
        )
        db.add(failed_pay)
        order.payment_status = PaymentStatus.FAILED.value
        order.updated_at = datetime.now(timezone.utc)
        await db.commit()
        raise AppError(
            "INSUFFICIENT_FUNDS",
            "Insufficient funds on card",
            402,
            {"available": available_balance, "required": charge_amount, "transaction_ref": ref},
        )

    # Create 3DS OTP verification challenge — order is NOT paid until OTP passes!
    target_email = mask_email(user.email)
    verif, raw_otp = await issue_verification_code(
        db=db,
        user_id=user.id,
        purpose="payment_3ds",
        target=target_email,
        ttl_seconds=300,
    )
    if not exposes_demo_otp():
        formatted_amt = f"{charge_amount:,}".replace(",", " ")
        await send_otp_email(
            user.email,
            "payment_3ds",
            raw_otp,
            context_note=f"Заказ #{order.order_number} • Сумма: {formatted_amt} сум • Карта: {card_meta['masked_number']}",
        )

    payment = Payment(
        order_id=order.id,
        provider="sandbox_card",
        status=PaymentStatus.REQUIRES_CONFIRMATION.value,
        amount=charge_amount,
        transaction_ref=ref,
        card_id=card.id if card else None,
        card_brand=card_meta["brand"],
        card_last4=card_meta["last4"],
        masked_card=card_meta["masked_number"],
        verification_code_id=verif.id,
        idempotency_key=idempotency_key,
        payload={
            "installment_first_payment": order.payment_method == PaymentMethod.INSTALLMENT.value,
            "save_card_pending": bool(inline_card and inline_card.get("save_card")),
        },
    )
    db.add(payment)
    order.payment_status = PaymentStatus.PENDING.value
    order.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(payment)

    resp = {
        "payment": serialize_payment_summary(payment),
        "requires_3ds": True,
        "delivery": "email",
        "masked_phone": target_email,
        "masked_target": target_email,
        "expires_in_seconds": 300,
        "charge_amount": charge_amount,
    }
    if exposes_demo_otp():
        resp["demo_otp"] = raw_otp
    return resp


async def confirm_order_payment(
    db: AsyncSession,
    order: Order,
    payment_id: int,
    user: User,
    otp_code: str,
) -> tuple[Payment, bool]:
    stmt = select(Payment).where(Payment.id == payment_id, Payment.order_id == order.id)
    if settings.is_postgres:
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    payment = res.scalar_one_or_none()
    if not payment:
        raise AppError("PAYMENT_NOT_FOUND", "Payment session not found", 404)

    if payment.status == PaymentStatus.PAID.value:
        return payment, True  # Already verified (idempotent replay)
    if payment.status != PaymentStatus.REQUIRES_CONFIRMATION.value:
        raise AppError("PAYMENT_NOT_PENDING", f"Payment cannot be confirmed in status '{payment.status}'", 409)
    if order.status == OrderStatus.CANCELLED.value:
        payment.status = PaymentStatus.FAILED.value
        payment.failure_reason = "ORDER_CANCELLED"
        await db.commit()
        raise AppError("ORDER_CANCELLED", "Order was cancelled", 409)

    verif = await db.get(VerificationCode, payment.verification_code_id) if payment.verification_code_id else None
    try:
        await verify_code_record(db, verif, user.id, "payment_3ds", otp_code)
    except AppError as exc:
        if exc.code in ("OTP_ATTEMPTS_EXCEEDED", "OTP_EXPIRED"):
            payment.status = PaymentStatus.FAILED.value
            payment.failure_reason = exc.code
            order.payment_status = PaymentStatus.FAILED.value
            await db.commit()
        raise

    # Re-verify and atomically deduct balance from saved card if linked
    if payment.card_id:
        c_stmt = select(SavedCard).where(SavedCard.id == payment.card_id)
        if settings.is_postgres:
            c_stmt = c_stmt.with_for_update()
        card = (await db.execute(c_stmt)).scalar_one_or_none()
        if card and card.is_active:
            if card.demo_balance < payment.amount:
                payment.status = PaymentStatus.FAILED.value
                payment.failure_reason = "INSUFFICIENT_FUNDS"
                order.payment_status = PaymentStatus.FAILED.value
                await db.commit()
                raise AppError("INSUFFICIENT_FUNDS", "Insufficient funds on card", 402)
            card.demo_balance -= payment.amount
            if payment.payload.get("save_card_pending") and not card.is_verified:
                card.is_verified = True

    now = datetime.now(timezone.utc)
    payment.status = PaymentStatus.PAID.value
    payment.verified_at = now
    payment.failure_reason = None
    payment.verification_signature = compute_receipt_signature(
        payment.id, payment.order_id, payment.amount, payment.transaction_ref, now
    )
    order.payment_status = PaymentStatus.PAID.value
    order.updated_at = now

    note = f"Оплата подтверждена (3DS) • {(payment.card_brand or 'card').upper()} •••• {payment.card_last4 or '****'} ({payment.transaction_ref})"
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=order.status,
            to_status=order.status,
            changed_by_user_id=user.id,
            source="payment_gateway",
            note=note,
        )
    )
    await db.commit()
    await db.refresh(payment)
    return payment, False


async def mark_order_paid_by_staff(
    db: AsyncSession,
    order: Order,
    staff: User,
    note: str | None = None,
) -> Payment:
    if order.status == OrderStatus.CANCELLED.value:
        raise AppError("ORDER_CANCELLED", "Cannot mark cancelled order as paid", 409)
    if order.payment_status == PaymentStatus.PAID.value:
        raise AppError("ALREADY_PAID", "Order is already paid", 409)

    now = datetime.now(timezone.utc)
    ref = f"CSH-{now.strftime('%y%m%d')}-{secrets.token_hex(4).upper()}"
    payment = Payment(
        order_id=order.id,
        provider="cash_confirmed",
        status=PaymentStatus.PAID.value,
        amount=order.total,
        transaction_ref=ref,
        verified_at=now,
        payload={"confirmed_by_staff_id": staff.id, "note": note},
    )
    db.add(payment)
    await db.flush()
    payment.verification_signature = compute_receipt_signature(
        payment.id, payment.order_id, payment.amount, payment.transaction_ref, now
    )
    order.payment_status = PaymentStatus.PAID.value
    order.updated_at = now
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=order.status,
            to_status=order.status,
            changed_by_user_id=staff.id,
            source="admin_cash",
            note=note or f"Оплата подтверждена сотрудником ({ref})",
        )
    )
    await db.commit()
    await db.refresh(payment)
    return payment


async def refund_paid_card_payments(db: AsyncSession, order: Order) -> None:
    res = await db.execute(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.status == PaymentStatus.PAID.value,
        )
    )
    for pay in res.scalars().all():
        if pay.card_id:
            card = await db.get(SavedCard, pay.card_id)
            if card:
                card.demo_balance += pay.amount
        pay.status = PaymentStatus.REFUNDED.value
        pay.updated_at = datetime.now(timezone.utc)
