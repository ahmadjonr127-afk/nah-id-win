"""Full-featured aiogram 3 Telegram bot for bro.uz Marketplace (New Year Edition).

Supports:
- /start (festive welcome + interactive inline menu + reply menu)
- /start <token> (one-time account binding from website /profile)
- /catalog (live Tech & Jujutsu Kaisen 0-30 showcase from DB)
- /promos (live active promo codes from DB)
- /orders (linked user's order statuses)
- /lang (RU / UZ / EN switcher synced with user profile when linked)
- /id (shows numeric Telegram chat_id for TELEGRAM_ADMIN_CHAT_IDS setup)
- /admin (KPI + pending orders with Confirm/Cancel buttons for authorized admins)
- Inline order callbacks (order:confirm:<id> / order:cancel:<id>) using the shared
  transition_order_status() service so WebSocket updates browsers live without F5!
"""
import asyncio
from datetime import datetime, timezone
import html
import logging
from typing import Any

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    BotCommand,
    BotCommandScopeDefault,
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
)
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.db.session import AsyncSessionLocal
from app.models import Category, Order, OrderStatus, Product, PromoCode, User
from app.services.auth_service import normalize_uzbek_text
from app.services.order_service import serialize_order, transition_order_status
from app.services.telegram_service import (
    STATUS_LABELS,
    build_order_card_html,
    format_uzs,
)

logger = logging.getLogger("kori.bot")

# Ephemeral per-chat language preference for unlinked Telegram users
_chat_langs: dict[int, str] = {}

_bot_instance: Bot | None = None
_dp_instance: Dispatcher | None = None
_polling_task: asyncio.Task | None = None

bot_router = Router(name="kori_main")


async def _get_user_and_lang(chat_id: int) -> tuple[User | None, str]:
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(User).where(User.telegram_chat_id == chat_id))
        user = res.scalar_one_or_none()
        if user and user.language in ("ru", "uz", "en"):
            _chat_langs[chat_id] = user.language
            return user, user.language
    return None, _chat_langs.get(chat_id, "ru")


def _main_inline_kb(lang: str, is_admin: bool = False) -> InlineKeyboardMarkup:
    labels = {
        "ru": ("📱 Техника и PS5", "📚 Манга JJK (0–30)", "🎟 Промокоды", "📦 Мои заказы", "🌐 Язык", "ℹ️ Помощь", "🛠 Админ-панель"),
        "uz": ("📱 Texnika va PS5", "📚 Manga JJK (0–30)", "🎟 Promokodlar", "📦 Buyurtmalarim", "🌐 Til", "ℹ️ Yordam", "🛠 Admin panel"),
        "en": ("📱 Tech & PS5", "📚 JJK Manga (0–30)", "🎟 Promo codes", "📦 My orders", "🌐 Language", "ℹ️ Help", "🛠 Admin panel"),
    }[lang]
    rows: list[list[InlineKeyboardButton]] = []
    if settings.is_public_site_url:
        open_txt = {"ru": "🛒 Открыть магазин bro.uz", "uz": "🛒 bro.uz do‘konini ochish", "en": "🛒 Open bro.uz Store"}[lang]
        rows.append([InlineKeyboardButton(text=open_txt, url=settings.SITE_URL)])
    rows.extend([
        [InlineKeyboardButton(
            text={"ru": "🛍 Весь каталог", "uz": "🛍 To‘liq katalog", "en": "🛍 Full catalog"}[lang],
            callback_data="menu:catalog",
        )],
        [
            InlineKeyboardButton(text=labels[0], callback_data="menu:tech"),
            InlineKeyboardButton(text=labels[1], callback_data="menu:manga"),
        ],
        [
            InlineKeyboardButton(text=labels[2], callback_data="menu:promos"),
            InlineKeyboardButton(text=labels[3], callback_data="menu:orders"),
        ],
        [
            InlineKeyboardButton(text=labels[4], callback_data="menu:lang"),
            InlineKeyboardButton(text=labels[5], callback_data="menu:help"),
        ],
    ])
    if is_admin:
        rows.append([InlineKeyboardButton(text=labels[6], callback_data="admin:home")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _reply_menu_kb(lang: str) -> ReplyKeyboardMarkup:
    labels = {
        "ru": ("🛍 Каталог", "🎟 Промокоды", "📦 Мои заказы", "🌐 Язык"),
        "uz": ("🛍 Katalog", "🎟 Promokodlar", "📦 Buyurtmalarim", "🌐 Til"),
        "en": ("🛍 Catalog", "🎟 Promos", "📦 My orders", "🌐 Language"),
    }[lang]
    return ReplyKeyboardMarkup(
        keyboard=[
            [KeyboardButton(text=labels[0]), KeyboardButton(text=labels[1])],
            [KeyboardButton(text=labels[2]), KeyboardButton(text=labels[3])],
        ],
        resize_keyboard=True,
        input_field_placeholder="bro.uz • New Year 2027 🎄",
    )


def _back_home_kb(lang: str) -> InlineKeyboardMarkup:
    txt = {"ru": "⬅️ Главное меню", "uz": "⬅️ Asosiy menyu", "en": "⬅️ Main menu"}[lang]
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=txt, callback_data="menu:home")]])


