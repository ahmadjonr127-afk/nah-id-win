# Architectural Decisions (DECISIONS.md)

## 1. Own Brand Identity (`KORI.UZ`)
- Per Section 0.7 of the TZ, `Asaxiy.uz` is used strictly as a UX and layout reference (blue `#006BFF` identity, sticky header + mega-menu, smart search, product card anatomy with monthly installment, dual category showcase).
- Brand name, logo (custom SVG snowflake-cube emblem), copy, mascot illustrations, and product visuals are 100% original. Footer displays «Учебный проект» / «O‘quv loyihasi» / «Educational Project».

## 2. Database Engine: PostgreSQL 16 First + Local SQLite Fallback
- Production, Docker Compose (`docker-compose.yml`), and GitHub Actions CI run **PostgreSQL 16** with `asyncpg`, `JSONB`, `SELECT ... FOR UPDATE`, and `pg_trgm` trigram search across RU/UZ/EN (including Uzbek apostrophe normalization `o‘`, `o’`, `o'` → `o'`).
- On machines without Docker/PostgreSQL installed locally, the backend supports `sqlite+aiosqlite` via `DATABASE_URL` using SQLAlchemy's portable `JSON().with_variant(JSONB(), "postgresql")` and transaction-level stock locking so every endpoint, migration concept, test suite, and demo flow runs cleanly out-of-the-box.

## 3. Original Generated Visual Assets
- Instead of hotlinking third-party copyrighted photos or manga covers, all hero bro-mascot poses (buff Santa in 3 scenes), tech studio product photos, and stylish dark-fantasy manga volume mockups are original AI-generated assets stored locally in `frontend/public/images/`.
- Zero external broken image links, zero watermarks, instant load times.
- In Manga metadata, test ISBNs and publisher entries are explicitly marked as demo/test data per Section 5.2.

## 4. Token & Security Architecture
- Passwords hashed with `argon2-cffi` (Argon2id) via `pwdlib` / direct `argon2-cffi` with fallback verification support.
- **Access Token** (JWT HS256, 30 min) is kept strictly **in memory** inside the frontend auth store (never stored in `localStorage`).
- **Refresh Token** (7 days) is issued in an `httpOnly`, `SameSite=Lax` (configurable `Secure`) cookie. Only its SHA-256 hash is persisted in `refresh_tokens`. Every refresh rotates the token; reusing a revoked refresh token immediately revokes all active sessions for that user (theft detection).
- **WebSocket** authentication uses a short-lived (60s) single-use ticket issued by `POST /api/v1/auth/ws-ticket` instead of passing a long-lived JWT in the URL query string.

## 5. Money & Installment Precision
- All monetary values (price, old_price, subtotal, discount, gift_wrap_fee, total, installment amounts) are stored and calculated strictly as integer UZS (`BIGINT`), never floating point.
- Demo installment (3 / 6 / 12 months) places any division remainder (`total % months`) into the final payment so the sum of installments equals the exact total.

## 6. Telegram & WebSocket Resilience
- Order status changes (from Admin UI or Telegram inline buttons) flow through **one shared service function** (`transition_order_status`), enforcing the strict state machine and returning stock exactly once upon cancellation.
- Telegram notifications execute after database commit; missing tokens or network errors are logged and never break checkout.

## 7. Real-Time & Seasonal UX Controls
- New Year canvas snow respects `prefers-reduced-motion`, pauses when the browser tab is hidden, scales particle count down on mobile/low-power devices, and uses `pointer-events: none`.
- Countdown runs in `Asia/Tashkent` (`UTC+5`) and transitions smoothly into a New Year greeting after January 1 midnight instead of counting into negative values.
