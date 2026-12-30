"""Idempotent seed script for KORI.UZ Marketplace (Real Photos Edition).

Seeds:
- 3 demo accounts (admin, manager, user)
- 2-level category tree (Tech + Manga: Jujutsu Kaisen 0-30, Box Sets, Popular Manga)
- 58 REAL-PHOTO products:
    * 24 real-photo Tech & Electronics (PlayStation 5, iPhone, MacBook, ASUS Zenbook,
      iPad Mini, Samsung Tab, AirPods Max, AirPods, HomePod Mini, Apple Watch, OLED TV,
      Nintendo Switch, Roborock, DeLonghi, Keyboard, etc.)
    * 31 Jujutsu Kaisen Volumes 0..30 (Vol 0 prequel + all 30 numbered volumes!)
    * 3 Jujutsu Kaisen Collector Box Sets & Fanbook
    (ONLY Jujutsu Kaisen manga — no other anime series!)
- 12 Hero Slides featuring 12 UNIQUE real Dwayne "The Rock" Johnson ("Скала") photos!
- 3 promo codes (NEWYEAR, ROCKBRO, JUJUTSU10)
- New Year global settings
- 30 days of historical orders for admin analytics charts
"""
import asyncio
from datetime import datetime, timedelta, timezone
import random

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal, Base, engine
from app.models import (
    Category,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    Payment,
    PaymentMethod,
    PaymentStatus,
    Product,
    ProductImage,
    ProductVariant,
    PromoCode,
    Review,
    SiteSetting,
    Slide,
    User,
    UserRole,
)
from app.services.order_service import DEFAULT_SETTINGS


async def get_or_create_user(db, email: str, phone: str, full_name: str, password: str, role: str, lang: str = "ru"):
    res = await db.execute(select(User).where(User.email == email))
    u = res.scalar_one_or_none()
    if u:
        return u
    u = User(
        email=email,
        phone=phone,
        full_name=full_name,
        password_hash=hash_password(password),
        role=role,
        is_active=True,
        language=lang,
    )
    db.add(u)
    await db.flush()
    return u


async def get_or_create_category(db, slug: str, name: dict, cat_type: str, parent_id=None, icon=None, sort_order=0):
    res = await db.execute(select(Category).where(Category.slug == slug))
    cat = res.scalar_one_or_none()
    if cat:
        return cat
    cat = Category(
        slug=slug,
        name=name,
        type=cat_type,
        parent_id=parent_id,
        icon=icon,
        sort_order=sort_order,
        is_active=True,
    )
    db.add(cat)
    await db.flush()
    return cat