def _welcome_text(first_name: str, lang: str, linked: bool) -> str:
    name = html.escape(first_name or "Бро")
    site = html.escape(settings.SITE_URL)
    if lang == "uz":
        status_note = "✅ Hisobingiz bog‘langan — buyurtma holatlarini shu yerda olasiz." if linked else "🔗 Hisobni bog‘lash uchun saytdagi <b>Profil</b> bo‘limidan «Telegramni ulash» tugmasini bosing."
        return (
            f"🎄 <b>Salom, {name}! bro.uz ga xush kelibsiz!</b>\n\n"
            f"Yangi yil bayrami — <b>flagman texnika</b> (PlayStation 5, iPhone, MacBook, OLED TV) va <b>barcha 31 jild Jujutsu Kaisen mangasi (0–30)</b> bir joyda!\n\n"
            f"✨ <b>Bot nima qila oladi:</b>\n"
            f"• Buyurtma holatlari bo‘yicha jonli bildirishnomalar\n"
            f"• Dolzarb Yangi yil promokodlari\n"
            f"• Texnika va manga katalogini tez ko‘rish\n"
            f"• Adminlar uchun 1 bosishda buyurtmani tasdiqlash / bekor qilish\n\n"
            f"🌐 Sayt: <code>{site}</code>\n"
            f"{status_note}"
        )
    if lang == "en":
        status_note = "✅ Your account is linked — you will receive live order updates here." if linked else "🔗 Link your account in the website <b>Profile</b> page to get live order updates."
        return (
            f"🎄 <b>Hey {name}! Welcome to bro.uz!</b>\n\n"
            f"Your New Year marketplace for <b>flagship tech</b> (PlayStation 5, iPhone, MacBook, OLED TV) and <b>all 31 Jujutsu Kaisen manga volumes (0–30)</b>!\n\n"
            f"✨ <b>What this bot can do:</b>\n"
            f"• Real-time order status updates\n"
            f"• Active New Year promo codes\n"
            f"• Quick tech &amp; manga catalog previews\n"
            f"• 1-tap Confirm / Cancel cards for admins\n\n"
            f"🌐 Website: <code>{site}</code>\n"
            f"{status_note}"
        )
    status_note = "✅ Аккаунт привязан — статусы заказов будут приходить прямо сюда!" if linked else "🔗 Чтобы получать статусы заказов, нажми «Привязать Telegram» в <b>Профиле</b> на сайте."
    return (
        f"🎄 <b>Йо, {name}! Добро пожаловать в bro.uz!</b>\n\n"
        f"Твой новогодний маркетплейс: <b>флагманская техника</b> (PlayStation 5, iPhone, MacBook, OLED TV) и <b>все 31 том манги Jujutsu Kaisen (0–30)</b> с реальными обложками!\n\n"
        f"✨ <b>Что умеет бот:</b>\n"
        f"• Мгновенные уведомления о статусах заказов\n"
        f"• Активные новогодние промокоды\n"
        f"• Быстрый просмотр хитов техники и манги\n"
        f"• Для админов: карточки заказов с кнопками «Подтвердить» / «Отменить»\n\n"
        f"🌐 Сайт: <code>{site}</code>\n"
        f"{status_note}\n\n"
        f"<i>Учебный проект • New Year Edition 2027</i>"
    )


async def _build_catalog_overview(lang: str) -> tuple[str, InlineKeyboardMarkup]:
    """Builds live catalog summary across ALL categories + interactive buttons."""
    async with AsyncSessionLocal() as db:
        cats_res = await db.execute(
            select(Category).where(Category.is_active.is_(True)).order_by(Category.sort_order, Category.id)
        )
        all_cats = list(cats_res.scalars().all())
        prods_res = await db.execute(
            select(Product)
            .options(selectinload(Product.variants))
            .where(Product.is_deleted.is_(False), Product.is_active.is_(True))
        )
        all_prods = list(prods_res.scalars().all())

    by_cat: dict[int, list[Product]] = {}
    for p in all_prods:
        by_cat.setdefault(p.category_id, []).append(p)

    # Child categories grouped cleanly under root tech/manga
    cat_icon = {
        "smartphones": "📱",
        "laptops": "💻",
        "gaming": "🎮",
        "tv-audio": "🎧",
        "appliances": "🏠",
        "jjk-volumes": "📚",
        "jjk-boxsets": "🎁",
    }
    child_cats = [c for c in all_cats if c.parent_id is not None]
    if not child_cats:
        child_cats = all_cats

    tech_count = sum(1 for p in all_prods if p.product_type == "tech")
    manga_count = sum(1 for p in all_prods if p.product_type == "manga")
    in_stock_total = sum(
        1 for p in all_prods if any(v.is_active and v.stock > 0 for v in p.variants)
    )

    lines: list[str] = []
    buttons: list[list[InlineKeyboardButton]] = []
    row_buf: list[InlineKeyboardButton] = []

    for c in child_cats:
        items = by_cat.get(c.id, [])
        if not items:
            continue
        icon = cat_icon.get(c.slug, "📦")
        name = html.escape(c.name.get(lang) or c.name.get("ru") or c.slug)
        prices = [
            v.price for p in items for v in p.variants if v.is_active and v.price > 0
        ]
        min_p = min(prices) if prices else 0
        price_hint = f" (от {format_uzs(min_p, lang)})" if min_p > 0 else ""
        lines.append(f"{icon} <b>{name}</b> — {len(items)} шт.{price_hint}")

        btn = InlineKeyboardButton(
            text=f"{icon} {c.name.get(lang) or c.name.get('ru')} ({len(items)})",
            callback_data=f"cat:{c.slug}:1",
        )
        row_buf.append(btn)
        if len(row_buf) == 2:
            buttons.append(row_buf)
            row_buf = []
    if row_buf:
        buttons.append(row_buf)

    if lang == "uz":
        header = (
            f"🛍 <b>bro.uz Katalogi — jami {len(all_prods)} ta mahsulot</b>\n"
            f"✅ Omborda mavjud: {in_stock_total} ta (Texnika: {tech_count}, Manga JJK: {manga_count})\n\n"
        )
        tip = "\n\n🔎 <b>Qidiruv:</b> botga mahsulot nomini yozing (masalan: <i>iPhone</i>, <i>PS5</i>, <i>15</i>)."
        hit_lbl = "🔥 Xitlar"
        all_lbl = "📦 Barcha mahsulotlar"
        back_lbl = "⬅️ Asosiy menyu"
    elif lang == "en":
        header = (
            f"🛍 <b>bro.uz Catalog — {len(all_prods)} products total</b>\n"
            f"✅ In stock: {in_stock_total} (Tech: {tech_count}, JJK Manga: {manga_count})\n\n"
        )
        tip = "\n\n🔎 <b>Search:</b> just type a product name (e.g. <i>iPhone</i>, <i>PS5</i>, <i>MacBook</i>)."
        hit_lbl = "🔥 Best sellers"
        all_lbl = "📦 All products"
        back_lbl = "⬅️ Main menu"
    else:
        header = (
            f"🛍 <b>Каталог bro.uz — всего {len(all_prods)} товаров</b>\n"
            f"✅ В наличии: {in_stock_total} поз. (Техника: {tech_count} • Манга JJK: {manga_count})\n\n"
        )
        tip = "\n\n🔎 <b>Поиск:</b> просто напиши название товара в чат (например: <i>iPhone</i>, <i>PS5</i>, <i>MacBook</i>, <i>Том 15</i>)!"
        hit_lbl = "🔥 Хиты продаж"
        all_lbl = "📦 Все товары"
        back_lbl = "⬅️ Главное меню"

    buttons.append([
        InlineKeyboardButton(text=hit_lbl, callback_data="cat:featured:1"),
        InlineKeyboardButton(text=all_lbl, callback_data="cat:all:1"),
    ])
    buttons.append([InlineKeyboardButton(text=back_lbl, callback_data="menu:home")])
    return header + "\n".join(lines) + tip, InlineKeyboardMarkup(inline_keyboard=buttons)


