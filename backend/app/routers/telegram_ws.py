from datetime import datetime, timezone
import hmac
import html
import logging

from fastapi import APIRouter, Depends, Header, Query, Request, WebSocket, WebSocketDisconnect
import jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import decode_token
from app.db.session import get_db
from app.models import OrderStatus, User
from app.services.order_service import transition_order_status
from app.services.telegram_service import (
    answer_callback_query,
    edit_message_text,
    send_simple_message,
)
from app.services.ws_manager import ws_manager

logger = logging.getLogger("kori.tg_ws")

router = APIRouter(tags=["telegram & ws"])

# Track used single-use WS ticket JTIs in memory
_used_ws_jtis: set[str] = set()


@router.post("/webhook/telegram")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    expected = settings.TELEGRAM_WEBHOOK_SECRET
    if not x_telegram_bot_api_secret_token or not hmac.compare_digest(
        x_telegram_bot_api_secret_token, expected
    ):
        raise AppError("INVALID_WEBHOOK_SECRET", "Invalid Telegram webhook secret", 403)

    body = await request.json()

    # 1. Handle /start (with or without one-time linking token)
    if "message" in body:
        msg = body["message"]
        text = (msg.get("text") or "").strip()
        chat_id = msg.get("chat", {}).get("id")
        first_name = html.escape(str(msg.get("from", {}).get("first_name", "Бро")))
        if text == "/start" and chat_id:
            await send_simple_message(
                chat_id,
                f"🎄 <b>Йо, {first_name}! Добро пожаловать в bro.uz!</b>\n\n"
                f"Флагманская техника (PlayStation 5, iPhone, MacBook) и все 31 том манги Jujutsu Kaisen (0–30)!\n"
                f"Привяжи аккаунт через <b>Профиль → Привязать Telegram</b> на сайте, чтобы получать статусы заказов.\n\n"
                f"🌐 {html.escape(settings.SITE_URL)}",
            )
            return {"ok": True}
        if text.startswith("/start ") and chat_id:
            token = text.split(" ", 1)[1].strip()
            res = await db.execute(select(User).where(User.telegram_link_token == token))
            user = res.scalar_one_or_none()
            now = datetime.now(timezone.utc)
            if not user:
                await send_simple_message(chat_id, "❌ Ссылка привязки недействительна или устарела.")
                return {"ok": True, "linked": False}
            exp = user.telegram_link_expires_at
            if exp and (exp if exp.tzinfo else exp.replace(tzinfo=timezone.utc)) < now:
                await send_simple_message(chat_id, "⌛ Срок действия ссылки истёк. Запросите новую в профиле.")
                return {"ok": True, "linked": False}
            user.telegram_chat_id = int(chat_id)
            user.telegram_link_token = None
            user.telegram_link_expires_at = None
            await db.commit()
            greetings = {
                "ru": "✅ Telegram успешно привязан! Теперь вы будете получать статусы заказов здесь.",
                "uz": "✅ Telegram muvaffaqiyatli ulandi! Endi buyurtma holatlarini shu yerda olasiz.",
                "en": "✅ Telegram linked successfully! You will receive order status updates here.",
            }
            await send_simple_message(chat_id, greetings.get(user.language, greetings["ru"]))
            return {"ok": True, "linked": True}
        return {"ok": True}

    # 2. Handle inline button callbacks (order:confirm:<id> | order:cancel:<id>)
    if "callback_query" in body:
        cq = body["callback_query"]
        cq_id = str(cq.get("id", ""))
        from_id = cq.get("from", {}).get("id")
        data = str(cq.get("data", ""))
        message = cq.get("message") or {}
        chat_id = message.get("chat", {}).get("id")
        message_id = message.get("message_id")

        if from_id not in settings.telegram_admin_ids:
            await answer_callback_query(cq_id, "⛔ Нет прав для управления заказами.", show_alert=True)
            return {"ok": True, "handled": False, "reason": "unauthorized_admin"}

        parts = data.split(":")
        if len(parts) == 3 and parts[0] == "order" and parts[2].isdigit():
            action = parts[1]
            order_id = int(parts[2])
            target_status = (
                OrderStatus.CONFIRMED.value if action == "confirm" else OrderStatus.CANCELLED.value
            )
            try:
                updated = await transition_order_status(
                    db=db,
                    order_id=order_id,
                    new_status=target_status,
                    actor_user_id=None,
                    source="telegram",
                    note=f"Updated via Telegram by {from_id}",
                )
                label = "✅ Подтверждён" if target_status == "confirmed" else "❌ Отменён"
                await answer_callback_query(cq_id, f"Заказ #{updated.order_number}: {label}")
                if chat_id and message_id:
                    orig_text = html.escape(message.get("text") or f"Заказ #{updated.order_number}")
                    await edit_message_text(chat_id, message_id, f"{orig_text}\n\n<b>Статус: {label}</b>")
                return {"ok": True, "handled": True, "status": updated.status}
            except AppError as exc:
                await answer_callback_query(cq_id, f"ℹ️ {exc.message}", show_alert=True)
                return {"ok": True, "handled": False, "reason": exc.code}

        await answer_callback_query(cq_id, "Неизвестная команда.")
    return {"ok": True}


@router.websocket("/ws/notifications")
async def ws_notifications(
    websocket: WebSocket,
    ticket: str | None = Query(default=None),
):
    if not ticket:
        await websocket.close(code=4401, reason="Missing WS ticket")
        return

    try:
        payload = decode_token(ticket, expected_type="ws_ticket")
        jti = str(payload["jti"])
        user_id = int(payload["sub"])
        role = str(payload["role"])
    except (jwt.PyJWTError, KeyError, ValueError):
        await websocket.close(code=4401, reason="Invalid WS ticket")
        return

    if jti in _used_ws_jtis:
        await websocket.close(code=4401, reason="Ticket already used")
        return
    _used_ws_jtis.add(jti)
    if len(_used_ws_jtis) > 5000:
        _used_ws_jtis.clear()

    await ws_manager.connect(websocket, user_id, role)
    try:
        await websocket.send_json(
            {
                "type": "connected",
                "data": {"user_id": user_id, "role": role},
                "ts": datetime.now(timezone.utc).isoformat(),
            }
        )
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket, user_id)
    except Exception:
        ws_manager.disconnect(websocket, user_id)