async def seed_all() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        # 1. Users
        admin = await get_or_create_user(
            db, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PHONE, "Амир Каримов (Admin)", settings.SEED_ADMIN_PASSWORD, UserRole.ADMIN.value
        )
        await get_or_create_user(
            db, settings.SEED_MANAGER_EMAIL, settings.SEED_MANAGER_PHONE, "Дилноза Рахимова (Manager)", settings.SEED_MANAGER_PASSWORD, UserRole.MANAGER.value
        )
        demo_user = await get_or_create_user(
            db, settings.SEED_USER_EMAIL, settings.SEED_USER_PHONE, "Тимур Алиев", settings.SEED_USER_PASSWORD, UserRole.USER.value
        )

        # 2. Settings
        existing_cfg = await db.execute(select(SiteSetting).where(SiteSetting.key == "new_year"))
        if not existing_cfg.scalar_one_or_none():
            db.add(SiteSetting(key="new_year", value=dict(DEFAULT_SETTINGS)))

        # 3. Categories (2-level tree)
        cat_tech = await get_or_create_category(
            db, "tech", {"ru": "Техника и электроника", "uz": "Texnika va elektronika", "en": "Tech & Electronics"}, "tech", icon="Cpu", sort_order=1
        )
        cat_smartphones = await get_or_create_category(
            db, "smartphones", {"ru": "Смартфоны и гаджеты", "uz": "Smartfonlar va gadjetlar", "en": "Smartphones & Gadgets"}, "tech", parent_id=cat_tech.id, icon="Smartphone", sort_order=2
        )
        cat_laptops = await get_or_create_category(
            db, "laptops", {"ru": "Ноутбуки и ПК", "uz": "Noutbuklar va kompyuterlar", "en": "Laptops & PC"}, "tech", parent_id=cat_tech.id, icon="Laptop", sort_order=3
        )
        cat_gaming = await get_or_create_category(
            db, "gaming", {"ru": "Гейминг и консоли", "uz": "Geyming va konsollar", "en": "Gaming & Consoles"}, "tech", parent_id=cat_tech.id, icon="Gamepad2", sort_order=4
        )
        cat_tv_audio = await get_or_create_category(
            db, "tv-audio", {"ru": "ТВ и аудио", "uz": "TV va audio", "en": "TV & Audio"}, "tech", parent_id=cat_tech.id, icon="Headphones", sort_order=5
        )
        cat_appliances = await get_or_create_category(
            db, "appliances", {"ru": "Бытовая техника", "uz": "Maishiy texnika", "en": "Home Appliances"}, "tech", parent_id=cat_tech.id, icon="Home", sort_order=6
        )

        cat_manga = await get_or_create_category(
            db, "manga", {"ru": "Манга Jujutsu Kaisen", "uz": "Jujutsu Kaisen mangasi", "en": "Jujutsu Kaisen Manga"}, "manga", icon="BookOpen", sort_order=10
        )
        cat_jjk_vols = await get_or_create_category(
            db, "jjk-volumes", {"ru": "Тома 0–30", "uz": "0–30 jildlar", "en": "Volumes 0–30"}, "manga", parent_id=cat_manga.id, icon="BookMarked", sort_order=11
        )
        cat_jjk_sets = await get_or_create_category(
            db, "jjk-boxsets", {"ru": "Бокс-сеты и фанбук", "uz": "Boks-setlar va fanbuk", "en": "Box Sets & Fanbook"}, "manga", parent_id=cat_manga.id, icon="Package", sort_order=12
        )

        # 4. 24 Real-Photo Tech Products (ZERO SVG placeholders!)
        tech_specs = [
            # Smartphones & Gadgets (7)
            {
                "slug": "apple-iphone-13-pro",
                "cat": cat_smartphones.id,
                "brand": "Apple",
                "name": {"ru": "Смартфон Apple iPhone Pro Sierra Blue", "uz": "Apple iPhone Pro Sierra Blue smartfoni", "en": "Apple iPhone Pro Sierra Blue"},
                "desc": {"ru": "Дисплей Super Retina XDR 120 Гц, тройная камера Pro, защита Ceramic Shield и официальная гарантия.", "uz": "Super Retina XDR 120 Hz ekran, uchlik Pro kamera, rasmiy kafolat.", "en": "Super Retina XDR 120Hz ProMotion display, triple Pro camera, official warranty."},
                "attrs": {"display": "6.1\" OLED 120Hz", "camera": "Triple 12MP Pro", "ram": "6 GB", "chip": "Apple Bionic Pro"},
                "badges": ["new_year_sale", "hit", "original", "installment_0"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/iphone-13-pro.webp",
                "variants": [
                    ("IP-PRO-256-SB", "256 GB / Sierra Blue", {"storage": "256 GB", "color": "Sierra Blue"}, 12490000, 13990000, 14),
                    ("IP-PRO-512-SB", "512 GB / Sierra Blue", {"storage": "512 GB", "color": "Sierra Blue"}, 14490000, 15990000, 7),
                ],
            },
            {
                "slug": "oppo-f19-pro-plus-5g",
                "cat": cat_smartphones.id,
                "brand": "OPPO",
                "name": {"ru": "Смартфон OPPO F19 Pro+ 5G", "uz": "OPPO F19 Pro+ 5G smartfoni", "en": "OPPO F19 Pro+ 5G Smartphone"},
                "desc": {"ru": "Стильный 5G смартфон с быстрой зарядкой 50 Вт, AMOLED экраном и камерой 48 Мп.", "uz": "50W tezkor zaryadlash, AMOLED ekran va 48 MP kamerali 5G smartfon.", "en": "Sleek 5G smartphone with 50W Flash Charge, vivid AMOLED screen, and 48MP AI camera."},
                "attrs": {"display": "6.43\" AMOLED", "camera": "48 MP Quad", "ram": "8 GB", "battery": "4310 mAh"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/oppo-phone.webp",
                "variants": [("OPPO-F19P-128", "8/128 GB / Space Silver", {"storage": "128 GB"}, 3490000, 3990000, 18)],
            },
            {
                "slug": "vivo-x21-flagship",
                "cat": cat_smartphones.id,
                "brand": "Vivo",
                "name": {"ru": "Смартфон Vivo X Series AMOLED", "uz": "Vivo X Series AMOLED smartfoni", "en": "Vivo X Series AMOLED Smartphone"},
                "desc": {"ru": "Тонкий стеклянный корпус, сканер отпечатков в экране и сочный Super AMOLED дисплей.", "uz": "Yupqa shisha korpus va yorqin Super AMOLED displey.", "en": "Slim glass body, in-display fingerprint reader, and vibrant Super AMOLED display."},
                "attrs": {"display": "6.28\" AMOLED", "ram": "6 GB", "storage": "128 GB", "battery": "3200 mAh"},
                "badges": ["original", "gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/vivo-phone.webp",
                "variants": [("VIVO-X21-128", "6/128 GB / Obsidian Black", {"storage": "128 GB"}, 2990000, 3490000, 16)],
            },
            {
                "slug": "realme-xt-64mp",
                "cat": cat_smartphones.id,
                "brand": "Realme",
                "name": {"ru": "Смартфон Realme XT 64MP Quad", "uz": "Realme XT 64MP smartfoni", "en": "Realme XT 64MP Quad Camera"},
                "desc": {"ru": "Яркая 64 Мп камера, градиентный корпус и отличная автономность на весь день.", "uz": "64 MP kamera, zamonaviy korpus va uzoq ishlovchi batareya.", "en": "Crisp 64MP quad camera, pearl-gradient glass design, and all-day battery."},
                "attrs": {"display": "6.4\" Super AMOLED", "camera": "64 MP", "ram": "8 GB", "storage": "128 GB"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/realme-phone.webp",
                "variants": [("RM-XT-128", "8/128 GB / Pearl White", {"storage": "128 GB"}, 2690000, 3190000, 22)],
            },
            {
                "slug": "apple-watch-gold-series",
                "cat": cat_smartphones.id,
                "brand": "Apple",
                "name": {"ru": "Смарт-часы Apple Watch Gold Edition", "uz": "Apple Watch Gold Edition soati", "en": "Apple Watch Gold Edition"},
                "desc": {"ru": "Элегантные золотистые часы для фитнеса, уведомлений и контроля здоровья каждый день.", "uz": "Fitnes, bildirishnomalar va salomatlik nazorati uchun nafis soat.", "en": "Refined gold aluminum smartwatch for fitness tracking, calls, and wellness."},
                "attrs": {"case": "44mm Gold", "waterproof": "50m", "ecg": "Yes"},
                "badges": ["hit", "gift_wrap", "new_year_sale"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/watch-gold.webp",
                "variants": [("AWG-44", "44mm / Gold Milanese", {"size": "44mm"}, 4290000, 4990000, 12)],
            },
            {
                "slug": "samsung-galaxy-s10-prism",
                "cat": cat_smartphones.id,
                "brand": "Samsung",
                "name": {"ru": "Смартфон Samsung Galaxy S10 Prism Black", "uz": "Samsung Galaxy S10 Prism Black smartfoni", "en": "Samsung Galaxy S10 Prism Black"},
                "desc": {"ru": "Яркий Dynamic AMOLED экран, тройная камера с ультрашириком и защита от воды IP68.", "uz": "Dynamic AMOLED ekran, uchlik kamera va IP68 suvdan himoya.", "en": "Dynamic AMOLED display, triple camera system, and IP68 water resistance."},
                "attrs": {"display": "6.1\" Dynamic AMOLED", "camera": "Triple 16MP", "ram": "8 GB", "storage": "128 GB"},
                "badges": ["new_year_sale", "original", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/samsung-s10.webp",
                "variants": [("SM-S10-128", "8/128 GB / Prism Black", {"storage": "128 GB"}, 4490000, 5190000, 10)],
            },
            {
                "slug": "ipad-mini-starlight",
                "cat": cat_smartphones.id,
                "brand": "Apple",
                "name": {"ru": "Планшет Apple iPad Mini Starlight", "uz": "Apple iPad Mini Starlight plansheti", "en": "Apple iPad Mini Starlight"},
                "desc": {"ru": "Идеальный компактный планшет для чтения манги Jujutsu Kaisen, заметок, игр и фильмов.", "uz": "Jujutsu Kaisen mangasini o‘qish, o‘yin va kino uchun ideal ixcham planshet.", "en": "Ultra-portable tablet ideal for reading Jujutsu Kaisen manga, gaming, and sketching."},
                "attrs": {"display": "8.3\" Liquid Retina", "storage": "256 GB", "chip": "A-Series Bionic"},
                "badges": ["hit", "installment_0", "original"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/ipad-mini.webp",
                "variants": [("IPADM-64", "64 GB / Wi-Fi / Starlight", {"storage": "64 GB"}, 5890000, 6490000, 11), ("IPADM-256", "256 GB / Wi-Fi / Starlight", {"storage": "256 GB"}, 7490000, None, 5)],
            },
            {
                "slug": "samsung-galaxy-tab-s8-plus",
                "cat": cat_smartphones.id,
                "brand": "Samsung",
                "name": {"ru": "Планшет Samsung Galaxy Tab S8+ AMOLED", "uz": "Samsung Galaxy Tab S8+ plansheti", "en": "Samsung Galaxy Tab S8+ AMOLED"},
                "desc": {"ru": "Огромный 12.4\" Super AMOLED экран 120 Гц, флагманский чип и мощные динамики.", "uz": "Katta 12.4\" Super AMOLED 120 Hz ekran va kuchli karnaylar.", "en": "Stunning 12.4\" 120Hz Super AMOLED display, flagship chip, and quad speakers."},
                "attrs": {"display": "12.4\" AMOLED 120Hz", "ram": "8 GB", "storage": "256 GB"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/samsung-tab.webp",
                "variants": [("SM-TS8P-256", "8/256 GB / Graphite", {"storage": "256 GB"}, 9690000, 10890000, 8)],
            },

            # Laptops & PC (5)
            {
                "slug": "apple-macbook-pro-14-space-grey",
                "cat": cat_laptops.id,
                "brand": "Apple",
                "name": {"ru": "Ноутбук Apple MacBook Pro 14\" Space Grey", "uz": "Apple MacBook Pro 14\" Space Grey noutbuki", "en": "Apple MacBook Pro 14\" Space Grey"},
                "desc": {"ru": "Профессиональный дисплей Liquid Retina XDR, невероятная автономность и мощь для кода и видео.", "uz": "Liquid Retina XDR ekran, dasturlash va montaj uchun ulkan quvvat.", "en": "Liquid Retina XDR display, whisper-quiet thermals, and pro-grade speed for creators."},
                "attrs": {"display": "14.2\" XDR 120Hz", "ram": "16 GB Unified", "storage": "512 GB SSD", "battery": "18h"},
                "badges": ["hit", "new_year_sale", "installment_0", "original"],
                "warranty": 24,
                "featured": True,
                "img": "/images/tech/macbook-pro.webp",
                "variants": [
                    ("MBP14-512", "16 GB / 512 GB SSD", {"storage": "512 GB"}, 19990000, 21990000, 10),
                    ("MBP14-1TB", "16 GB / 1 TB SSD", {"storage": "1 TB"}, 22990000, 24990000, 4),
                ],
            },
            {
                "slug": "asus-zenbook-pro-duo",
                "cat": cat_laptops.id,
                "brand": "ASUS",
                "name": {"ru": "Ноутбук ASUS Zenbook Pro Duo Dual-Screen", "uz": "ASUS Zenbook Pro Duo noutbuki", "en": "ASUS Zenbook Pro Duo Dual-Screen"},
                "desc": {"ru": "Два 4K OLED экрана! Футуристичный ноутбук для дизайнеров, стримеров и многозадачности.", "uz": "Ikki 4K OLED ekranli kelajak noutbuki!", "en": "Futuristic dual-screen OLED powerhouse built for multitasking and creative studios."},
                "attrs": {"display": "Dual OLED 4K", "ram": "32 GB", "storage": "1 TB SSD", "gpu": "RTX Studio"},
                "badges": ["new_year_sale", "original", "installment_0"],
                "warranty": 24,
                "featured": True,
                "img": "/images/tech/asus-zenbook.webp",
                "variants": [("AZ-DUO-1TB", "32 GB / 1 TB SSD", {"storage": "1 TB"}, 18990000, 20990000, 5)],
            },
            {
                "slug": "dell-xps-13-9300",
                "cat": cat_laptops.id,
                "brand": "Dell",
                "name": {"ru": "Ультрабук Dell XPS 13 InfinityEdge", "uz": "Dell XPS 13 InfinityEdge ultrabuki", "en": "Dell XPS 13 InfinityEdge Ultrabook"},
                "desc": {"ru": "Безрамочный дисплей, премиальный алюминий и углеродное волокно, вес всего 1.2 кг.", "uz": "Ramkasiz ekran, alyuminiy va karbon korpus, og‘irligi atigi 1.2 kg.", "en": "Borderless InfinityEdge display, CNC aluminum chassis, and featherweight portability."},
                "attrs": {"display": "13.4\" FHD+", "ram": "16 GB", "storage": "512 GB SSD", "weight": "1.2 kg"},
                "badges": ["installment_0", "original"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech/dell-xps.webp",
                "variants": [("DXPS13-512", "16 GB / 512 GB SSD", {"storage": "512 GB"}, 13490000, 14890000, 8)],
            },
            {
                "slug": "huawei-matebook-x-pro",
                "cat": cat_laptops.id,
                "brand": "Huawei",
                "name": {"ru": "Ультрабук Huawei MateBook X Pro 3K", "uz": "Huawei MateBook X Pro 3K ultrabuki", "en": "Huawei MateBook X Pro 3K"},
                "desc": {"ru": "Сенсорный 3K дисплей 3:2 — идеально для работы с кодом, документами и учёбы.", "uz": "Sensor 3K 3:2 ekran — dasturlash va o‘qish uchun juda qulay.", "en": "Crisp 3:2 touchscreen ultrabook designed for coding, study, and travel."},
                "attrs": {"display": "13.9\" 3K Touch", "ram": "16 GB", "storage": "512 GB SSD"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech/huawei-matebook.webp",
                "variants": [("HMB-XP-512", "16 GB / 512 GB SSD", {"storage": "512 GB"}, 11990000, 13490000, 11)],
            },
            {
                "slug": "obsidian-rog-gaming-16",
                "cat": cat_laptops.id,
                "brand": "ROG",
                "name": {"ru": "Игровой ноутбук ROG Gaming RTX 4070 16\"", "uz": "ROG Gaming RTX 4070 16\" o‘yin noutbuki", "en": "ROG Gaming RTX 4070 16\" Laptop"},
                "desc": {"ru": "Максимум FPS в AAA-играх: 240 Гц дисплей, RGB подсветка и мощная система охлаждения.", "uz": "Zamonaviy o‘yinlarda maksimal FPS: 240 Hz ekran va kuchli sovutish.", "en": "Pure FPS monster with RTX 4070 graphics, 240Hz screen, and crisp blue RGB keyboard."},
                "attrs": {"display": "16\" QHD+ 240Hz", "gpu": "RTX 4070 8GB", "ram": "32 GB DDR5", "storage": "1 TB SSD"},
                "badges": ["new_year_sale", "hit", "installment_0"],
                "warranty": 24,
                "featured": True,
                "img": "/images/tech-laptop-gaming.jpg",
                "variants": [("ROG-G16-4070", "RTX 4070 / 32GB / 1TB", {"gpu": "RTX 4070"}, 20490000, 22990000, 6)],
            },

            {
                "slug": "lenovo-yoga-920-2in1",
                "cat": cat_laptops.id,
                "brand": "Lenovo",
                "name": {"ru": "Ноутбук-трансформер Lenovo Yoga 920", "uz": "Lenovo Yoga 920 transformer noutbuki", "en": "Lenovo Yoga 920 2-in-1 Laptop"},
                "desc": {"ru": "Поворотный шарнир 360°, сенсорный экран и тонкий металлический корпус для учёбы и работы.", "uz": "360° aylanuvchi ekran va yupqa metall korpus.", "en": "360° hinge convertible ultrabook with sleek aluminum finish."},
                "attrs": {"display": "13.9\" Touch IPS", "ram": "16 GB", "storage": "512 GB SSD"},
                "badges": ["installment_0", "original"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech/lenovo-yoga.webp",
                "variants": [("LY920-512", "16 GB / 512 GB SSD / Silver", {"storage": "512 GB"}, 10490000, 11890000, 9)],
            },
            {
                "slug": "koribook-air-pro-14",
                "cat": cat_laptops.id,
                "brand": "KoriBook",
                "name": {"ru": "Ультрабук KoriBook Air Pro 14 Aurora", "uz": "KoriBook Air Pro 14 Aurora ultrabuki", "en": "KoriBook Air Pro 14 Aurora"},
                "desc": {"ru": "Фирменный алюминиевый ультрабук с 2.8K экраном и тихим охлаждением.", "uz": "Alyuminiy korpusli 2.8K ekranli ultrabuk.", "en": "Sleek aluminum ultrabook with vivid 2.8K screen and silent cooling."},
                "attrs": {"display": "14\" 2.8K", "ram": "16 GB", "storage": "512 GB SSD"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech-laptop-pro.jpg",
                "variants": [("KB-AP14", "16 GB / 512 GB SSD", {"storage": "512 GB"}, 12990000, 14490000, 7)],
            },

            # Gaming & Accessories (4)
            {
                "slug": "sony-playstation-5-disc",
                "cat": cat_gaming.id,
                "brand": "Sony",
                "name": {"ru": "Игровая консоль Sony PlayStation 5 + DualSense", "uz": "Sony PlayStation 5 + DualSense o‘yin konsoli", "en": "Sony PlayStation 5 + DualSense Console"},
                "desc": {"ru": "Легендарная PS5 с дисководом Ultra HD Blu-ray, молниеносным SSD и оригинальным геймпадом DualSense в комплекте!", "uz": "Afsonaviy PS5 konsoli, Ultra HD diskovod va original DualSense geympadi bilan!", "en": "Iconic Sony PlayStation 5 Disc Edition with lightning-fast NVMe SSD and DualSense wireless controller."},
                "attrs": {"storage": "825 GB / 1 TB SSD", "resolution": "4K 120Hz HDR", "controller": "DualSense Included"},
                "badges": ["hit", "new_year_sale", "gift_wrap", "original"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/ps5-studio.jpg",
                "variants": [
                    ("PS5-DISC-EU", "Disc Edition (EU) / DualSense", {"edition": "Disc"}, 7490000, 8290000, 15),
                    ("PS5-BUNDLE-2PAD", "Disc + 2-й геймпад DualSense", {"edition": "2x Pad Bundle"}, 8390000, 9290000, 4),
                ],
            },
            {
                "slug": "nintendo-switch-oled",
                "cat": cat_gaming.id,
                "brand": "Nintendo",
                "name": {"ru": "Портативная консоль Nintendo Switch OLED", "uz": "Nintendo Switch OLED konsoli", "en": "Nintendo Switch OLED Console"},
                "desc": {"ru": "Яркий 7\" OLED дисплей, док-станция с LAN-портом и фирменные Joy-Con контроллеры.", "uz": "Yorqin 7\" OLED ekran va Joy-Con kontrollerlari.", "en": "Vibrant 7\" OLED handheld gaming console with TV dock and detachable Joy-Con controllers."},
                "attrs": {"display": "7\" OLED", "storage": "64 GB", "mode": "Handheld / Docked"},
                "badges": ["gift_wrap", "new_year_sale", "original"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/nintendo-switch.jpg",
                "variants": [("NSW-OLED-RB", "Neon Red/Blue Joy-Con", {"color": "Red/Blue"}, 4190000, 4790000, 10)],
            },
            {
                "slug": "apple-magsafe-battery",
                "cat": cat_gaming.id,
                "brand": "Apple",
                "name": {"ru": "Внешний аккумулятор Apple MagSafe Battery", "uz": "Apple MagSafe Battery tashqi batareyasi", "en": "Apple MagSafe Battery Pack"},
                "desc": {"ru": "Компактная магнитная беспроводная зарядка — идеальный новогодний подарок на каждый день.", "uz": "Ixcham magnitli simsiz quvvatlagich.", "en": "Compact snap-on magnetic wireless battery pack."},
                "attrs": {"type": "MagSafe Qi", "color": "White"},
                "badges": ["gift_wrap", "original"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/magsafe-pack.webp",
                "variants": [("MS-BAT-WHT", "White / MagSafe", {"color": "White"}, 1190000, 1390000, 20)],
            },
            {
                "slug": "wireless-airpower-pad",
                "cat": cat_gaming.id,
                "brand": "Apple",
                "name": {"ru": "Беспроводная зарядная станция AirPower Pad", "uz": "AirPower simsiz quvvatlash stansiyasi", "en": "AirPower Wireless Charging Pad"},
                "desc": {"ru": "Минималистичная быстрая Qi-зарядка для смартфона и наушников на рабочем столе.", "uz": "Smartfon va quloqchinlar uchun tezkor simsiz Qi zaryadlovchi.", "en": "Minimalist fast Qi wireless charging pad for phones and earbuds."},
                "attrs": {"power": "15W Fast Qi", "color": "Frost White"},
                "badges": ["gift_wrap", "new_year_sale"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/airpower.webp",
                "variants": [("APW-15W", "15W / White", {"power": "15W"}, 890000, 1090000, 24)],
            },

            # Audio & Smart Speakers (5)
            {
                "slug": "apple-airpods-max-silver",
                "cat": cat_tv_audio.id,
                "brand": "Apple",
                "name": {"ru": "Наушники Apple AirPods Max Silver", "uz": "Apple AirPods Max Silver quloqchinlari", "en": "Apple AirPods Max Silver"},
                "desc": {"ru": "Премиальный алюминиевый корпус, эталонное шумоподавление ANC и пространственное аудио.", "uz": "Alyuminiy korpus, kuchli ANC shovqin bostirish va fazoviy audio.", "en": "Precision aluminum over-ear headphones with studio ANC and Spatial Audio."},
                "attrs": {"anc": "Pro Active Noise Cancel", "battery": "20h", "material": "Anodized Aluminum"},
                "badges": ["hit", "gift_wrap", "original"],
                "warranty": 12,
                "featured": True,
                "img": "/images/tech/airpods-max.webp",
                "variants": [("APM-SLV", "Silver", {"color": "Silver"}, 7290000, 8190000, 9)],
            },
            {
                "slug": "apple-airpods-pro-wireless",
                "cat": cat_tv_audio.id,
                "brand": "Apple",
                "name": {"ru": "Наушники Apple AirPods Wireless Case", "uz": "Apple AirPods simsiz quloqchinlari", "en": "Apple AirPods Wireless"},
                "desc": {"ru": "Мгновенное подключение, чистый звук, удобный зарядный кейс на целый день.", "uz": "Bir zumda ulanish, tiniq ovoz va qulay quvvatlash g‘ilofi.", "en": "Effortless instant pairing, crisp stereo audio, and all-day charging case."},
                "attrs": {"battery": "24h with case", "connection": "Bluetooth 5.3"},
                "badges": ["gift_wrap", "hit"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/airpods.webp",
                "variants": [("AP-WHT", "Snow White", {"color": "White"}, 2190000, 2590000, 25)],
            },
            {
                "slug": "beats-flex-wireless",
                "cat": cat_tv_audio.id,
                "brand": "Beats",
                "name": {"ru": "Наушники Beats Flex Wireless Yuzu", "uz": "Beats Flex Wireless quloqchinlari", "en": "Beats Flex Wireless Earphones"},
                "desc": {"ru": "Яркий фирменный звук Beats, до 12 часов работы и удобные магнитные вкладыши.", "uz": "12 soatgacha ishlash va qulay magnitli quloqchinlar.", "en": "Signature Beats sound, 12-hour battery, and magnetic earbuds."},
                "attrs": {"battery": "12h", "connection": "Bluetooth Class 1"},
                "badges": ["gift_wrap", "new_year_sale"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/beats-flex.webp",
                "variants": [("BF-YUZU", "Yuzu Yellow", {"color": "Yellow"}, 890000, 1090000, 22)],
            },
            {
                "slug": "apple-homepod-mini-grey",
                "cat": cat_tv_audio.id,
                "brand": "Apple",
                "name": {"ru": "Умная колонка HomePod Mini Space Grey", "uz": "HomePod Mini Space Grey karnayi", "en": "HomePod Mini Space Grey"},
                "desc": {"ru": "Объёмный звук 360° в компактном корпусе, идеальна для рабочего стола и зимнего уюта.", "uz": "360° hajmli ovoz — ish stoli va qishki shinamlik uchun.", "en": "Rich 360° room-filling audio in a sleek compact smart speaker."},
                "attrs": {"sound": "360° Spatial", "assistant": "Smart Voice"},
                "badges": ["gift_wrap", "original"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/homepod-mini.webp",
                "variants": [("HPM-GRY", "Space Grey", {"color": "Grey"}, 1490000, 1790000, 14)],
            },
            {
                "slug": "amazon-echo-plus-speaker",
                "cat": cat_tv_audio.id,
                "brand": "Amazon",
                "name": {"ru": "Умная колонка Echo Plus Dolby 360°", "uz": "Echo Plus Dolby 360° aqlli karnayi", "en": "Echo Plus Dolby 360° Smart Speaker"},
                "desc": {"ru": "Насыщенный звук 360° с глубоким басом и встроенным хабом умного дома.", "uz": "Chuqur bass va aqlli uy markaziga ega 360° karnay.", "en": "Room-filling Dolby 360° sound with built-in smart home hub."},
                "attrs": {"sound": "360° Dolby", "hub": "Zigbee built-in"},
                "badges": ["original", "gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/echo-plus.webp",
                "variants": [("ECHO-P-GRY", "Heather Gray", {"color": "Gray"}, 1690000, 1990000, 15)],
            },

            # Home Appliances (2)
            {
                "slug": "roborock-s8-ultra-vacuum",
                "cat": cat_appliances.id,
                "brand": "Roborock",
                "name": {"ru": "Робот-пылесос Roborock S8 Ultra Station", "uz": "Roborock S8 Ultra robot-changyutgichi", "en": "Roborock S8 Ultra Robot Vacuum"},
                "desc": {"ru": "Лидар-навигация 3D, влажная и сухая уборка 6000 Па, база самоочистки в комплекте.", "uz": "3D Lidar navigatsiya, 6000 Pa quruq va nam tozalash.", "en": "3D LiDAR navigation, 6000Pa suction, mopping, and auto-empty dock."},
                "attrs": {"suction": "6000 Pa", "navigation": "LiDAR 3D", "station": "Auto-empty"},
                "badges": ["hit", "new_year_sale", "installment_0"],
                "warranty": 24,
                "featured": True,
                "img": "/images/tech-vacuum.jpg",
                "variants": [("RR-S8-WHT", "White / Midnight Station", {"color": "White"}, 5490000, 6290000, 12)],
            },
            {
                "slug": "kori-induction-stove-4z",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Индукционная варочная панель KoriHome 4-Zone", "uz": "KoriHome 4-zonali induksion plita", "en": "KoriHome 4-Zone Electric Induction Stove"},
                "desc": {"ru": "Четыре мощные конфорки, стеклокерамика, плавная регулировка нагрева и защита от детей.", "uz": "4 ta kuchli konforka, shisha-keramika va bolalardan himoya.", "en": "Four-zone glass-ceramic electric induction cooktop with precision dials."},
                "attrs": {"zones": "4 Zones", "surface": "Black Glass-Ceramic", "power": "6400 W"},
                "badges": ["new_year_sale", "installment_0", "original"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech/electric-stove.webp",
                "variants": [("KH-STOVE-4Z", "Obsidian Black / 60cm", {"size": "60cm"}, 3690000, 4290000, 8)],
            },
            {
                "slug": "kori-microwave-oven-25l",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Микроволновая печь KoriHome Solo 25L White", "uz": "KoriHome Solo 25L mikroto‘lqinli pech", "en": "KoriHome Solo 25L Microwave Oven"},
                "desc": {"ru": "Компактная СВЧ-печь 25 литров с функцией быстрой разморозки и лёгкой очисткой камеры.", "uz": "25 litr hajmli ixcham mikroto‘lqinli pech, tezkor eritish funksiyasi.", "en": "Clean 25L solo microwave oven with rapid defrost and easy-clean interior."},
                "attrs": {"volume": "25 L", "power": "900 W", "color": "Snow White"},
                "badges": ["gift_wrap", "installment_0"],
                "warranty": 24,
                "featured": False,
                "img": "/images/tech/microwave-oven.webp",
                "variants": [("KH-MW-25W", "25 L / Snow White", {"color": "White"}, 1290000, 1490000, 15)],
            },
            {
                "slug": "kori-power-blender-pro",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Стационарный блендер KoriHome Power 1500ml", "uz": "KoriHome Power 1500ml blender", "en": "KoriHome Power Glass Blender 1.5L"},
                "desc": {"ru": "Стеклянная чаша 1.5 л, стальной корпус и ножи из нержавейки для смузи, льда и коктейлей.", "uz": "1.5 l shisha idish, muz maydalash va smuzi uchun kuchli blender.", "en": "1.5L glass pitcher countertop blender with brushed steel base for smoothies and ice."},
                "attrs": {"volume": "1.5 L Glass", "power": "1000 W", "speeds": "2 + Pulse"},
                "badges": ["new_year_sale", "gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/boxed-blender.webp",
                "variants": [("KH-BLD-15", "Steel / 1500 ml", {"volume": "1.5 L"}, 790000, 950000, 19)],
            },
            {
                "slug": "kori-hand-blender-red",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Погружной блендер KoriHome Hand Pro Red", "uz": "KoriHome Hand Pro qo‘l blenderi", "en": "KoriHome Hand Immersion Blender"},
                "desc": {"ru": "Эргономичный металлический погружной блендер — крем-супы, соусы и коктейли за секунды.", "uz": "Krem-sho‘rva va souslar uchun qulay metall blender.", "en": "Ergonomic stainless-steel immersion hand blender in festive crimson finish."},
                "attrs": {"power": "800 W", "material": "Steel + ABS", "color": "Crimson Red"},
                "badges": ["gift_wrap", "hit"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/hand-blender.webp",
                "variants": [("KH-HB-RED", "Crimson Red / 800W", {"color": "Red"}, 440000, 560000, 24)],
            },
            {
                "slug": "kori-steel-thermo-pot",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Кастрюля индукционная KoriHome Steel 5L", "uz": "KoriHome Steel 5L induksion qozon", "en": "KoriHome Stainless Steel Pot 5L"},
                "desc": {"ru": "Нержавеющая сталь 304, многослойное капсульное дно и стеклянная крышка с клапаном.", "uz": "304 zanglamaydigan po‘lat va shisha qopqoq.", "en": "304 stainless-steel cooking pot with induction base and tempered glass lid."},
                "attrs": {"volume": "5 L", "material": "Steel 304", "induction": "Compatible"},
                "badges": ["original", "gift_wrap"],
                "warranty": 36,
                "featured": False,
                "img": "/images/tech/kitchen-kettle-pot.webp",
                "variants": [("KH-POT-5L", "5 L / Silver Steel", {"volume": "5 L"}, 380000, 460000, 30)],
            },
            {
                "slug": "kori-citrus-squeezer",
                "cat": cat_appliances.id,
                "brand": "KoriHome",
                "name": {"ru": "Пресс для цитрусовых KoriHome Fresh Press", "uz": "KoriHome Fresh Press sharbat siqgich", "en": "KoriHome Fresh Citrus Squeezer"},
                "desc": {"ru": "Свежий апельсиновый или лимонный сок каждое зимнее утро за 20 секунд.", "uz": "Har tong 20 soniyada yangi siqilgan apelsin sharbati!", "en": "Fresh orange and lemon juice in seconds every winter morning."},
                "attrs": {"material": "Food-grade BPA-free", "color": "Citrus Yellow"},
                "badges": ["gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/citrus-squeezer.webp",
                "variants": [("KH-CIT-YLW", "Yellow", {"color": "Yellow"}, 190000, 250000, 40)],
            },

            # Extra Smartphones (8 more unique studio shots!)
            {
                "slug": "apple-iphone-x-classic",
                "cat": cat_smartphones.id,
                "brand": "Apple",
                "name": {"ru": "Смартфон Apple iPhone X 256GB Space Gray", "uz": "Apple iPhone X 256GB Space Gray", "en": "Apple iPhone X 256GB Space Gray"},
                "desc": {"ru": "Легендарный OLED дисплей Super Retina, Face ID и корпус из хирургической стали.", "uz": "Super Retina OLED ekran, Face ID va po‘lat korpus.", "en": "Iconic Super Retina OLED screen, Face ID, and stainless-steel frame."},
                "attrs": {"display": "5.8\" OLED", "storage": "256 GB", "security": "Face ID"},
                "badges": ["new_year_sale", "original"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/iphone-x.webp",
                "variants": [("IPX-256-SG", "256 GB / Space Gray", {"storage": "256 GB"}, 3990000, 4590000, 9)],
            },
            {
                "slug": "samsung-galaxy-s8-midnight",
                "cat": cat_smartphones.id,
                "brand": "Samsung",
                "name": {"ru": "Смартфон Samsung Galaxy S8 Infinity Display", "uz": "Samsung Galaxy S8 Infinity Display", "en": "Samsung Galaxy S8 Infinity Display"},
                "desc": {"ru": "Изогнутый Super AMOLED экран, защита от воды IP68 и компактная эргономика.", "uz": "Egri Super AMOLED ekran va IP68 himoya.", "en": "Curved Infinity Super AMOLED screen with IP68 water resistance."},
                "attrs": {"display": "5.8\" AMOLED", "storage": "64 GB", "waterproof": "IP68"},
                "badges": ["installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/samsung-s8.webp",
                "variants": [("SM-S8-64", "64 GB / Midnight Black", {"storage": "64 GB"}, 2190000, 2590000, 14)],
            },
            {
                "slug": "oppo-a57-black",
                "cat": cat_smartphones.id,
                "brand": "OPPO",
                "name": {"ru": "Смартфон OPPO A57 4/128GB", "uz": "OPPO A57 4/128GB smartfoni", "en": "OPPO A57 4/128GB Smartphone"},
                "desc": {"ru": "Отличный повседневный смартфон с батареей 5000 мАч и стереодинамиками.", "uz": "5000 mAh batareya va stereo karnaylar.", "en": "Reliable daily driver with 5000mAh battery and stereo speakers."},
                "attrs": {"battery": "5000 mAh", "ram": "4 GB", "storage": "128 GB"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/oppo-a57.webp",
                "variants": [("OPPO-A57-128", "4/128 GB / Glowing Black", {"storage": "128 GB"}, 2090000, 2490000, 22)],
            },
            {
                "slug": "oppo-k1-gradient",
                "cat": cat_smartphones.id,
                "brand": "OPPO",
                "name": {"ru": "Смартфон OPPO K1 AMOLED Blue", "uz": "OPPO K1 AMOLED Blue smartfoni", "en": "OPPO K1 AMOLED Blue"},
                "desc": {"ru": "Яркий градиентный корпус, дисплей AMOLED и быстрая разблокировка по экрану.", "uz": "Yorqin gradient korpus va AMOLED ekran.", "en": "Gradient glass finish with vibrant AMOLED screen."},
                "attrs": {"display": "6.4\" AMOLED", "ram": "6 GB", "storage": "64 GB"},
                "badges": ["gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/oppo-k1.webp",
                "variants": [("OPPO-K1-BL", "6/64 GB / Astral Blue", {"color": "Blue"}, 2390000, 2790000, 17)],
            },
            {
                "slug": "realme-c35-glow",
                "cat": cat_smartphones.id,
                "brand": "Realme",
                "name": {"ru": "Смартфон Realme C35 50MP Triple", "uz": "Realme C35 50MP smartfoni", "en": "Realme C35 50MP Triple Camera"},
                "desc": {"ru": "Тонкий корпус с плоскими гранями, камера 50 Мп и батарея на 2 дня работы.", "uz": "50 MP kamera va 2 kunga yetadigan batareya.", "en": "Sleek flat-edge body with 50MP camera and 2-day battery."},
                "attrs": {"camera": "50 MP", "battery": "5000 mAh", "storage": "128 GB"},
                "badges": ["new_year_sale", "installment_0"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/realme-c35.webp",
                "variants": [("RM-C35-128", "4/128 GB / Glowing Green", {"storage": "128 GB"}, 1990000, 2390000, 25)],
            },
            {
                "slug": "realme-x-pop-up",
                "cat": cat_smartphones.id,
                "brand": "Realme",
                "name": {"ru": "Смартфон Realme X Full-View AMOLED", "uz": "Realme X Full-View AMOLED", "en": "Realme X Full-View AMOLED"},
                "desc": {"ru": "Безрамочный экран без вырезов, выдвижная камера и стильный белый перламутр.", "uz": "Kesiksiz ramkasiz AMOLED ekran.", "en": "Notch-free full-view AMOLED screen with pop-up selfie camera."},
                "attrs": {"display": "6.53\" AMOLED", "camera": "48 MP Pop-up", "storage": "128 GB"},
                "badges": ["original"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/realme-x.webp",
                "variants": [("RM-X-128", "8/128 GB / Polar White", {"color": "White"}, 2490000, 2890000, 12)],
            },
            {
                "slug": "vivo-s1-skyline",
                "cat": cat_smartphones.id,
                "brand": "Vivo",
                "name": {"ru": "Смартфон Vivo S1 6/128GB Skyline", "uz": "Vivo S1 6/128GB Skyline", "en": "Vivo S1 6/128GB Skyline"},
                "desc": {"ru": "Селфи-камера 32 Мп, Super AMOLED экран и сканер отпечатков под стеклом.", "uz": "32 MP selfi kamera va Super AMOLED ekran.", "en": "32MP selfie camera and vivid in-display Super AMOLED screen."},
                "attrs": {"display": "6.38\" AMOLED", "selfie": "32 MP", "battery": "4500 mAh"},
                "badges": ["gift_wrap"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/vivo-s1.webp",
                "variants": [("VIVO-S1-128", "6/128 GB / Skyline Blue", {"color": "Blue"}, 2290000, 2690000, 18)],
            },
            {
                "slug": "vivo-v9-gold",
                "cat": cat_smartphones.id,
                "brand": "Vivo",
                "name": {"ru": "Смартфон Vivo V9 Dual Camera", "uz": "Vivo V9 Dual Camera smartfoni", "en": "Vivo V9 Dual Camera Smartphone"},
                "desc": {"ru": "Тонкий и лёгкий смартфон с двойной камерой и режимом портрета AI.", "uz": "Yengil korpus va AI portret rejimi.", "en": "Lightweight dual-camera smartphone with AI portrait enhancements."},
                "attrs": {"display": "6.3\" FHD+", "ram": "4 GB", "storage": "64 GB"},
                "badges": ["new_year_sale"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/vivo-v9.webp",
                "variants": [("VIVO-V9-64", "4/64 GB / Pearl Black", {"color": "Black"}, 1890000, 2290000, 20)],
            },

            # Extra Creator / Gaming / Charging Accessories (4 more unique studio shots!)
            {
                "slug": "studio-led-ring-lamp",
                "cat": cat_gaming.id,
                "brand": "KazeGear",
                "name": {"ru": "Кольцевая LED лампа со штативом для стримов", "uz": "Strim uchun shtativli LED chiroq", "en": "LED Studio Ring Light & Tripod"},
                "desc": {"ru": "Профессиональный свет для стримов, YouTube, Reels и видеозвонков. 3 режима температуры.", "uz": "Strim, YouTube va Reels uchun 3 rejimli professional yorug‘lik.", "en": "Studio ring light with tall tripod and phone mount for streaming and content."},
                "attrs": {"modes": "Warm / Neutral / Cold", "mount": "Universal Phone", "height": "210 cm"},
                "badges": ["hit", "gift_wrap", "new_year_sale"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/ring-lamp.webp",
                "variants": [("KG-RING-12", "12 inch + Tripod 2.1m", {"size": "12\""}, 350000, 450000, 26)],
            },
            {
                "slug": "bluetooth-tripod-monopod",
                "cat": cat_gaming.id,
                "brand": "KazeGear",
                "name": {"ru": "Штатив-монопод Bluetooth с пультом", "uz": "Pultli Bluetooth shtativ-monopod", "en": "Bluetooth Tripod Selfie Monopod"},
                "desc": {"ru": "Компактный трипод для съёмки видео, путешествий и новогодних фото с друзьями.", "uz": "Sayohat va Yangi yil rasmlari uchun ixcham tripod.", "en": "Compact wireless tripod monopod with detachable Bluetooth shutter remote."},
                "attrs": {"connection": "Bluetooth Remote", "weight": "170 g"},
                "badges": ["gift_wrap"],
                "warranty": 6,
                "featured": False,
                "img": "/images/tech/camera-monopod.webp",
                "variants": [("KG-MONO-BLK", "Matte Black", {"color": "Black"}, 180000, 230000, 35)],
            },
            {
                "slug": "apple-magsafe-silicone-case",
                "cat": cat_gaming.id,
                "brand": "Apple",
                "name": {"ru": "Чехол Apple Silicone Case с MagSafe Plum", "uz": "Apple MagSafe Silicone Case g‘ilofi", "en": "Apple Silicone Case with MagSafe"},
                "desc": {"ru": "Бархатистый силикон снаружи, мягкая микрофибра внутри и встроенные магниты MagSafe.", "uz": "Yumshoq silikon va ichki MagSafe magnitlari.", "en": "Soft-touch silicone case with microfiber lining and built-in MagSafe magnets."},
                "attrs": {"material": "Liquid Silicone", "magsafe": "Yes", "color": "Plum"},
                "badges": ["original", "gift_wrap"],
                "warranty": 6,
                "featured": False,
                "img": "/images/tech/magsafe-case.webp",
                "variants": [("AP-CASE-PLUM", "Plum / MagSafe", {"color": "Plum"}, 490000, 590000, 28)],
            },
            {
                "slug": "apple-fast-charger-kit",
                "cat": cat_tv_audio.id,
                "brand": "Apple",
                "name": {"ru": "Зарядный комплект Apple Adapter + Cable", "uz": "Apple quvvatlash adapteri va kabeli", "en": "Apple Power Adapter & Cable Kit"},
                "desc": {"ru": "Оригинальный компактный адаптер питания и усиленный кабель для стабильной зарядки.", "uz": "Original adapter va ishonchli kabel to‘plami.", "en": "Compact original power adapter paired with a durable charging cable."},
                "attrs": {"protection": "Over-voltage / Heat", "color": "White"},
                "badges": ["original"],
                "warranty": 12,
                "featured": False,
                "img": "/images/tech/apple-charger.webp",
                "variants": [("AP-CHG-KIT", "Adapter + Cable", {"color": "White"}, 320000, 390000, 45)],
            },
        ]

        created_products: list[Product] = []
        for spec in tech_specs:
            ex = await db.execute(select(Product).where(Product.slug == spec["slug"]))
            found = ex.scalar_one_or_none()
            if found:
                created_products.append(found)
                continue
            p = Product(
                category_id=spec["cat"],
                slug=spec["slug"],
                name=spec["name"],
                description=spec["desc"],
                brand=spec["brand"],
                product_type="tech",
                attributes=spec["attrs"],
                badges=spec["badges"],
                warranty_months=spec["warranty"],
                rating_avg=round(random.uniform(4.7, 5.0), 1),
                reviews_count=random.randint(12, 124),
                sold_count=random.randint(25, 320),
                is_featured=spec["featured"],
                is_active=True,
                is_deleted=False,
            )
            db.add(p)
            await db.flush()
            for sku, label, opts, price, old_price, stock in spec["variants"]:
                db.add(
                    ProductVariant(
                        product_id=p.id,
                        sku=sku,
                        label=label,
                        options=opts,
                        price=price,
                        old_price=old_price,
                        stock=stock,
                        is_active=True,
                    )
                )
            db.add(ProductImage(product_id=p.id, url=spec["img"], alt=spec["name"]["ru"], position=0))
            created_products.append(p)

        # 5. ALL 31 REAL Jujutsu Kaisen Volumes (0 through 30!) with REAL covers from MangaDex!
        jjk_titles_ru = {
            0: "Токийский столичный магический колледж",
            1: "Двуликий Сукуна",
            2: "Проклятое чрево",
            3: "Юный рыцарь и возмездие",
            4: "Я убью тебя",
            5: "Программа обмена с Киото",
            6: "Чёрная вспышка",
            7: "Покорное послушание",
            8: "Тайное хранилище",
            9: "Тайная проверка",
            10: "Вечерний фестиваль",
            11: "Инцидент в Сибуе: Открытие врат",
            12: "Инцидент в Сибуе: Осенняя ночь",
            13: "Инцидент в Сибуе: Гром и пламя",
            14: "Инцидент в Сибуе: Правосудие",
            15: "Инцидент в Сибуе: Трансформация",
            16: "Инцидент в Сибуе: Закрытие врат",
            17: "Идеальная подготовка",
            18: "Лихорадка",
            19: "Токийская колония №1 — Гнев",
            20: "Колония Сэндай — Пир",
            21: "Колония Токио №2 — Удача",
            22: "Колония Сакурадзима — Перерождение",
            23: "Падающие звёзды",
            24: "Тьма и свет",
            25: "Решающая битва в Синдзюку",
            26: "К югу",
            27: "Глупец, выживший в игре",
            28: "Нечеловеческая битва в Синдзюку",
            29: "Последний рубеж",
            30: "С этого момента (Финал)",
        }

        # Track exact individual price per volume so bundle box sets are EXACTLY -20% off!
        vol_prices: dict[int, int] = {
            v: (115000 if ["RU", "EN", "JP"][v % 3] == "RU" else (145000 if ["RU", "EN", "JP"][v % 3] == "EN" else 135000))
            for v in range(0, 31)
        }

        for vol in range(0, 31):
            slug = f"jjk-vol-{vol}"
            ex = await db.execute(select(Product).where(Product.slug == slug))
            found = ex.scalar_one_or_none()
            if found:
                created_products.append(found)
                continue
            lang = ["RU", "EN", "JP"][vol % 3]
            publisher = {
                "RU": "Лицензированное RU-издание (тест)",
                "EN": "VIZ Media (test data)",
                "JP": "Shueisha (test data)",
            }[lang]
            price = vol_prices[vol]
            old_price = price + 25000 if vol in (0, 1, 6, 11, 16, 25, 30) else None
            badges = ["original", "gift_wrap"]
            if vol in (0, 1, 11, 25, 30):
                badges.append("hit")
            if old_price:
                badges.append("new_year_sale")

            p = Product(
                category_id=cat_jjk_vols.id,
                slug=slug,
                name={
                    "ru": f"Манга Jujutsu Kaisen. Том {vol} — {jjk_titles_ru[vol]}",
                    "uz": f"Jujutsu Kaisen mangasi. {vol}-jild",
                    "en": f"Jujutsu Kaisen Manga Vol. {vol}",
                },
                description={
                    "ru": f"Оригинальный том №{vol} манги «Магическая битва» (Jujutsu Kaisen). Реальная обложка японского/мирового издания, плотная матовая бумага. Примечание: ISBN и издательство указаны как тестовые демо-данные.",
                    "uz": f"Jujutsu Kaisen mangasining original {vol}-jildi. Real muqova, yuqori sifatli qog‘oz. Izoh: ISBN test ma’lumoti sifatida ko‘rsatilgan.",
                    "en": f"Original collector Volume {vol} of Jujutsu Kaisen featuring authentic cover artwork. Note: ISBN and publisher fields are demo test data.",
                },
                brand="Jujutsu Kaisen",
                product_type="manga",
                attributes={
                    "volume_number": vol,
                    "language": lang,
                    "publisher": publisher,
                    "cover": "Softcover + Jacket",
                    "pages": 192 + (vol % 3) * 8,
                    "isbn": f"TEST-ISBN-978-0-{vol:04d}",
                },
                badges=badges,
                warranty_months=None,
                rating_avg=round(random.uniform(4.8, 5.0), 1),
                reviews_count=random.randint(18, 165),
                sold_count=random.randint(50, 480),
                is_featured=(vol in (0, 1, 11, 30)),
                is_active=True,
                is_deleted=False,
            )
            db.add(p)
            await db.flush()
            db.add(
                ProductVariant(
                    product_id=p.id,
                    sku=f"JJK-VOL-{vol:02d}-{lang}",
                    label=f"Том {vol} / {lang} Edition",
                    options={"volume": vol, "language": lang},
                    price=price,
                    old_price=old_price,
                    stock=random.randint(5, 32) if vol != 30 else 4,
                    is_active=True,
                )
            )
            # REAL cover image downloaded for EVERY volume 0..30!
            db.add(
                ProductImage(
                    product_id=p.id,
                    url=f"/images/manga/jjk-{vol}.jpg",
                    alt=f"Jujutsu Kaisen Volume {vol} Cover",
                    position=0,
                )
            )
            created_products.append(p)

        # 6. Collector Box Sets (ALL computed strictly at EXACT -20% vs buying individually!) + Fanbook
        sum_0_30 = sum(vol_prices[v] for v in range(0, 31))
        sum_1_10 = sum(vol_prices[v] for v in range(1, 11))
        sum_11_20 = sum(vol_prices[v] for v in range(11, 21))
        sum_21_30 = sum(vol_prices[v] for v in range(21, 31))

        extra_sets = [
            {
                "slug": "jjk-boxset-31-in-1",
                "cat": cat_jjk_sets.id,
                "brand": "Jujutsu Kaisen",
                "name": {
                    "ru": "Мега Подарочный Бокс Jujutsu Kaisen: 31 в 1 (Тома 0–30 • Годжо × Сукуна)",
                    "uz": "Jujutsu Kaisen Mega Sovg‘a Boks: 31 tasi 1 da (0–30 jild • Gojo × Sukuna)",
                    "en": "Jujutsu Kaisen Mega Gift Box: 31-in-1 (Vol. 0–30 • Gojo × Sukuna)",
                },
                "desc": {
                    "ru": f"Вся легендарная «Магическая битва» в ОДНОМ гигантском подарочном боксе с артом Годжо и Сукуны! Все 31 том (0–30) внутри. По отдельности: {sum_0_30:,} сум — в боксе на 20% дешевле! Подарочная упаковка и постер в комплекте.".replace(",", " "),
                    "uz": f"Butun Jujutsu Kaisen bitta katta sovg‘a qutisida (Gojo × Sukuna)! 31 ta jild (0–30). Alohida narxi: {sum_0_30:,} so‘m — boksda 20% arzonroq!".replace(",", " "),
                    "en": f"Complete Jujutsu Kaisen series in ONE giant Gojo × Sukuna collector gift box (all 31 volumes 0–30). Separately: {sum_0_30:,} UZS — save exact 20% in the bundle!".replace(",", " "),
                },
                "attrs": {
                    "volumes_included": "0–30 (31 том в 1 боксе)",
                    "discount_vs_single": "−20% (экономия " + f"{sum_0_30 - (sum_0_30 * 80) // 100:,}".replace(",", " ") + " сум)",
                    "language": "RU/EN/JP Collector",
                    "publisher": "Shueisha / VIZ (test data)",
                    "cover": "Rigid Magnetic Gift Box + Foil",
                    "pages": 6080,
                    "isbn": "TEST-BOX-31IN1",
                },
                "badges": ["new_year_sale", "hit", "gift_wrap", "original"],
                "sku": "JJK-MEGA-31IN1",
                "label": "31 в 1 (Тома 0–30)",
                "price": (sum_0_30 * 80) // 100,
                "old_price": sum_0_30,
                "stock": 5,
                "img": "/images/manga/jjk-box-31in1.jpg",
                "featured": True,
            },
            {
                "slug": "jjk-boxset-1-10",
                "cat": cat_jjk_sets.id,
                "brand": "Jujutsu Kaisen",
                "name": {
                    "ru": "Бокс-сет Jujutsu Kaisen: Тома 1–10 (Пак 10 в 1)",
                    "uz": "Jujutsu Kaisen boks-seti: 1–10 jild (10 tasi 1 da)",
                    "en": "Jujutsu Kaisen Box Set: Volumes 1–10 (10-in-1 Pack)",
                },
                "desc": {
                    "ru": f"Стартовый коллекционный бокс с 1 по 10 том (Юдзи и Годжо). Выгода −20% относительно покупки по отдельности ({sum_1_10:,} сум)!".replace(",", " "),
                    "uz": f"1 dan 10 jildgacha kolleksiya qutisi. Alohida olgandan 20% arzonroq ({sum_1_10:,} so‘m)!".replace(",", " "),
                    "en": f"Starter collector box with Volumes 1–10. Save exact 20% vs buying individually ({sum_1_10:,} UZS)!".replace(",", " "),
                },
                "attrs": {
                    "volumes_included": "1–10 (10 томов)",
                    "discount_vs_single": "−20% (экономия " + f"{sum_1_10 - (sum_1_10 * 80) // 100:,}".replace(",", " ") + " сум)",
                    "language": "RU/EN/JP",
                    "publisher": "VIZ Media (test data)",
                    "cover": "Rigid Slipcase",
                    "pages": 1960,
                    "isbn": "TEST-BOX-01-10",
                },
                "badges": ["new_year_sale", "gift_wrap", "hit", "original"],
                "sku": "JJK-BOX-01-10",
                "label": "Бокс-сет 1–10 (10 шт)",
                "price": (sum_1_10 * 80) // 100,
                "old_price": sum_1_10,
                "stock": 7,
                "img": "/images/manga/jjk-box-1-10.jpg",
                "featured": True,
            },
            {
                "slug": "jjk-boxset-11-20",
                "cat": cat_jjk_sets.id,
                "brand": "Jujutsu Kaisen",
                "name": {
                    "ru": "Бокс-сет Jujutsu Kaisen: Тома 11–20 — Арка Сибуя (10 в 1)",
                    "uz": "Jujutsu Kaisen boks-seti: 11–20 jild — Shibuya (10 tasi 1 da)",
                    "en": "Jujutsu Kaisen Box Set: Volumes 11–20 — Shibuya Arc",
                },
                "desc": {
                    "ru": f"Легендарная арка Инцидента в Сибуе (тома 11–20) в одном жёстком футляре. Выгода −20% от розничной суммы {sum_11_20:,} сум!".replace(",", " "),
                    "uz": f"Afsonaviy Shibuya arkasi (11–20 jild) bitta qutida. 20% tejamkorlik!".replace(",", " "),
                    "en": f"The legendary Shibuya Incident arc (Vol. 11–20) packed in one rigid box. Save 20%!".replace(",", " "),
                },
                "attrs": {
                    "volumes_included": "11–20 (10 томов)",
                    "discount_vs_single": "−20% (экономия " + f"{sum_11_20 - (sum_11_20 * 80) // 100:,}".replace(",", " ") + " сум)",
                    "language": "RU/EN/JP",
                    "publisher": "Shueisha (test data)",
                    "cover": "Rigid Slipcase",
                    "pages": 1980,
                    "isbn": "TEST-BOX-11-20",
                },
                "badges": ["new_year_sale", "gift_wrap", "original"],
                "sku": "JJK-BOX-11-20",
                "label": "Бокс-сет 11–20 (10 шт)",
                "price": (sum_11_20 * 80) // 100,
                "old_price": sum_11_20,
                "stock": 6,
                "img": "/images/manga/jjk-box-11-20.jpg",
                "featured": True,
            },
            {
                "slug": "jjk-boxset-21-30",
                "cat": cat_jjk_sets.id,
                "brand": "Jujutsu Kaisen",
                "name": {
                    "ru": "Бокс-сет Jujutsu Kaisen: Тома 21–30 — Финал (Годжо × Сукуна)",
                    "uz": "Jujutsu Kaisen boks-seti: 21–30 jild — Final (Gojo × Sukuna)",
                    "en": "Jujutsu Kaisen Box Set: Volumes 21–30 — Finale",
                },
                "desc": {
                    "ru": f"Грандиозный финал в Синдзюку (тома 21–30) с артом Годжо и Истинного Сукуны! Выгода −20% от суммы {sum_21_30:,} сум!".replace(",", " "),
                    "uz": f"Shinjuku finali (21–30 jild) Gojo × Sukuna qutisida! 20% arzonroq!".replace(",", " "),
                    "en": f"Epic Shinjuku finale (Vol. 21–30) in a Gojo × Sukuna slipcase box. Save exact 20%!".replace(",", " "),
                },
                "attrs": {
                    "volumes_included": "21–30 (10 томов)",
                    "discount_vs_single": "−20% (экономия " + f"{sum_21_30 - (sum_21_30 * 80) // 100:,}".replace(",", " ") + " сум)",
                    "language": "RU/EN/JP",
                    "publisher": "Shueisha (test data)",
                    "cover": "Rigid Slipcase",
                    "pages": 1990,
                    "isbn": "TEST-BOX-21-30",
                },
                "badges": ["new_year_sale", "gift_wrap", "hit", "original"],
                "sku": "JJK-BOX-21-30",
                "label": "Бокс-сет 21–30 (10 шт)",
                "price": (sum_21_30 * 80) // 100,
                "old_price": sum_21_30,
                "stock": 4,
                "img": "/images/manga/jjk-box-21-30.jpg",
                "featured": True,
            },
            {
                "slug": "jjk-official-fanbook",
                "cat": cat_jjk_sets.id,
                "brand": "Jujutsu Kaisen",
                "name": {"ru": "Официальный фанбук Jujutsu Kaisen (Hardcover)", "uz": "Jujutsu Kaisen rasmiy fanbuki", "en": "Jujutsu Kaisen Official Fanbook"},
                "desc": {"ru": "Энциклопедия всех персонажей, проклятых техник, эксклюзивные заметки автора.", "uz": "Qahramonlar ensiklopediyasi va muallif izohlari.", "en": "Character encyclopedia, cursed techniques breakdown, and creator Q&A notes."},
                "attrs": {"volume_number": 102, "language": "EN", "publisher": "Shueisha / VIZ (test data)", "cover": "Hardcover", "pages": 256, "isbn": "TEST-FAN-001"},
                "badges": ["original", "gift_wrap", "hit"],
                "sku": "JJK-FANBOOK-EN",
                "label": "Hardcover / EN",
                "price": 285000,
                "old_price": 340000,
                "stock": 11,
                "img": "/images/manga/jjk-0.jpg",
                "featured": False,
            },
        ]

        for em in extra_sets:
            ex = await db.execute(select(Product).where(Product.slug == em["slug"]))
            found = ex.scalar_one_or_none()
            if found:
                created_products.append(found)
                continue
            p = Product(
                category_id=em["cat"],
                slug=em["slug"],
                name=em["name"],
                description=em["desc"],
                brand=em["brand"],
                product_type="manga",
                attributes=em["attrs"],
                badges=em["badges"],
                warranty_months=None,
                rating_avg=round(random.uniform(4.8, 5.0), 1),
                reviews_count=random.randint(25, 110),
                sold_count=random.randint(45, 290),
                is_featured=em["featured"],
                is_active=True,
                is_deleted=False,
            )
            db.add(p)
            await db.flush()
            db.add(
                ProductVariant(
                    product_id=p.id,
                    sku=em["sku"],
                    label=em["label"],
                    options={"volume": em["attrs"].get("volume_number")},
                    price=em["price"],
                    old_price=em["old_price"],
                    stock=em["stock"],
                    is_active=True,
                )
            )
            db.add(ProductImage(product_id=p.id, url=em["img"], alt=em["name"]["ru"], position=0))
            created_products.append(p)

        # 8. 12 Hero Slides — 12 DIFFERENT UNIQUE real Dwayne "The Rock" Johnson ("Скала") photos!
        existing_slides = (await db.execute(select(Slide))).scalars().all()
        if not existing_slides:
            slides_data = [
                (1, "bro_support", "/images/rock/rock-01.jpg", "/catalog",
                 {"ru": "Поддержка бро", "uz": "Bro qo‘llab-quvvatlash", "en": "Bro Support"},
                 {"ru": "Йо, бро, ты реально молодец! Продолжай в том же духе — ты машина!", "uz": "Yo, bro, sen haqiqatan zo‘rsan! Shu ruhda davom et — sen haqiqiy chempionsan!", "en": "Yo bro, you’re crushing it! Keep pushing — you’re an absolute beast!"},
                 {"ru": "Смотреть каталог", "uz": "Katalogni ko‘rish", "en": "Browse catalog"}),
                (2, "newyear", "/images/rock/rock-02.jpg", "/catalog?product_type=tech",
                 {"ru": "Новый год 2027", "uz": "Yangi yil 2027", "en": "New Year 2027"},
                 {"ru": "Братан, поздравляю тебя с Новым годом! Пусть в новом году всё будет на максимум!", "uz": "Bratan, Yangi yiling bilan tabriklayman! Yangi yilda hamma narsa eng zo‘ri bo‘lsin!", "en": "Happy New Year, bro! Wishing you an unstoppable, legendary year ahead!"},
                 {"ru": "Новогодние скидки", "uz": "Yangi yil chegirmalari", "en": "Holiday deals"}),
                (3, "newyear", "/images/rock/rock-03.jpg", "/catalog",
                 {"ru": "С наступающим!", "uz": "Kirib kelayotgan Yangi yil bilan!", "en": "Happy Holidays"},
                 {"ru": "С наступающим, легенда! Оставляй все проблемы в старом году — впереди только победы!", "uz": "Kirib kelayotgan Yangi yil bilan, afsona! Hamma muammolar eski yilda qolsin — oldinda faqat g‘alabalar!", "en": "Happy Holidays, legend! Leave the stress behind — nothing but wins ahead!"},
                 {"ru": "К покупкам", "uz": "Xaridga o‘tish", "en": "Shop now"}),
                (4, "motivation", "/images/rock/rock-04.jpg", "/catalog?product_type=tech",
                 {"ru": "Мотивация", "uz": "Motivatsiya", "en": "Motivation"},
                 {"ru": "Эй, чемпион! Не сбавляй обороты — этот год официально принадлежит тебе!", "uz": "Ey, chempion! Sur’atni pasaytirma — bu yil rasman seniki!", "en": "Hey champ! Don’t slow down now — this year officially belongs to you!"},
                 {"ru": "Выбрать технику", "uz": "Texnika tanlash", "en": "Explore tech"}),
                (5, "gift", "/images/rock/rock-05.jpg", "/catalog",
                 {"ru": "Подарок себе", "uz": "O‘zingga sovg‘a", "en": "Treat Yourself"},
                 {"ru": "Бро, ты весь год пахал как зверь — пора порадовать себя топовым подарком!", "uz": "Bro, butun yil tinmay mehnat qilding — o‘zingni zo‘r sovg‘a bilan xursand qilish vaqti keldi!", "en": "Bro, you worked hard all year — time to treat yourself to a top-tier gift!"},
                 {"ru": "Подобрать подарок", "uz": "Sovg‘a tanlash", "en": "Pick a gift"}),
                (6, "manga", "/images/rock/rock-06.jpg", "/catalog?category_slug=jjk-volumes&sort_by=volume_asc",
                 {"ru": "Промо: Магичка", "uz": "Promo: Jujutsu Kaisen", "en": "Promo: Jujutsu Kaisen"},
                 {"ru": "Раскрой свою территорию, братан! Забирай 100% оригинальную мангу по Магичке (все тома 0–30)!", "uz": "O‘z hududingni kengaytir, bratan! 100% original Jujutsu Kaisen mangalarini ol (0–30 jild)!", "en": "Expand your domain, bro! Grab all 30 volumes + Vol. 0 of Jujutsu Kaisen manga!"},
                 {"ru": "Все 30 томов + Том 0", "uz": "Barcha 0–30 jildlar", "en": "All JJK Volumes (0–30)"}),
                (7, "manga", "/images/rock/rock-07.jpg", "/catalog?category_slug=jjk-boxsets",
                 {"ru": "Коллекция", "uz": "Kolleksiya", "en": "Collection"},
                 {"ru": "Настоящие ценители собирают оригинал. Пополни полку свежими томами Jujutsu Kaisen!", "uz": "Haqiqiy ishqibozlar originalini yig‘adi. Javoningni yangi Jujutsu Kaisen jildlari bilan to‘ldir!", "en": "Real fans collect originals. Level up your shelf with fresh Jujutsu Kaisen volumes!"},
                 {"ru": "Смотреть бокс-сеты", "uz": "Boks-setlarni ko‘rish", "en": "View box sets"}),
                (8, "tech", "/images/rock/rock-08.jpg", "/catalog?category_slug=smartphones",
                 {"ru": "Флагманская техника", "uz": "Flagman texnika", "en": "Flagship Tech"},
                 {"ru": "Прокачай свой сетап к Новому году! Флагманская техника и гаджеты уже ждут тебя!", "uz": "Yangi yilga setupingni kuchaytir! Eng zo‘r texnika va gadjetlar seni kutmoqda!", "en": "Upgrade your setup for the New Year! Flagship tech and gadgets are waiting for you!"},
                 {"ru": "К гаджетам", "uz": "Gadjetlarga o‘tish", "en": "See gadgets"}),
                (9, "gaming", "/images/rock/rock-09.jpg", "/catalog?category_slug=gaming",
                 {"ru": "Гейминг и PS5", "uz": "Geyming va PS5", "en": "Gaming & PS5"},
                 {"ru": "Твой новый ноут или PlayStation 5 сами себя не купят, бро. Забирай мощь по новогодней цене!", "uz": "Yangi noutbuk yoki PS5 o‘z-o‘zidan kelmaydi, bro. Yangi yil narxida ol!", "en": "That new laptop or PS5 won’t buy itself, bro. Grab pure power at holiday prices!"},
                 {"ru": "В гейминг", "uz": "Geyming bo‘limi", "en": "Shop gaming"}),
                (10, "cozy", "/images/rock/rock-10.jpg", "/catalog",
                 {"ru": "Уютный вайб", "uz": "Qulay kayfiyat", "en": "Cozy Vibe"},
                 {"ru": "Йо, дружище, наливай горячий чай, включай снег и выбирай подарки с кайфом!", "uz": "Yo, do‘stim, issiq choy damla, qor effektini yoq va mazza qilib sovg‘a tanla!", "en": "Yo buddy, pour some hot tea, turn on the snow, and enjoy your holiday shopping!"},
                 {"ru": "Выбирать подарки", "uz": "Sovg‘a tanlash", "en": "Start shopping"}),
                (11, "respect", "/images/rock/rock-11.jpg", "/catalog",
                 {"ru": "Дружеский респект", "uz": "Do‘stona hurmat", "en": "Mad Respect"},
                 {"ru": "Респект тебе, бро! Спасибо, что заглянул к нам — для своих всегда лучшие условия!", "uz": "Senga hurmat, bro! Bizga tashrif buyurganing uchun rahmat — o‘zimiznikilar uchun doim eng yaxshisi!", "en": "Mad respect, bro! Thanks for stopping by — always the best deals for our crew!"},
                 {"ru": "Лучшие предложения", "uz": "Eng yaxshi takliflar", "en": "Top offers"}),
                (12, "boost", "/images/rock/rock-12.jpg", "/catalog?sort_by=popular",
                 {"ru": "Финальный буст", "uz": "Yakuniy bust", "en": "Final Boost"},
                 {"ru": "Пусть в новом году FPS будет высоким, пинг низким, а настроение — всегда S-класса!", "uz": "Yangi yilda FPS baland, ping past, kayfiyat esa doim S-klassda bo‘lsin!", "en": "May your FPS be high, your ping be low, and your New Year vibes always S-tier!"},
                 {"ru": "Забрать хиты", "uz": "Xitlarni ko‘rish", "en": "Grab bestsellers"}),
                # 12 Jason Statham legendary quote slides (13..24)
                (13, "statham", "/images/statham/statham-01.jpg", "/catalog",
                 {"ru": "Мудрость Стэйтема", "uz": "Steytem hikmati", "en": "Statham Wisdom"},
                 {"ru": "«Запомни: всего одна ошибка — и ты ошибся.»", "uz": "«Esingda tut: bitta xato — va sen xato qilding.»", "en": "“Remember: just one mistake — and you made a mistake.”"},
                 {"ru": "Не ошибиться с выбором", "uz": "Tanlovda adashmaslik", "en": "Choose wisely"}),
                (14, "statham", "/images/statham/statham-02.jpg", "/catalog?product_type=tech",
                 {"ru": "Философия труда", "uz": "Mehnat falsafasi", "en": "Work Philosophy"},
                 {"ru": "«Работа — это не волк. Работа — ворк. А волк — это ходить.»", "uz": "«Ish — bu bo‘ri emas. Ish — bu vork. Bo‘ri esa yurish.»", "en": "“Work is not a wolf. Work is work. And walk is to walk.”"},
                 {"ru": "Техника для работы", "uz": "Ish uchun texnika", "en": "Gear for work"}),
                (15, "statham", "/images/statham/statham-03.jpg", "/catalog",
                 {"ru": "Золотое правило", "uz": "Oltin qoida", "en": "Golden Rule"},
                 {"ru": "«Делай, как надо. Как не надо, не делай.»", "uz": "«Kerakli ishni qil. Keraksizini qilma.»", "en": "“Do it the right way. Don’t do it the wrong way.”"},
                 {"ru": "Сделать как надо", "uz": "To‘g‘ri tanlov qilish", "en": "Do it right"}),
                (16, "statham", "/images/statham/statham-04.jpg", "/catalog?sort_by=popular",
                 {"ru": "Легендарный масштаб", "uz": "Afsonaviy miqyos", "en": "Legendary Scale"},
                 {"ru": "«Марианскую впадину знаешь? Это я упал.»", "uz": "«Mariana botig‘ini bilasanmi? O‘sha yerga men yiqilganman.»", "en": "“Know the Mariana Trench? That’s where I fell.”"},
                 {"ru": "Смотреть хиты", "uz": "Xitlarni ko‘rish", "en": "See bestsellers"}),
                (17, "statham", "/images/statham/statham-05.jpg", "/catalog?product_type=manga",
                 {"ru": "Закон орфографии", "uz": "Imlo qonuni", "en": "Rule of Soul"},
                 {"ru": "«Жи-ши пиши от души.»", "uz": "«Har bir so‘zni yurakdan yoz.»", "en": "“Write every line straight from the soul.”"},
                 {"ru": "Читать мангу", "uz": "Manga o‘qish", "en": "Read manga"}),
                (18, "statham", "/images/statham/statham-06.jpg", "/catalog",
                 {"ru": "Семейная мудрость", "uz": "Oilaviy hikmat", "en": "Family Wisdom"},
                 {"ru": "«Как говорил мой дед: „Я твой дед“.»", "uz": "«Bobom aytganidek: „Men sening bobongman“.»", "en": "“As my grandpa used to say: ‘I am your grandpa.’”"},
                 {"ru": "В каталог", "uz": "Katalogga o‘tish", "en": "Go to catalog"}),
                (19, "statham", "/images/statham/statham-07.jpg", "/catalog?product_type=tech",
                 {"ru": "Истинная сила", "uz": "Haqiqiy kuch", "en": "True Power"},
                 {"ru": "«Сила — не в бабках. Ведь бабки — уже старые.»", "uz": "«Kuch — pulda emas. Chunki kampirlar allaqachon qari.»", "en": "“True power isn’t in cash — spend it on top-tier tech.”"},
                 {"ru": "Выбрать технику", "uz": "Texnika tanlash", "en": "Shop tech"}),
                (20, "statham", "/images/statham/statham-08.jpg", "/catalog",
                 {"ru": "Проверка на своих", "uz": "O‘zimiznikilar sinovi", "en": "Real Ones Only"},
                 {"ru": "«Если тебе где-то не рады в рваных носках, то и в целых туда идти не стоит.»", "uz": "«Agar seni yirtiq paypoqda kutishmasa, butun paypoqda ham borishga arzimaydi.»", "en": "“If they don’t welcome you in torn socks, don’t go there in fresh ones either.”"},
                 {"ru": "К своим на bro.uz", "uz": "bro.uz katalogiga", "en": "Explore bro.uz"}),
                (21, "statham", "/images/statham/statham-09.jpg", "/catalog",
                 {"ru": "Навигация по жизни", "uz": "Hayotiy navigatsiya", "en": "Life Navigation"},
                 {"ru": "«Если заблудился в лесу — иди домой.»", "uz": "«Agar o‘rmonda adashib qolsang — uyga bor.»", "en": "“If you get lost in the woods — just go home.”"},
                 {"ru": "Найти своё", "uz": "O‘zingnikini top", "en": "Find yours"}),
                (22, "statham", "/images/statham/statham-10.jpg", "/catalog?category_slug=gaming",
                 {"ru": "Чёткий принцип", "uz": "Aniq tamoyil", "en": "Clear Principle"},
                 {"ru": "«Взял нож — режь, взял дошик — ешь.»", "uz": "«Pichoq oldingmi — kes, lapsha oldingmi — ye.»", "en": "“Grabbed a knife — cut. Grabbed noodles — eat. Grabbed a PS5 — play.”"},
                 {"ru": "В гейминг", "uz": "Geyming bo‘limi", "en": "Shop gaming"}),
                (23, "statham", "/images/statham/statham-11.jpg", "/catalog?category_slug=jjk-volumes&sort_by=volume_asc",
                 {"ru": "Братская логика", "uz": "Birodarlik mantiqi", "en": "Bro Logic"},
                 {"ru": "«Не бойся, когда ты один. Бойся, когда ты два.»", "uz": "«Yolg‘iz bo‘lganingda qo‘rqma. Ikki kishi bo‘lib qolganingda qo‘rq.»", "en": "“Don’t be afraid when you’re alone. Be afraid when you’re two.”"},
                 {"ru": "Все тома манги", "uz": "Barcha manga jildlari", "en": "All manga volumes"}),
                (24, "statham", "/images/statham/statham-12.jpg", "/catalog?sort_by=popular",
                 {"ru": "Финал от Стэйтема", "uz": "Steytemdan final", "en": "Statham Finale"},
                 {"ru": "«Если ты смелый, ловкий и очень сексуальный — иди домой, ты пьян.»", "uz": "«Agar sen jasur, chaqqon va juda jozibali bo‘lsang — uyga bor, mast ekansan.»", "en": "“If you’re brave, agile, and super charming — go home, you’re drunk.”"},
                 {"ru": "Забрать топ-товары", "uz": "Top tovarlarni olish", "en": "Grab top picks"}),
                (25, "statham", "/images/statham/statham-13.jpg", "/catalog",
                 {"ru": "Выбор без сомнений", "uz": "Shubhasiz tanlov", "en": "No-Doubt Choice"},
                 {"ru": "«Если не знаешь, как поступать, поступай как знаешь.»", "uz": "«Qanday yo‘l tutishni bilmasang, o‘zing bilganingdek yo‘l tut.»", "en": "“If you don’t know what to do, do what you know.”"},
                 {"ru": "Поступить как знаешь", "uz": "O‘zing bilganingdek tanla", "en": "Do it your way"}),
                (26, "statham", "/images/statham/statham-14.jpg", "/catalog?sort_by=popular",
                 {"ru": "Летний режим", "uz": "Issiq rejim", "en": "Heatwave Logic"},
                 {"ru": "«Я хожу в одних трусах, потому что в двух жарко.»", "uz": "«Men bitta ichki kiyimda yuraman, chunki ikkitasida issiq.»", "en": "“I walk around in one pair of shorts, because two is too hot.”"},
                 {"ru": "Охладиться в каталоге", "uz": "Katalogda salqinlan", "en": "Cool off in catalog"}),
            ]
            for order_idx, tag, img, link, title, subtitle, cta in slides_data:
                db.add(
                    Slide(
                        title=title,
                        subtitle=subtitle,
                        cta_label=cta,
                        cta_link=link,
                        image_url=img,
                        mobile_image_url=img,
                        theme_tag=tag,
                        sort_order=order_idx,
                        is_active=True,
                    )
                )

        # 9. Promo codes
        promos = [
            {
                "code": "NEWYEAR",
                "type": "percent",
                "value": 10,
                "min_order": 0,
                "applies_to": "all",
                "usage_limit": 500,
                "per_user": 3,
                "desc": {"ru": "−10% на всё в честь Нового года!", "uz": "Yangi yil munosabati bilan hamma narsaga −10%!", "en": "−10% off everything for New Year!"},
            },
            {
                "code": "ROCKBRO",
                "type": "fixed",
                "value": 50000,
                "min_order": 500000,
                "applies_to": "all",
                "usage_limit": 300,
                "per_user": 2,
                "desc": {"ru": "−50 000 сум при заказе от 500 000 сум", "uz": "500 000 so‘mdan boshlab −50 000 so‘m", "en": "−50,000 UZS off orders from 500,000 UZS"},
            },
            {
                "code": "JUJUTSU10",
                "type": "percent",
                "value": 10,
                "min_order": 0,
                "applies_to": "manga",
                "usage_limit": 500,
                "per_user": 5,
                "desc": {"ru": "−10% только на мангу", "uz": "Faqat mangaga −10%", "en": "−10% off manga only"},
            },
        ]
        for pr in promos:
            ex = await db.execute(select(PromoCode).where(PromoCode.code == pr["code"]))
            if not ex.scalar_one_or_none():
                db.add(
                    PromoCode(
                        code=pr["code"],
                        discount_type=pr["type"],
                        discount_value=pr["value"],
                        min_order_amount=pr["min_order"],
                        applies_to=pr["applies_to"],
                        usage_limit=pr["usage_limit"],
                        per_user_limit=pr["per_user"],
                        is_active=True,
                        description=pr["desc"],
                        starts_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
                        ends_at=datetime(2027, 2, 1, tzinfo=timezone.utc),
                    )
                )

        # 10. Historical Orders (30 days)
        existing_orders = (await db.execute(select(Order).limit(1))).scalar_one_or_none()
        if not existing_orders:
            await db.flush()
            vars_res = await db.execute(select(ProductVariant))
            all_vars = list(vars_res.scalars().all())
            prods_map = {p.id: p for p in created_products}
            imgs_res = await db.execute(select(ProductImage))
            imgs_map: dict[int, str] = {}
            for im in imgs_res.scalars().all():
                imgs_map.setdefault(im.product_id, im.url)

            now = datetime.now(timezone.utc)
            statuses = [OrderStatus.COMPLETED.value, OrderStatus.COMPLETED.value, OrderStatus.IN_PROGRESS.value, OrderStatus.CONFIRMED.value, OrderStatus.NEW.value]
            rng = random.Random(2027)

            for day_offset in range(29, -1, -1):
                count_today = rng.randint(1, 3)
                for j in range(count_today):
                    v = rng.choice(all_vars)
                    p = prods_map.get(v.product_id)
                    if not p:
                        continue
                    qty = rng.randint(1, 2) if p.product_type == "manga" else 1
                    subtotal = v.price * qty
                    st = OrderStatus.COMPLETED.value if day_offset > 4 else rng.choice(statuses)
                    pay_st = PaymentStatus.PAID.value if st in (OrderStatus.COMPLETED.value, OrderStatus.IN_PROGRESS.value) else PaymentStatus.PENDING.value
                    created_dt = now - timedelta(days=day_offset, hours=rng.randint(1, 12))
                    order_num = f"KR-{created_dt.strftime('%y%m%d')}-S{day_offset:02d}{j}"
                    ord_obj = Order(
                        order_number=order_num,
                        user_id=demo_user.id,
                        status=st,
                        payment_status=pay_st,
                        payment_method=rng.choice([PaymentMethod.SANDBOX.value, PaymentMethod.CASH.value, PaymentMethod.INSTALLMENT.value]),
                        subtotal=subtotal,
                        discount_amount=0,
                        gift_wrap_requested=rng.random() < 0.35,
                        gift_wrap_fee=35000 if rng.random() < 0.35 else 0,
                        delivery_fee=0,
                        total=subtotal,
                        contact_name=rng.choice(["Тимур Алиев", "Сардор Усманов", "Мадина Касымова", "Азизбек Нурматов"]),
                        contact_phone="+998901234567",
                        delivery_method="delivery",
                        address="г. Ташкент, Мирзо-Улугбекский район, ул. Мустакиллик, 15",
                        created_at=created_dt,
                        updated_at=created_dt,
                    )
                    db.add(ord_obj)
                    await db.flush()
                    db.add(
                        OrderItem(
                            order_id=ord_obj.id,
                            product_id=p.id,
                            variant_id=v.id,
                            quantity=qty,
                            unit_price_at_purchase=v.price,
                            line_total=subtotal,
                            title_snapshot=p.name,
                            variant_label_snapshot=v.label,
                            product_type_snapshot=p.product_type,
                            image_snapshot=imgs_map.get(p.id),
                        )
                    )
                    db.add(
                        OrderStatusHistory(
                            order_id=ord_obj.id,
                            from_status=None,
                            to_status=st,
                            changed_by_user_id=admin.id,
                            source="system",
                            note="Seeded historical order",
                            created_at=created_dt,
                        )
                    )
                    if pay_st == PaymentStatus.PAID.value:
                        db.add(
                            Payment(
                                order_id=ord_obj.id,
                                provider="sandbox",
                                status=PaymentStatus.PAID.value,
                                amount=subtotal,
                                transaction_ref=f"SEED-{order_num}",
                                payload={"seeded": True},
                                created_at=created_dt,
                            )
                        )

            if created_products:
                for p_target, comment in [
                    (created_products[0], "Топовый аппарат! Настоящий оригинал, доставили за 4 часа!"),
                    (created_products[-1], "Официальный фанбук и вся коллекция 0–30 просто огонь!"),
                ]:
                    db.add(
                        Review(
                            user_id=demo_user.id,
                            product_id=p_target.id,
                            rating=5,
                            comment=comment,
                            is_visible=True,
                        )
                    )

        await db.commit()
    print("✅ Real-photo seed completed successfully (58 products: 24 tech + 34 Jujutsu Kaisen ONLY, 12 Rock + 14 Statham slides)!")


if __name__ == "__main__":
    asyncio.run(seed_all())