async def _build_category_page(cat_slug: str, page: int, lang: str) -> tuple[str, InlineKeyboardMarkup]:
    page_size = 6
    page = max(1, page)
    async with AsyncSessionLocal() as db:
        cats_res = await db.execute(select(Category))
        all_cats = list(cats_res.scalars().all())
        stmt = (
            select(Product)
            .options(selectinload(Product.variants), selectinload(Product.category))
            .where(Product.is_deleted.is_(False), Product.is_active.is_(True))
        )
        if cat_slug == "tech":
            stmt = stmt.where(Product.product_type == "tech")
            title = {"ru": "📱 Техника и электроника", "uz": "📱 Texnika va elektronika", "en": "📱 Tech & Electronics"}[lang]
        elif cat_slug == "manga":
            stmt = stmt.where(Product.product_type == "manga")
            title = {"ru": "📚 Манга Jujutsu Kaisen (0–30)", "uz": "📚 Jujutsu Kaisen mangasi (0–30)", "en": "📚 Jujutsu Kaisen Manga (0–30)"}[lang]
        elif cat_slug == "featured":
            stmt = stmt.where(Product.is_featured.is_(True))
            title = {"ru": "🔥 Хиты продаж", "uz": "🔥 Xit mahsulotlar", "en": "🔥 Best Sellers"}[lang]
        elif cat_slug == "all":
            title = {"ru": "📦 Весь каталог bro.uz", "uz": "📦 Barcha mahsulotlar", "en": "📦 All bro.uz Products"}[lang]
        else:
            cat = next((c for c in all_cats if c.slug == cat_slug), None)
            if cat:
                cat_ids = {cat.id} | {c.id for c in all_cats if c.parent_id == cat.id}
                stmt = stmt.where(Product.category_id.in_(cat_ids))
                title = html.escape(cat.name.get(lang) or cat.name.get("ru") or cat_slug)
            else:
                return "Категория не найдена.", InlineKeyboardMarkup(
                    inline_keyboard=[[InlineKeyboardButton(text="⬅️ Каталог", callback_data="menu:catalog")]]
                )

        res = await db.execute(stmt)
        items = list(res.scalars().all())

    if cat_slug in ("jjk-volumes", "manga"):
        items.sort(key=lambda p: int((p.attributes or {}).get("volume_number", 999)))
    else:
        items.sort(key=lambda p: (p.is_featured, p.sold_count, p.rating_avg), reverse=True)

    total = len(items)
    pages = max(1, (total + page_size - 1) // page_size)
    page = min(page, pages)
    chunk = items[(page - 1) * page_size : page * page_size]

    lines = []
    buttons: list[list[InlineKeyboardButton]] = []
    for idx, p in enumerate(chunk, start=(page - 1) * page_size + 1):
        active_vars = [v for v in p.variants if v.is_active] or list(p.variants)
        min_price = min((v.price for v in active_vars), default=0)
        old_prices = [v.old_price for v in active_vars if v.old_price and v.old_price > v.price]
        disc_txt = ""
        if old_prices:
            pct = round(((max(old_prices) - min_price) / max(old_prices)) * 100)
            if pct > 0:
                disc_txt = f" <b>(-{pct}%)</b>"
        stock_total = sum(v.stock for v in active_vars)
        st_icon = "✅" if stock_total > 0 else "❌"
        name = html.escape(p.name.get(lang) or p.name.get("ru", ""))
        lines.append(f"{idx}. {st_icon} <b>{name}</b>\n   💰 {format_uzs(min_price, lang)}{disc_txt} • {stock_total} шт.")
        short_name = (p.name.get(lang) or p.name.get("ru", ""))[:30]
        buttons.append([
            InlineKeyboardButton(
                text=f"{idx}. {short_name}",
                callback_data=f"prod:{p.id}:{cat_slug}:{page}",
            )
        ])

    nav_row: list[InlineKeyboardButton] = []
    if page > 1:
        nav_row.append(InlineKeyboardButton(text="⬅️", callback_data=f"cat:{cat_slug}:{page - 1}"))
    nav_row.append(InlineKeyboardButton(text=f"{page} / {pages}", callback_data="noop"))
    if page < pages:
        nav_row.append(InlineKeyboardButton(text="➡️", callback_data=f"cat:{cat_slug}:{page + 1}"))
    if pages > 1:
        buttons.append(nav_row)

    back_lbl = {"ru": "⬅️ Все разделы", "uz": "⬅️ Katalog", "en": "⬅️ All categories"}[lang]
    buttons.append([InlineKeyboardButton(text=back_lbl, callback_data="menu:catalog")])

    body = "\n\n".join(lines) if lines else "Товаров пока нет."
    text = (
        f"<b>{title}</b> ({total} поз. • стр. {page}/{pages})\n\n"
        f"{body}\n\n"
        f"<i>Нажми на товар ниже, чтобы увидеть описание и варианты 👇</i>"
    )
    return text, InlineKeyboardMarkup(inline_keyboard=buttons)


async def _build_product_detail(product_id: int, back_slug: str, back_page: int, lang: str) -> tuple[str, InlineKeyboardMarkup]:
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Product)
            .options(selectinload(Product.variants), selectinload(Product.category))
            .where(Product.id == product_id, Product.is_deleted.is_(False))
        )
        p = res.scalar_one_or_none()
    if not p:
        return "Товар не найден.", InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="⬅️ Каталог", callback_data="menu:catalog")]]
        )

    title = html.escape(p.name.get(lang) or p.name.get("ru", ""))
    desc = html.escape((p.description.get(lang) or p.description.get("ru", ""))[:360])
    cat_name = html.escape((p.category.name.get(lang) or p.category.name.get("ru", "")) if p.category else "")
    active_vars = [v for v in p.variants if v.is_active] or list(p.variants)

    var_lines = []
    for v in active_vars[:6]:
        st = f"✅ {v.stock} шт." if v.stock > 0 else "❌ нет"
        old = f" (было {format_uzs(v.old_price, lang)})" if v.old_price and v.old_price > v.price else ""
        var_lines.append(f"• {html.escape(v.label)} — <b>{format_uzs(v.price, lang)}</b>{old} [{st}]")

    meta_parts = [f"🏷 Бренд: <b>{html.escape(p.brand)}</b>"]
    if cat_name:
        meta_parts.append(f"📂 Категория: {cat_name}")
    if p.warranty_months:
        meta_parts.append(f"🛡 Гарантия: {p.warranty_months} мес.")
    attrs = p.attributes or {}
    if attrs.get("volume_number") is not None:
        meta_parts.append(f"📘 Том: #{attrs['volume_number']}")
    if attrs.get("language"):
        meta_parts.append(f"🌐 Язык: {html.escape(str(attrs['language']))}")
    meta_parts.append(f"⭐ Рейтинг: {p.rating_avg:.1f} ({p.reviews_count} отз.) • Продано: {p.sold_count}")

    text = (
        f"<b>{title}</b>\n\n"
        f"{desc}\n\n"
        + "\n".join(meta_parts)
        + "\n\n<b>Варианты и цены:</b>\n"
        + ("\n".join(var_lines) if var_lines else "—")
        + f"\n\n🔗 <code>{html.escape(settings.SITE_URL)}/products/{p.id}</code>"
    )

    rows: list[list[InlineKeyboardButton]] = []
    if settings.is_public_site_url:
        rows.append([InlineKeyboardButton(text="🛒 Открыть на сайте", url=f"{settings.SITE_URL}/products/{p.id}")])
    rows.append([
        InlineKeyboardButton(text="⬅️ Назад к списку", callback_data=f"cat:{back_slug}:{back_page}"),
        InlineKeyboardButton(text="🛍 Каталог", callback_data="menu:catalog"),
    ])
    return text, InlineKeyboardMarkup(inline_keyboard=rows)


