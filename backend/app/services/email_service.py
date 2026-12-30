import asyncio
from email.message import EmailMessage
import logging
import smtplib
import ssl

from app.core.config import settings
from app.core.exceptions import AppError

logger = logging.getLogger("kori.email")

SUBJECTS = {
    "verify_contact": "bro.uz — Код подтверждения аккаунта",
    "reset_password": "bro.uz — Код сброса пароля",
    "bind_card": "bro.uz — Код подтверждения привязки карты",
    "payment_3ds": "bro.uz — 3D-Secure код для оплаты заказа",
}

TITLES = {
    "verify_contact": "Подтверждение аккаунта",
    "reset_password": "Сброс пароля",
    "bind_card": "Привязка банковской карты",
    "payment_3ds": "Подтверждение оплаты (3DS)",
}

DESCRIPTIONS = {
    "verify_contact": "Введите этот одноразовый код на сайте bro.uz, чтобы подтвердить вашу почту и аккаунт.",
    "reset_password": "Кто-то запросил сброс пароля для вашего аккаунта bro.uz. Если это были вы, введите код ниже.",
    "bind_card": "Введите этот код, чтобы подтвердить привязку банковской карты в вашем аккаунте bro.uz.",
    "payment_3ds": "Введите этот одноразовый 3D-Secure код для подтверждения оплаты заказа на bro.uz.",
}


def is_smtp_configured() -> bool:
    return bool(settings.SMTP_HOST.strip() and settings.SMTP_USER.strip() and settings.SMTP_PASSWORD.strip())


def _build_html(purpose: str, code: str, context_note: str | None = None) -> str:
    title = TITLES.get(purpose, "Код подтверждения")
    desc = DESCRIPTIONS.get(purpose, "Введите этот одноразовый код на сайте bro.uz.")
    note_html = f'<p style="color:#475569;font-size:13px;margin:14px 0 0;">{context_note}</p>' if context_note else ""
    return f"""
<!doctype html>
<html lang="ru">
  <body style="margin:0;padding:24px;background:#F5F7FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0B1220;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:18px;overflow:hidden;">
      <tr>
        <td style="background:linear-gradient(135deg,#0062FF,#0A2566);padding:22px 26px;color:#FFFFFF;">
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;">bro.uz</div>
          <div style="font-size:12px;opacity:0.85;margin-top:2px;">Tech &amp; Jujutsu Kaisen Marketplace</div>
        </td>
      </tr>
      <tr>
        <td style="padding:26px;">
          <h1 style="font-size:19px;margin:0 0 10px;color:#0B1220;">{title}</h1>
          <p style="font-size:14px;line-height:1.5;color:#475569;margin:0 0 20px;">{desc}</p>
          <div style="background:#F1F5F9;border:1px dashed #0062FF;border-radius:14px;padding:18px;text-align:center;">
            <span style="font-family:'SFMono-Regular',Consolas,monospace;font-size:32px;font-weight:800;letter-spacing:10px;color:#0062FF;">{code}</span>
          </div>
          {note_html}
          <p style="font-size:12px;color:#64748B;margin:20px 0 0;line-height:1.5;">
            Код действителен ограниченное время. Никому не передавайте этот код.<br>
            Если вы не запрашивали код — просто проигнорируйте это письмо.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>
"""


def _send_sync(to_email: str, subject: str, plain_text: str, html_body: str) -> None:
    sender = (settings.SMTP_FROM or settings.SMTP_USER).strip()
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"bro.uz <{sender}>"
    msg["To"] = to_email
    msg.set_content(plain_text)
    msg.add_alternative(html_body, subtype="html")

    host = settings.SMTP_HOST.strip()
    port = int(settings.SMTP_PORT)
    password = settings.SMTP_PASSWORD.replace(" ", "").strip()
    user = settings.SMTP_USER.strip()

    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15, context=ctx) as server:
            server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as server:
            server.ehlo()
            server.starttls(context=ctx)
            server.ehlo()
            server.login(user, password)
            server.send_message(msg)


async def send_otp_email(
    to_email: str,
    purpose: str,
    code: str,
    context_note: str | None = None,
) -> None:
    """Sends a 6-digit OTP email through Gmail SMTP."""
    if not is_smtp_configured():
        logger.warning("SMTP not configured; cannot send %s code to %s", purpose, to_email)
        raise AppError(
            "EMAIL_NOT_CONFIGURED",
            "Отправка писем через Gmail не настроена. Заполните SMTP_USER и SMTP_PASSWORD (пароль приложения Google) в файле .env и перезапустите backend.",
            503,
        )

    subject = SUBJECTS.get(purpose, "bro.uz — Код подтверждения")
    desc = DESCRIPTIONS.get(purpose, "Введите этот одноразовый код на сайте bro.uz.")
    plain = f"{desc}\n\nВаш код: {code}\n" + (f"\n{context_note}\n" if context_note else "") + "\nНикому не передавайте этот код."
    html_body = _build_html(purpose, code, context_note=context_note)

    try:
        await asyncio.to_thread(_send_sync, to_email, subject, plain, html_body)
        logger.info("Sent %s OTP email to %s", purpose, to_email)
    except smtplib.SMTPAuthenticationError as exc:
        logger.error("Gmail SMTP authentication failed: %s", exc)
        raise AppError(
            "EMAIL_AUTH_FAILED",
            "Gmail отклонил вход. Проверьте SMTP_USER и 16-значный пароль приложения Google (SMTP_PASSWORD) в .env.",
            502,
        )
    except Exception as exc:
        logger.error("Failed to send OTP email to %s: %s", to_email, exc)
        raise AppError(
            "EMAIL_SEND_FAILED",
            f"Не удалось отправить письмо на почту: {exc}",
            502,
        )
