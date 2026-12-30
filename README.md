# 🎄 KORI.UZ — Мультиязычный Full-Stack Маркетплейс (New Year Edition)

Современный маркетплейс **техники и электроники + оригинальной манги Jujutsu Kaisen** для Узбекистана.
UX вдохновлён лучшими паттернами `Asaxiy.uz`, при этом бренд, логотип, иллюстрации маскота и визуальный контент — полностью оригинальные (**учебный проект**).

- **Языки:** `RU` / `UZ` (латиница) / `EN` — мгновенное переключение без перезагрузки
- **Атмосфера:** Canvas-снег (60 FPS, `prefers-reduced-motion`), CSS-гирлянда, таймер до Нового года по `Asia/Tashkent`, тёмная зимняя тема
- **Hero-карусель:** 12 слайдов из ТЗ с оригинальным бро-маскотом (качок-Санта в 3 образах), стеклянный HTML-оверлей, автопрокрутка, свайпы

---

## Быстрый старт (Docker Compose — PostgreSQL 16)

```bash
cp .env.example .env
docker compose up --build
```

После запуска:
- **Frontend:** http://localhost:5173
- **Backend API & Swagger Docs:** http://localhost:8000/docs
- **Health check:** http://localhost:8000/api/v1/health

---

## Локальный запуск без Docker (Windows / PowerShell)

### 1. Backend (FastAPI + SQLite async fallback)
```powershell
cd backend
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite + TypeScript)
```powershell
cd frontend
npm.cmd run dev
```

---

## Тестовые аккаунты (только для демо!)

| Роль | Email | Пароль | Доступ |
|---|---|---|---|
| **admin** | `admin@kori.uz` | `AdminNewYear2026!` | Всё: дашборд, заказы, товары, слайды, промокоды, пользователи, настройки сезона |
| **manager** | `manager@kori.uz` | `ManagerNewYear2026!` | Заказы/статусы/IMEI, товары, отзывы |
| **user** | `user@kori.uz` | `UserNewYear2026!` | Корзина, промокоды, заказы, отзывы, Telegram, коллекция манги |

### Промокоды (Seed)
- `NEWYEAR` — −10% на всё
- `ROCKBRO` — −50 000 сум при заказе от 500 000 сум
- `JUJUTSU10` — −10% только на мангу Jujutsu Kaisen

---

## Архитектура БД

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ orders : places
    users ||--o{ cart_items : owns
    users ||--o{ favorites : saves
    users ||--o{ reviews : writes
    categories ||--o{ categories : parent
    categories ||--o{ products : contains
    products ||--o{ product_variants : has
    products ||--o{ product_images : has
    products ||--o{ reviews : receives
    orders ||--o{ order_items : contains
    orders ||--o{ order_status_history : audits
    orders ||--o{ payments : tracks
    promo_codes ||--o{ orders : applies
```

---

## Запуск тестов

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

Покрываются: регистрация/логин/refresh/logout и детект повторного использования refresh-токена, RBAC и защита от самоблокировки, чужой заказ (`404`), CRUD и фильтры/сортировка/пагинация, расчёт промокодов и защита от подмены цены, идемпотентность и гонка за последнюю единицу товара, конечный автомат статусов и возврат остатков один раз, Telegram webhook (проверка секрета и повторный callback), WebSocket с одноразовым ticket.

---

## Сценарий защиты на 5 минут
1. **Витрина (1 мин):** переключение `RU | UZ | EN` на Hero-карусели с бро-маскотом, снег и тёмная зимняя тема, таймер Ташкента, умный поиск.
2. **Сквозной заказ (1.5 мин):** гость добавляет технику + мангу в корзину → регистрируется (корзина сливается) → применяет `NEWYEAR` → оформляет заказ с подарочной упаковкой → проходит тестовую оплату Sandbox.
3. **Real-time + Telegram (1 мин):** показать WebSocket-уведомление в админке / заказ в Telegram → сменить статус → покупатель видит новый статус без F5.
4. **Админ-панель и RBAC (1 мин):** график выручки Recharts за 30 дней, добавление слайда/товара на 3 языках, попытка открыть чужой заказ или `/admin` под обычным пользователем (`404`/`403`).
5. **Тесты и Docker (0.5 мин):** показать зелёный `pytest -v` и `docker-compose.yml` с PostgreSQL 16 + Alembic.
# nah-id-win