async def _build_search_results(query: str, lang: str) -> tuple[str, InlineKeyboardMarkup]:
    q = normalize_uzbek_text(query)
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Product)
            .options(selectinload(Product.variants))
            .where(Product.is_deleted.is_(False), Product.is_active.is_(True))
        )
        all_prods = list(res.scalars().all())

    matches: list[Product] = []
    for p in all_prods:
        hay = normalize_uzbek_text(
            " ".join([
                p.brand or "",
                p.slug or "",
                str(p.name.get("ru", "")),
                str(p.name.get("uz", "")),
                str(p.name.get("en", "")),
                str(p.description.get("ru", "")),
                str((p.attributes or {}).get("volume_number", "")),
            ])
        )
        if all(tok in hay for tok in q.split()):
            matches.append(p)

    if not matches:
        return (
            f"🔎 По запросу «<b>{html.escape(query)}</b>» ничего не найдено.\n"
            f"Попробуй <i>iPhone</i>, <i>PS5</i>, <i>MacBook</i>, <i>Jujutsu</i> или открой каталог ниже:",
            InlineKeyboardMarkup(
                inline_keyboard=[[InlineKeyboardButton(text="🛍 Открыть каталог", callback_data="menu:catalog")]]
            ),
        )

    matches = matches[:8]
    lines = []
    buttons: list[list[InlineKeyboardButton]] = []
    for idx, p in enumerate(matches, start=1):
        active_vars = [v for v in p.variants if v.is_active] or list(p.variants)
        min_price = min((v.price for v in active_vars), default=0)
        stock_total = sum(v.stock for v in active_vars)
        st_icon = "✅" if stock_total > 0 else "❌"
        name = html.escape(p.name.get(lang) or p.name.get("ru", ""))
        lines.append(f"{idx}. {st_icon} <b>{name}</b> — {format_uzs(min_price, lang)}")
        buttons.append([
            InlineKeyboardButton(
                text=f"{idx}. {(p.name.get(lang) or p.name.get('ru', ''))[:32]}",
                callback_data=f"prod:{p.id}:all:1",
            )
        ])
    buttons.append([InlineKeyboardButton(text="🛍 Весь каталог", callback_data="menu:catalog")])
    text = f"🔎 <b>Результаты поиска «{html.escape(query)}»</b> (показано {len(matches)}):\n\n" + "\n".join(lines)
    return text, InlineKeyboardMarkup(inline_keyboard=buttons)


