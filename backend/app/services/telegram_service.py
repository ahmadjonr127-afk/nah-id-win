import html
import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger("kori.telegram")

STATUS_LABELS = {
    "ru": {
        "new": "🆕 Новый",
        "confirmed": "✅ Подтверждён",
        "in_progress": "🚚 В обработке / доставка",
        "completed": "🎉 Завершён",
        "cancelled": "❌ Отменён",
    },
    "uz": {
        "new": "🆕 Yangi",
        "confirmed": "✅ Tasdiqlangan",
        "in_progress": "🚚 Jarayonda / yetkazilmoqda",
        "completed": "🎉 Yakunlangan",
        "cancelled": "❌ Bekor qilingan",
    },
    "en": {
        "new": "🆕 New",
        "confirmed": "✅ Confirmed",
        "in_progress": "🚚 In progress / delivery",
        "completed": "🎉 Completed",
        "cancelled": "❌ Cancelled",
    },
}

PAYMENT_LABELS = {
    "ru": {
        "pending": "ожидает оплаты",
        "paid": "оплачен",
        "failed": "ошибка оплаты",
        "refunded": "возврат",
    },
    "uz": {
        "pending": "to‘lov kutilmoqda",
        "paid": "to‘langan",
        "failed": "to‘lov xatosi",
        "refunded": "qaytarilgan",
    },
    "en": {
        "pending": "pending",
        "paid": "paid",
        "failed": "failed",
        "refunded": "refunded",
    },
}


def format_uzs(amount: int, lang: str = "ru") -> str:
    formatted = f"{int(amount):,}".replace(",", " ")
    if lang == "uz":
        return f"{formatted} so‘m"
    if lang == "en":
        return f"{formatted} UZS"
    return f"{formatted} сум"


def build_order_card_html(order_data: dict[str, Any]) -> str:
    items_lines = []
    for item in order_data.get("items", []):
        title = html.escape(str(item.get("title_snapshot", {}).get("ru", "Товар")))
        variant = html.escape(str(item.get("variant_label_snapshot", "")))
        qty = item.get("quantity", 1)
        items_lines.append(f"• {title} ({variant}) × {qty}")

    pay_label = PAYMENT_LABELS["ru"].get(
        str(order_data.get("payment_status", "pending")),
        str(order_data.get("payment_status", "pending")),
    )
    delivery = "Курьерская доставка" if order_data.get("delivery_method") == "delivery" else "Самовывоз (Ташкент)"
    addr = order_data.get("address")
    addr_line = f"\n📍 Адрес: {html.escape(str(addr))}" if addr else ""
    promo = order_data.get("promo_code_snapshot")
    promo_line = f"\n🎟 Промокод: <code>{html.escape(str(promo))}</code> (−{format_uzs(int(order_data.get('discount_amount', 0)))})" if promo else ""
    gift_line = "\n🎁 Подарочная упаковка: да" if order_data.get("gift_wrap_requested") else ""

    return (
        f"🎄 <b>Новый заказ #{html.escape(str(order_data['order_number']))}</b>\n\n"
        f"👤 Клиент: {html.escape(str(order_data['contact_name']))}\n"
        f"📞 Телефон: {html.escape(str(order_data['contact_phone']))}\n"
        f"💳 Оплата: {html.escape(str(order_data['payment_method']))} ({pay_label})\n"
        f"🚚 Получение: {delivery}{addr_line}{promo_line}{gift_line}\n\n"
        f"<b>Товары:</b>\n" + "\n".join(items_lines) + "\n\n"
        f"💰 <b>Итого: {format_uzs(int(order_data['total']))}</b>"
    )


def build_order_action_keyboard(order_id: int) -> dict[str, Any]:
    return {
        "inline_keyboard": [
            [
                {"text": "✅ Подтвердить", "callback_data": f"order:confirm:{order_id}"},
                {"text": "❌ Отменить", "callback_data": f"order:cancel:{order_id}"},
            ]
        ]
    }


async def _tg_call(method: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    if not settings.TELEGRAM_BOT_TOKEN:
        logger.info("[TG disabled] would call %s", method)
        return None
    url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/{method}"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                logger.warning("Telegram API %s failed (%s): %s", method, resp.status_code, resp.text[:300])
                return None
            return resp.json()
    except Exception as exc:
        logger.warning("Telegram API %s error: %s", method, exc)
        return None


async def notify_admins_new_order(order_data: dict[str, Any]) -> None:
    admin_ids = settings.telegram_admin_ids
    if not admin_ids:
        logger.info(
            "No TELEGRAM_ADMIN_CHAT_IDS configured; skipping admin alert for order %s",
            order_data.get("order_number"),
        )
        return

    text = build_order_card_html(order_data)
    reply_markup = build_order_action_keyboard(int(order_data["id"]))
    for chat_id in admin_ids:
        await _tg_call(
            "sendMessage",
            {
                "chat_id": chat_id,
                "text": text,
                "parse_mode": "HTML",
                "reply_markup": reply_markup,
            },
        )


async def notify_user_status_changed(
    telegram_chat_id: int | None,
    language: str,
    order_number: str,
    new_status: str,
) -> None:
    if not telegram_chat_id:
        return
    lang = language if language in STATUS_LABELS else "ru"
    label = STATUS_LABELS[lang].get(new_status, new_status)
    order_num = html.escape(str(order_number))
    templates = {
        "ru": f"📦 Заказ <b>#{order_num}</b>\nНовый статус: <b>{label}</b>\n\nСпасибо, что выбираете bro.uz! 🎄",
        "uz": f"📦 Buyurtma <b>#{order_num}</b>\nYangi holat: <b>{label}</b>\n\nbro.uz ni tanlaganingiz uchun rahmat! 🎄",
        "en": f"📦 Order <b>#{order_num}</b>\nNew status: <b>{label}</b>\n\nThank you for shopping with bro.uz! 🎄",
    }
    await _tg_call(
        "sendMessage",
        {"chat_id": telegram_chat_id, "text": templates[lang], "parse_mode": "HTML"},
    )


async def answer_callback_query(callback_query_id: str, text: str, show_alert: bool = False) -> None:
    await _tg_call(
        "answerCallbackQuery",
        {"callback_query_id": callback_query_id, "text": text, "show_alert": show_alert},
    )


async def edit_message_text(chat_id: int, message_id: int, text: str) -> None:
    await _tg_call(
        "editMessageText",
        {"chat_id": chat_id, "message_id": message_id, "text": text, "parse_mode": "HTML"},
    )


async def send_simple_message(chat_id: int, text: str) -> None:
    await _tg_call(
        "sendMessage",
        {"chat_id": chat_id, "text": text, "parse_mode": "HTML"},
    )