async def _build_tech_text(lang: str) -> str:
    txt, _kb = await _build_category_page("tech", 1, lang)
    return txt


async def _build_manga_text(lang: str) -> str:
    txt, _kb = await _build_category_page("manga", 1, lang)
    return txt


async def _build_promos_text(lang: str) -> str:
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(PromoCode).where(PromoCode.is_active.is_(True)).order_by(PromoCode.id)
        )
        promos = list(res.scalars().all())
    header = {"ru": "🎟 <b>Активные новогодние промокоды:</b>\n\n", "uz": "🎟 <b>Faol Yangi yil promokodlari:</b>\n\n", "en": "🎟 <b>Active New Year Promo Codes:</b>\n\n"}[lang]
    if not promos:
        return header + {"ru": "Сейчас нет активных промокодов.", "uz": "Hozircha promokodlar yo‘q.", "en": "No active promo codes right now."}[lang]
    lines = []
    for pr in promos:
        desc = html.escape((pr.description or {}).get(lang) or (pr.description or {}).get("ru", ""))
        lines.append(f"• <code>{html.escape(pr.code)}</code> — {desc}")
    tip = {
        "ru": "\n\n💡 Нажми на код, чтобы скопировать, и вставь в корзине на сайте!",
        "uz": "\n\n💡 Nusxalash uchun kod ustiga bosing va savatda qo‘llang!",
        "en": "\n\n💡 Tap a code to copy and apply it in your cart!",
    }[lang]
    return header + "\n".join(lines) + tip


async def _build_orders_text(chat_id: int, lang: str) -> str:
    async with AsyncSessionLocal() as db:
        u_res = await db.execute(select(User).where(User.telegram_chat_id == chat_id))
        user = u_res.scalar_one_or_none()
        if not user:
            return {
                "ru": f"🔗 <b>Аккаунт ещё не привязан.</b>\n\n1. Открой сайт: <code>{html.escape(settings.SITE_URL)}/profile</code>\n2. Войди в аккаунт и нажми <b>«Привязать Telegram»</b>\n3. Перейди по созданной ссылке обратно в бота — и ты сразу будешь видеть все свои заказы и живые статусы!",
                "uz": f"🔗 <b>Hisob hali ulanmagan.</b>\n\n1. Saytni oching: <code>{html.escape(settings.SITE_URL)}/profile</code>\n2. Tizimga kiring va <b>«Telegramni ulash»</b> tugmasini bosing\n3. Havola orqali botga qayting!",
                "en": f"🔗 <b>Your account is not linked yet.</b>\n\n1. Open <code>{html.escape(settings.SITE_URL)}/profile</code>\n2. Sign in and click <b>Link Telegram</b>\n3. Open the generated deep-link back in this bot!",
            }[lang]
        o_res = await db.execute(
            select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(5)
        )
        orders = list(o_res.scalars().all())
    if not orders:
        return {"ru": "📦 У тебя пока нет заказов. Самое время порадовать себя подарком к Новому году! 🎄", "uz": "📦 Hozircha buyurtmalaringiz yo‘q.", "en": "📦 You have no orders yet. Treat yourself to a holiday gift! 🎄"}[lang]
    header = {"ru": "📦 <b>Твои последние заказы:</b>\n\n", "uz": "📦 <b>So‘nggi buyurtmalaringiz:</b>\n\n", "en": "📦 <b>Your recent orders:</b>\n\n"}[lang]
    lines = []
    for o in orders:
        st_lbl = STATUS_LABELS.get(lang, STATUS_LABELS["ru"]).get(o.status, o.status)
        lines.append(f"• <b>#{html.escape(o.order_number)}</b> — {st_lbl}\n  💰 {format_uzs(o.total, lang)}")
    return header + "\n".join(lines)


def _help_text(lang: str) -> str:
    if lang == "uz":
        return (
            "ℹ️ <b>Yordam va buyruqlar:</b>\n\n"
            "/start — Bosh menyu\n"
            "/catalog — Texnika va manga katalogi\n"
            "/promos — Promokodlar\n"
            "/orders — Mening buyurtmalarim\n"
            "/lang — Tilni almashtirish (RU / UZ / EN)\n"
            "/id — Telegram chat ID ni ko‘rish\n"
            "/admin — Admin panel (faqat adminlar)\n\n"
            "🎓 O‘quv loyihasi • bro.uz 2027"
        )
    if lang == "en":
        return (
            "ℹ️ <b>Help &amp; Commands:</b>\n\n"
            "/start — Main menu\n"
            "/catalog — Browse tech &amp; manga\n"
            "/promos — Active promo codes\n"
            "/orders — My orders\n"
            "/lang — Switch language (RU / UZ / EN)\n"
            "/id — Show your Telegram chat ID\n"
            "/admin — Admin panel (admins only)\n\n"
            "🎓 Educational project • bro.uz 2027"
        )
    return (
        "ℹ️ <b>Помощь и команды бота bro.uz:</b>\n\n"
        "/start — Главное меню и приветствие\n"
        "/catalog — Каталог техники и манги\n"
        "/promos — Активные промокоды\n"
        "/orders — Мои заказы и статусы\n"
        "/lang — Сменить язык (RU / UZ / EN)\n"
        "/id — Показать мой Telegram ID\n"
        "/admin — Панель администратора (для ID из <code>TELEGRAM_ADMIN_CHAT_IDS</code>)\n\n"
        "📞 Поддержка (демо): +998 (71) 200-00-27\n"
        "🎓 Учебный проект • New Year Edition 2027"
    )


def _lang_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="🇷🇺 Русский", callback_data="lang:ru"),
                InlineKeyboardButton(text="🇺🇿 O‘zbek", callback_data="lang:uz"),
                InlineKeyboardButton(text="🇬🇧 English", callback_data="lang:en"),
            ],
            [InlineKeyboardButton(text="⬅️", callback_data="menu:home")],
        ]
    )


async def _admin_summary_text_and_kb() -> tuple[str, InlineKeyboardMarkup]:
    async with AsyncSessionLocal() as db:
        total_orders = (await db.execute(select(func.count(Order.id)))).scalar_one()
        new_orders = (
            await db.execute(select(func.count(Order.id)).where(Order.status == OrderStatus.NEW.value))
        ).scalar_one()
        rev_res = await db.execute(
            select(func.coalesce(func.sum(Order.total), 0)).where(Order.status != OrderStatus.CANCELLED.value)
        )
        revenue = int(rev_res.scalar_one() or 0)
        products = (
            await db.execute(select(func.count(Product.id)).where(Product.is_deleted.is_(False)))
        ).scalar_one()
        users = (await db.execute(select(func.count(User.id)))).scalar_one()

    text = (
        f"🛠 <b>Админ-панель bro.uz</b>\n\n"
        f"💰 Выручка: <b>{format_uzs(revenue)}</b>\n"
        f"📦 Заказов всего: <b>{total_orders}</b> (новых: <b>{new_orders}</b>)\n"
        f"🛍 Товаров: <b>{products}</b>\n"
        f"👥 Пользователей: <b>{users}</b>"
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=f"🆕 Новые заказы ({new_orders})", callback_data="admin:pending")],
            [InlineKeyboardButton(text="🔄 Обновить", callback_data="admin:home")],
            [InlineKeyboardButton(text="⬅️ Главное меню", callback_data="menu:home")],
        ]
    )
    return text, kb


async def _safe_edit(cb: CallbackQuery, text: str, reply_markup: InlineKeyboardMarkup | None = None) -> None:
    if not cb.message:
        return
    try:
        await cb.message.edit_text(text, reply_markup=reply_markup)
    except TelegramBadRequest as exc:
        if "message is not modified" not in str(exc).lower():
            logger.warning("edit_text failed: %s", exc)


# ================== COMMAND HANDLERS ==================

@bot_router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject):
    chat_id = message.chat.id
    user, lang = await _get_user_and_lang(chat_id)

    # 1. Handle deep-link account binding: /start <token>
    token = (command.args or "").strip()
    if token:
        async with AsyncSessionLocal() as db:
            res = await db.execute(select(User).where(User.telegram_link_token == token))
            target = res.scalar_one_or_none()
            now = datetime.now(timezone.utc)
            if not target:
                await message.answer("❌ Ссылка привязки недействительна или уже использована. Запроси новую в профиле на сайте.")
                return
            exp = target.telegram_link_expires_at
            if exp and (exp if exp.tzinfo else exp.replace(tzinfo=timezone.utc)) < now:
                await message.answer("⌛ Срок действия ссылки истёк. Запроси новую в профиле на сайте.")
                return
            # Detach previous owner of this chat_id if re-linking in demo
            prev = await db.execute(select(User).where(User.telegram_chat_id == chat_id, User.id != target.id))
            for old_u in prev.scalars().all():
                old_u.telegram_chat_id = None
            target.telegram_chat_id = int(chat_id)
            target.telegram_link_token = None
            target.telegram_link_expires_at = None
            await db.commit()
            lang = target.language if target.language in ("ru", "uz", "en") else "ru"
            _chat_langs[chat_id] = lang
            user = target

        linked_msg = {
            "ru": f"✅ <b>Telegram успешно привязан к аккаунту {html.escape(user.full_name)}!</b>\nТеперь статусы всех заказов будут приходить прямо сюда.",
            "uz": f"✅ <b>Telegram {html.escape(user.full_name)} hisobiga muvaffaqiyatli ulandi!</b>",
            "en": f"✅ <b>Telegram linked to {html.escape(user.full_name)}!</b>\nYou will receive order updates right here.",
        }[lang]
        await message.answer(linked_msg, reply_markup=_reply_menu_kb(lang))
        await message.answer(
            _welcome_text(message.from_user.first_name if message.from_user else "", lang, linked=True),
            reply_markup=_main_inline_kb(lang, is_admin=chat_id in settings.telegram_admin_ids),
        )
        return

    # 2. Normal /start festive welcome
    await message.answer("🎄✨", reply_markup=_reply_menu_kb(lang))
    await message.answer(
        _welcome_text(message.from_user.first_name if message.from_user else "", lang, linked=user is not None),
        reply_markup=_main_inline_kb(lang, is_admin=chat_id in settings.telegram_admin_ids),
    )


@bot_router.message(Command("catalog"))
async def cmd_catalog(message: Message):
    _u, lang = await _get_user_and_lang(message.chat.id)
    text, kb = await _build_catalog_overview(lang)
    await message.answer(text, reply_markup=kb)


@bot_router.message(Command("promos"))
async def cmd_promos(message: Message):
    _u, lang = await _get_user_and_lang(message.chat.id)
    await message.answer(await _build_promos_text(lang), reply_markup=_back_home_kb(lang))


@bot_router.message(Command("orders"))
async def cmd_orders(message: Message):
    _u, lang = await _get_user_and_lang(message.chat.id)
    await message.answer(await _build_orders_text(message.chat.id, lang), reply_markup=_back_home_kb(lang))


@bot_router.message(Command("lang"))
async def cmd_lang(message: Message):
    await message.answer("🌐 <b>Выбери язык / Tilni tanlang / Choose language:</b>", reply_markup=_lang_kb())


@bot_router.message(Command("help"))
async def cmd_help(message: Message):
    _u, lang = await _get_user_and_lang(message.chat.id)
    await message.answer(_help_text(lang), reply_markup=_back_home_kb(lang))


@bot_router.message(Command("id"))
async def cmd_id(message: Message):
    uid = message.chat.id
    is_adm = uid in settings.telegram_admin_ids
    note = "✅ Ты уже в списке админов!" if is_adm else "💡 Чтобы получать карточки новых заказов и кнопки «Подтвердить» / «Отменить», добавь этот ID в <code>TELEGRAM_ADMIN_CHAT_IDS</code> в файле <code>.env</code> и перезапусти backend."
    await message.answer(f"🆔 Твой Telegram Chat ID: <code>{uid}</code>\n\n{note}")


@bot_router.message(Command("admin"))
async def cmd_admin(message: Message):
    uid = message.chat.id
    if uid not in settings.telegram_admin_ids:
        await message.answer(
            f"⛔ Доступ к админ-панели ограничен.\n"
            f"Твой Telegram ID: <code>{uid}</code>\n"
            f"Добавь его в <code>TELEGRAM_ADMIN_CHAT_IDS</code> в <code>.env</code> и перезапусти сервер."
        )
        return
    text, kb = await _admin_summary_text_and_kb()
    await message.answer(text, reply_markup=kb)


# Reply keyboard shortcuts (RU / UZ / EN)
@bot_router.message(F.text.in_({"🛍 Каталог", "🛍 Katalog", "🛍 Catalog"}))
async def rk_catalog(message: Message):
    await cmd_catalog(message)


@bot_router.message(F.text.in_({"🎟 Промокоды", "🎟 Promokodlar", "🎟 Promos"}))
async def rk_promos(message: Message):
    await cmd_promos(message)


@bot_router.message(F.text.in_({"📦 Мои заказы", "📦 Buyurtmalarim", "📦 My orders"}))
async def rk_orders(message: Message):
    await cmd_orders(message)


@bot_router.message(F.text.in_({"🌐 Язык", "🌐 Til", "🌐 Language"}))
async def rk_lang(message: Message):
    await cmd_lang(message)


@bot_router.message(F.text)
async def fallback_text(message: Message):
    _u, lang = await _get_user_and_lang(message.chat.id)
    query = (message.text or "").strip()
    if len(query) >= 2:
        text, kb = await _build_search_results(query, lang)
        await message.answer(text, reply_markup=kb)
        return
    text, kb = await _build_catalog_overview(lang)
    await message.answer(text, reply_markup=kb)


# ================== CALLBACK HANDLERS ==================

@bot_router.callback_query(F.data.startswith("menu:"))
async def cb_menu(cb: CallbackQuery):
    chat_id = cb.message.chat.id if cb.message else cb.from_user.id
    user, lang = await _get_user_and_lang(chat_id)
    action = (cb.data or "").split(":", 1)[1]
    await cb.answer()

    if action == "home":
        await _safe_edit(
            cb,
            _welcome_text(cb.from_user.first_name or "", lang, linked=user is not None),
            _main_inline_kb(lang, is_admin=chat_id in settings.telegram_admin_ids),
        )
    elif action == "catalog":
        text, kb = await _build_catalog_overview(lang)
        await _safe_edit(cb, text, kb)
    elif action == "tech":
        text, kb = await _build_category_page("tech", 1, lang)
        await _safe_edit(cb, text, kb)
    elif action == "manga":
        text, kb = await _build_category_page("manga", 1, lang)
        await _safe_edit(cb, text, kb)
    elif action == "promos":
        await _safe_edit(cb, await _build_promos_text(lang), _back_home_kb(lang))
    elif action == "orders":
        await _safe_edit(cb, await _build_orders_text(chat_id, lang), _back_home_kb(lang))
    elif action == "lang":
        await _safe_edit(cb, "🌐 <b>Выбери язык / Tilni tanlang / Choose language:</b>", _lang_kb())
    elif action == "help":
        await _safe_edit(cb, _help_text(lang), _back_home_kb(lang))


@bot_router.callback_query(F.data.startswith("cat:"))
async def cb_category(cb: CallbackQuery):
    chat_id = cb.message.chat.id if cb.message else cb.from_user.id
    _u, lang = await _get_user_and_lang(chat_id)
    parts = (cb.data or "").split(":")
    slug = parts[1] if len(parts) > 1 else "all"
    page = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 1
    await cb.answer()
    text, kb = await _build_category_page(slug, page, lang)
    await _safe_edit(cb, text, kb)


@bot_router.callback_query(F.data.startswith("prod:"))
async def cb_product(cb: CallbackQuery):
    chat_id = cb.message.chat.id if cb.message else cb.from_user.id
    _u, lang = await _get_user_and_lang(chat_id)
    parts = (cb.data or "").split(":")
    if len(parts) < 2 or not parts[1].isdigit():
        await cb.answer()
        return
    prod_id = int(parts[1])
    back_slug = parts[2] if len(parts) > 2 else "all"
    back_page = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else 1
    await cb.answer()
    text, kb = await _build_product_detail(prod_id, back_slug, back_page, lang)
    await _safe_edit(cb, text, kb)


@bot_router.callback_query(F.data == "noop")
async def cb_noop(cb: CallbackQuery):
    await cb.answer()


@bot_router.callback_query(F.data.startswith("lang:"))
async def cb_lang(cb: CallbackQuery):
    chat_id = cb.message.chat.id if cb.message else cb.from_user.id
    next_lang = (cb.data or "").split(":", 1)[1]
    if next_lang not in ("ru", "uz", "en"):
        await cb.answer()
        return
    _chat_langs[chat_id] = next_lang
    linked = False
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(User).where(User.telegram_chat_id == chat_id))
        u = res.scalar_one_or_none()
        if u:
            u.language = next_lang
            await db.commit()
            linked = True
    done_msg = {"ru": "Язык: Русский 🇷🇺", "uz": "Til: O‘zbek 🇺🇿", "en": "Language: English 🇬🇧"}[next_lang]
    await cb.answer(done_msg)
    await _safe_edit(
        cb,
        _welcome_text(cb.from_user.first_name or "", next_lang, linked=linked),
        _main_inline_kb(next_lang, is_admin=chat_id in settings.telegram_admin_ids),
    )


@bot_router.callback_query(F.data.startswith("admin:"))
async def cb_admin(cb: CallbackQuery):
    from_id = cb.from_user.id
    if from_id not in settings.telegram_admin_ids:
        await cb.answer("⛔ Нет прав администратора.", show_alert=True)
        return
    action = (cb.data or "").split(":", 1)[1]
    await cb.answer()

    if action == "home":
        text, kb = await _admin_summary_text_and_kb()
        await _safe_edit(cb, text, kb)
    elif action == "pending":
        async with AsyncSessionLocal() as db:
            res = await db.execute(
                select(Order)
                .options(
                    selectinload(Order.items),
                    selectinload(Order.status_history),
                    selectinload(Order.user),
                    selectinload(Order.payments),
                )
                .where(Order.status == OrderStatus.NEW.value)
                .order_by(Order.created_at.desc())
                .limit(5)
            )
            orders = list(res.scalars().all())
        if not orders:
            await cb.message.answer("✨ Новых неподтверждённых заказов сейчас нет!")
            return
        for o in orders:
            od = serialize_order(o).model_dump(mode="json")
            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [
                        InlineKeyboardButton(text="✅ Подтвердить", callback_data=f"order:confirm:{o.id}"),
                        InlineKeyboardButton(text="❌ Отменить", callback_data=f"order:cancel:{o.id}"),
                    ]
                ]
            )
            await cb.message.answer(build_order_card_html(od), reply_markup=kb)


@bot_router.callback_query(F.data.startswith("order:"))
async def cb_order_action(cb: CallbackQuery):
    from_id = cb.from_user.id
    if from_id not in settings.telegram_admin_ids:
        await cb.answer("⛔ Нет прав для управления заказами.", show_alert=True)
        return

    parts = (cb.data or "").split(":")
    if len(parts) != 3 or not parts[2].isdigit():
        await cb.answer("Неизвестная команда.")
        return

    action, order_id = parts[1], int(parts[2])
    target_status = OrderStatus.CONFIRMED.value if action == "confirm" else OrderStatus.CANCELLED.value

    async with AsyncSessionLocal() as db:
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
            await cb.answer(f"Заказ #{updated.order_number}: {label}")
            if cb.message:
                orig = html.escape(cb.message.text or f"Заказ #{updated.order_number}")
                await _safe_edit(cb, f"{orig}\n\n<b>Статус: {label}</b>", reply_markup=None)
        except AppError as exc:
            await cb.answer(f"ℹ️ {exc.message}", show_alert=True)


# ================== LIFECYCLE ==================

async def _configure_bot_profile(bot: Bot) -> None:
    try:
        await bot.set_my_commands(
            [
                BotCommand(command="start", description="Главное меню и приветствие"),
                BotCommand(command="catalog", description="Каталог техники и манги JJK"),
                BotCommand(command="promos", description="Активные новогодние промокоды"),
                BotCommand(command="orders", description="Мои заказы и статусы"),
                BotCommand(command="lang", description="Сменить язык (RU / UZ / EN)"),
                BotCommand(command="id", description="Показать мой Telegram ID"),
                BotCommand(command="admin", description="Админ-панель (для админов)"),
                BotCommand(command="help", description="Помощь"),
            ],
            scope=BotCommandScopeDefault(),
        )
        await bot.set_my_short_description(
            "bro.uz — техника, PlayStation 5 и все 31 том манги Jujutsu Kaisen (0–30). Живые статусы заказов!"
        )
        await bot.set_my_description(
            "🎄 Добро пожаловать в бот bro.uz (New Year Edition 2027)!\n\n"
            "• Флагманская техника: PlayStation 5, iPhone, MacBook, OLED TV\n"
            "• Оригинальная манга Jujutsu Kaisen: все 30 томов + Том 0 (0–30) с реальными обложками\n"
            "• Мгновенные статусы заказов и новогодние промокоды (NEWYEAR, ROCKBRO, JUJUTSU10)\n\n"
            "Нажми «Старт» ниже 👇"
        )
        # Ensure webhook is removed before polling
        await bot.delete_webhook(drop_pending_updates=False)
        me = await bot.get_me()
        logger.info("Telegram bot configured: @%s (id=%s)", me.username, me.id)
    except Exception as exc:
        logger.warning("Failed to configure Telegram bot metadata: %s", exc)


async def start_bot_polling() -> None:
    global _bot_instance, _dp_instance, _polling_task
    if not settings.TELEGRAM_BOT_TOKEN:
        logger.info("TELEGRAM_BOT_TOKEN empty; bot polling disabled.")
        return
    if settings.TELEGRAM_MODE != "polling":
        logger.info("TELEGRAM_MODE=%s; skipping polling startup.", settings.TELEGRAM_MODE)
        return
    if settings.ENV == "test":
        return

    _bot_instance = Bot(
        token=settings.TELEGRAM_BOT_TOKEN,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    _dp_instance = Dispatcher()
    _dp_instance.include_router(bot_router)

    await _configure_bot_profile(_bot_instance)

    async def _run() -> None:
        try:
            await _dp_instance.start_polling(
                _bot_instance,
                handle_signals=False,
                allowed_updates=["message", "callback_query"],
            )
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.error("Telegram polling stopped with error: %s", exc)

    _polling_task = asyncio.create_task(_run(), name="kori-telegram-polling")
    logger.info("Telegram bot polling started in background task.")


async def stop_bot_polling() -> None:
    global _bot_instance, _dp_instance, _polling_task
    if _dp_instance:
        try:
            await _dp_instance.stop_polling()
        except Exception:
            pass
    if _polling_task:
        _polling_task.cancel()
        try:
            await _polling_task
        except (asyncio.CancelledError, Exception):
            pass
        _polling_task = None
    if _bot_instance:
        try:
            await _bot_instance.session.close()
        except Exception:
            pass
        _bot_instance = None
    _dp_instance = None
