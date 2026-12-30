import asyncio
import os
import sys
from pathlib import Path

# Point tests to an isolated temporary SQLite database before importing app
TEST_DB_PATH = Path(__file__).resolve().parent / "test_kori.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["ENV"] = "test"
os.environ["TELEGRAM_MODE"] = "webhook"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_WEBHOOK_SECRET"] = "test-tg-secret-xyz"
os.environ["TELEGRAM_ADMIN_CHAT_IDS"] = "999000111"
os.environ["COOKIE_SECURE"] = "false"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from starlette.websockets import WebSocketDisconnect

from app.core.config import get_settings, settings
from app.core.rate_limit import rate_limiter
from app.core.security import create_ws_ticket
from app.db.session import AsyncSessionLocal, Base, engine
from app.main import app
from seed import seed_all


@pytest_asyncio.fixture(scope="session", autouse=True)
async def setup_test_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    await seed_all()
    yield
    await engine.dispose()
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except OSError:
            pass


@pytest.fixture(autouse=True)
def clear_rate_limits():
    rate_limiter.reset()


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


async def login_as(ac: AsyncClient, login: str, password: str) -> tuple[str, dict]:
    resp = await ac.post("/api/v1/auth/login", json={"login": login, "password": password})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return data["access_token"], data["user"]


@pytest.mark.asyncio
async def test_health_and_public_endpoints(client: AsyncClient):
    r = await client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    slides = await client.get("/api/v1/slides")
    assert slides.status_code == 200
    slides_data = slides.json()
    assert len(slides_data) == 26
    assert slides_data[0]["image_url"].startswith("/images/rock/")
    assert slides_data[12]["image_url"].startswith("/images/statham/")
    assert slides_data[25]["image_url"] == "/images/statham/statham-14.jpg"

    cfg = await client.get("/api/v1/settings/public")
    assert cfg.status_code == 200
    assert cfg.json()["timezone"] == "Asia/Tashkent"


@pytest.mark.asyncio
async def test_auth_lifecycle_and_refresh_reuse_detection(client: AsyncClient):
    # Register new user
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "newbro@kori.uz",
            "phone": "+998909998877",
            "full_name": "New Bro",
            "password": "StrongPassword123!",
            "language": "uz",
        },
    )
    assert reg.status_code == 201, reg.text
    token1 = reg.json()["access_token"]
    old_refresh = reg.cookies.get(settings.COOKIE_NAME)
    assert old_refresh is not None

    # Access /me works
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token1}"})
    assert me.status_code == 200
    assert me.json()["role"] == "user"

    # Refresh rotates cookie
    ref1 = await client.post("/api/v1/auth/refresh", cookies={settings.COOKIE_NAME: old_refresh})
    assert ref1.status_code == 200
    new_refresh = ref1.cookies.get(settings.COOKIE_NAME)
    assert new_refresh and new_refresh != old_refresh

    # Reusing OLD revoked refresh token must fail with 401 REFRESH_TOKEN_REUSED and revoke family
    reuse = await client.post("/api/v1/auth/refresh", cookies={settings.COOKIE_NAME: old_refresh})
    assert reuse.status_code == 401
    assert reuse.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # Now even the rotated token is revoked because the family was compromised
    after = await client.post("/api/v1/auth/refresh", cookies={settings.COOKIE_NAME: new_refresh})
    assert after.status_code == 401

    # Logout clears cookie cleanly
    lo = await client.post("/api/v1/auth/logout")
    assert lo.status_code == 204


@pytest.mark.asyncio
async def test_rbac_self_protection_and_foreign_order_404(client: AsyncClient):
    admin_tok, admin_user = await login_as(client, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PASSWORD)
    mgr_tok, _ = await login_as(client, settings.SEED_MANAGER_EMAIL, settings.SEED_MANAGER_PASSWORD)
    user_tok, _ = await login_as(client, settings.SEED_USER_EMAIL, settings.SEED_USER_PASSWORD)

    # Guest cannot access admin dashboard
    g = await client.get("/api/v1/admin/dashboard")
    assert g.status_code == 401

    # User cannot access admin dashboard or users list
    u = await client.get("/api/v1/admin/dashboard", headers={"Authorization": f"Bearer {user_tok}"})
    assert u.status_code == 403

    # Manager can view dashboard & orders, CANNOT view/manage users or settings
    md = await client.get("/api/v1/admin/dashboard", headers={"Authorization": f"Bearer {mgr_tok}"})
    assert md.status_code == 200
    mu = await client.get("/api/v1/admin/users", headers={"Authorization": f"Bearer {mgr_tok}"})
    assert mu.status_code == 403

    # Admin cannot block or demote themselves
    sb = await client.patch(
        f"/api/v1/admin/users/{admin_user['id']}/toggle-active",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert sb.status_code == 409
    assert sb.json()["error"]["code"] == "SELF_BLOCK_FORBIDDEN"

    sd = await client.patch(
        f"/api/v1/admin/users/{admin_user['id']}/role",
        json={"role": "user"},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert sd.status_code == 409
    assert sd.json()["error"]["code"] == "SELF_DEMOTION_FORBIDDEN"

    # Foreign user trying to view seeded demo user's order receives 404 (not 403!)
    admin_orders = await client.get("/api/v1/orders", headers={"Authorization": f"Bearer {admin_tok}"})
    assert admin_orders.status_code == 200
    first_order_id = admin_orders.json()["items"][0]["id"]

    other_tok, _ = await login_as(client, "newbro@kori.uz", "StrongPassword123!")
    foreign = await client.get(
        f"/api/v1/orders/{first_order_id}",
        headers={"Authorization": f"Bearer {other_tok}"},
    )
    assert foreign.status_code == 404


@pytest.mark.asyncio
async def test_catalog_crud_filters_sorting_pagination(client: AsyncClient):
    # Check seeded products >= 40
    lst = await client.get("/api/v1/products?size=12&page=1")
    assert lst.status_code == 200
    data = lst.json()
    assert data["total"] >= 40
    assert len(data["items"]) == 12
    assert data["pages"] >= 4

    # Search manga with Uzbek apostrophe normalization & filter manga
    manga = await client.get("/api/v1/products?product_type=manga&sort_by=volume_asc&size=30")
    assert manga.status_code == 200
    vols = [p["attributes"]["volume_number"] for p in manga.json()["items"]]
    assert vols == sorted(vols)

    # Admin creates and deletes a product (soft delete)
    admin_tok, _ = await login_as(client, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PASSWORD)
    cats = await client.get("/api/v1/categories")
    tech_cat_id = cats.json()[0]["children"][0]["id"]

    created = await client.post(
        "/api/v1/products",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "category_id": tech_cat_id,
            "slug": "test-gadget-2027",
            "name": {"ru": "Тест гаджет", "uz": "Test gadjet", "en": "Test gadget"},
            "description": {"ru": "Описание", "uz": "Tavsif", "en": "Description"},
            "brand": "TestBrand",
            "product_type": "tech",
            "variants": [{"sku": "TEST-SKU-001", "label": "Standard", "price": 1200000, "stock": 1}],
        },
    )
    assert created.status_code == 201, created.text
    prod_id = created.json()["id"]

    # Price sort check
    asc = await client.get("/api/v1/products?sort_by=price_asc&size=10")
    prices = [x["min_price"] for x in asc.json()["items"]]
    assert prices == sorted(prices)

    # Delete (soft)
    deleted = await client.delete(
        f"/api/v1/products/{prod_id}", headers={"Authorization": f"Bearer {admin_tok}"}
    )
    assert deleted.status_code == 204


@pytest.mark.asyncio
async def test_promo_price_integrity_concurrency_and_status_machine(client: AsyncClient):
    admin_tok, _ = await login_as(client, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PASSWORD)
    user_tok, _ = await login_as(client, "newbro@kori.uz", "StrongPassword123!")

    # Create a limited-stock product (stock = 1!)
    cats = await client.get("/api/v1/categories")
    tech_cat_id = cats.json()[0]["children"][0]["id"]
    p_resp = await client.post(
        "/api/v1/products",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "category_id": tech_cat_id,
            "slug": "last-unit-phone",
            "name": {"ru": "Последний смартфон", "uz": "Oxirgi smartfon", "en": "Last Unit Phone"},
            "description": {"ru": "Только 1 шт", "uz": "Faqat 1 dona", "en": "Only 1 left"},
            "brand": "AuraTech",
            "product_type": "tech",
            "variants": [{"sku": "LAST-UNIT-1", "label": "256 GB", "price": 1000000, "stock": 1}],
        },
    )
    assert p_resp.status_code == 201
    prod = p_resp.json()
    var_id = prod["variants"][0]["id"]

    # Validate promo NEWYEAR (-10% = -100,000 UZS)
    pr = await client.post(
        "/api/v1/promo/validate",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"code": "NEWYEAR", "items": [{"product_id": prod["id"], "variant_id": var_id, "quantity": 1}]},
    )
    assert pr.status_code == 200
    assert pr.json()["discount_amount"] == 100000

    # JUJUTSU10 should NOT apply to tech item
    jp = await client.post(
        "/api/v1/promo/validate",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"code": "JUJUTSU10", "items": [{"product_id": prod["id"], "variant_id": var_id, "quantity": 1}]},
    )
    assert jp.status_code == 400
    assert jp.json()["error"]["code"] == "PROMO_NOT_APPLICABLE"

    # Attempt client-side price tampering (ignored by backend) + Idempotency-Key double click
    payload = {
        "contact_name": "New Bro",
        "contact_phone": "+998909998877",
        "delivery_method": "pickup",
        "payment_method": "sandbox",
        "gift_wrap": True,
        "promo_code": "NEWYEAR",
        "items": [{"product_id": prod["id"], "variant_id": var_id, "quantity": 1, "unit_price": 1}],
    }
    r1, r2 = await asyncio.gather(
        client.post(
            "/api/v1/orders",
            headers={"Authorization": f"Bearer {user_tok}", "Idempotency-Key": "idem-same-click-1"},
            json=payload,
        ),
        client.post(
            "/api/v1/orders",
            headers={"Authorization": f"Bearer {user_tok}", "Idempotency-Key": "idem-same-click-1"},
            json=payload,
        ),
    )
    statuses = sorted([r1.status_code, r2.status_code])
    assert 201 in statuses
    order_data = r1.json() if r1.status_code == 201 else r2.json()
    # Verify exact integer UZS math: 1,000,000 - 100,000 (10%) + 35,000 (gift wrap) = 935,000
    assert order_data["subtotal"] == 1000000
    assert order_data["discount_amount"] == 100000
    assert order_data["gift_wrap_fee"] == 35000
    assert order_data["total"] == 935000
    order_id = order_data["id"]

    # Second buyer tries to buy the LAST unit (stock now 0) -> 409 OUT_OF_STOCK
    demo_tok, _ = await login_as(client, settings.SEED_USER_EMAIL, settings.SEED_USER_PASSWORD)
    second_buy = await client.post(
        "/api/v1/orders",
        headers={"Authorization": f"Bearer {demo_tok}", "Idempotency-Key": "different-buyer-key"},
        json={
            "contact_name": "Demo Buyer",
            "contact_phone": "+998901000003",
            "delivery_method": "pickup",
            "payment_method": "cash",
            "items": [{"product_id": prod["id"], "variant_id": var_id, "quantity": 1}],
        },
    )
    assert second_buy.status_code == 409
    assert second_buy.json()["error"]["code"] == "OUT_OF_STOCK"

    # Legacy blind payment bypass MUST be rejected now!
    blind_pay = await client.post(
        f"/api/v1/orders/{order_id}/pay",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"outcome": "success"},
    )
    assert blind_pay.status_code == 400
    assert blind_pay.json()["error"]["code"] == "PAYMENT_VERIFICATION_REQUIRED"

    # Bind a valid Uzcard and confirm via OTP
    bind_start = await client.post(
        "/api/v1/cards/bind/start",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={
            "card_number": "8600490123456782",
            "exp_month": 12,
            "exp_year": 29,
            "cvv": "777",
            "holder_name": "NEW BRO",
        },
    )
    assert bind_start.status_code == 201, bind_start.text
    card_id = bind_start.json()["card"]["id"]
    card_otp = bind_start.json()["demo_otp"]
    initial_bal = bind_start.json()["card"]["demo_balance"]
    assert "777" not in str(bind_start.json())  # CVV never stored or returned!

    bind_ok = await client.post(
        f"/api/v1/cards/{card_id}/bind/confirm",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"code": card_otp},
    )
    assert bind_ok.status_code == 200
    assert bind_ok.json()["is_verified"] is True

    # Initiate payment -> NOT paid yet, requires 3DS OTP!
    init_pay = await client.post(
        f"/api/v1/orders/{order_id}/payments/initiate",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"card_id": card_id},
    )
    assert init_pay.status_code == 200, init_pay.text
    assert init_pay.json()["requires_3ds"] is True
    payment_id = init_pay.json()["payment"]["id"]
    pay_otp = init_pay.json()["demo_otp"]

    # Order is STILL pending before 3DS verification!
    order_check = await client.get(f"/api/v1/orders/{order_id}", headers={"Authorization": f"Bearer {user_tok}"})
    assert order_check.json()["payment_status"] == "pending"

    # Wrong 3DS OTP MUST fail and leave order unpaid
    bad_otp = "000000" if pay_otp != "000000" else "111111"
    wrong_res = await client.post(
        f"/api/v1/orders/{order_id}/payments/{payment_id}/confirm",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"otp_code": bad_otp},
    )
    assert wrong_res.status_code == 400
    assert wrong_res.json()["error"]["code"] == "INVALID_OTP"

    # Correct 3DS OTP succeeds, deducts balance, and signs HMAC receipt
    confirm_res = await client.post(
        f"/api/v1/orders/{order_id}/payments/{payment_id}/confirm",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={"otp_code": pay_otp},
    )
    assert confirm_res.status_code == 200, confirm_res.text
    assert confirm_res.json()["verified"] is True
    assert confirm_res.json()["order"]["payment_status"] == "paid"

    # Verify receipt endpoint cryptographically
    verify_res = await client.get(
        f"/api/v1/orders/{order_id}/payments/verify",
        headers={"Authorization": f"Bearer {user_tok}"},
    )
    assert verify_res.status_code == 200
    assert verify_res.json()["verified"] is True
    assert verify_res.json()["receipt"]["amount"] == 935000

    # Card balance decreased by exact order total
    cards_after = await client.get("/api/v1/cards", headers={"Authorization": f"Bearer {user_tok}"})
    bal_after = next(c["demo_balance"] for c in cards_after.json() if c["id"] == card_id)
    assert bal_after == initial_bal - 935000

    # Invalid transition new -> completed must return 409
    bad_tr = await client.patch(
        f"/api/v1/orders/{order_id}/status",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"status": "completed"},
    )
    assert bad_tr.status_code == 409

    # Cancel order -> returns stock ONCE & sets payment to refunded & refunds card balance!
    cancel = await client.patch(
        f"/api/v1/orders/{order_id}/status",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"status": "cancelled"},
    )
    assert cancel.status_code == 200
    assert cancel.json()["payment_status"] == "refunded"

    cards_refund = await client.get("/api/v1/cards", headers={"Authorization": f"Bearer {user_tok}"})
    bal_refund = next(c["demo_balance"] for c in cards_refund.json() if c["id"] == card_id)
    assert bal_refund == initial_bal

    p_after = await client.get(f"/api/v1/products/{prod['id']}")
    assert p_after.json()["total_stock"] == 1

    # Repeated cancel returns 409 and does NOT double-restore stock
    cancel2 = await client.patch(
        f"/api/v1/orders/{order_id}/status",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"status": "cancelled"},
    )
    assert cancel2.status_code == 409
    p_after2 = await client.get(f"/api/v1/products/{prod['id']}")
    assert p_after2.json()["total_stock"] == 1


@pytest.mark.asyncio
async def test_telegram_webhook_secret_and_repeat_callback(client: AsyncClient):
    # Invalid secret -> 403
    bad = await client.post(
        "/api/v1/webhook/telegram",
        headers={"X-Telegram-Bot-Api-Secret-Token": "wrong-secret"},
        json={"update_id": 1},
    )
    assert bad.status_code == 403

    # Create a fresh order to confirm via Telegram callback
    user_tok, _ = await login_as(client, settings.SEED_USER_EMAIL, settings.SEED_USER_PASSWORD)
    prods = (await client.get("/api/v1/products?size=1")).json()["items"]
    p = prods[0]
    order_r = await client.post(
        "/api/v1/orders",
        headers={"Authorization": f"Bearer {user_tok}"},
        json={
            "contact_name": "TG Test",
            "contact_phone": "+998901000003",
            "delivery_method": "pickup",
            "payment_method": "cash",
            "items": [{"product_id": p["id"], "variant_id": p["variants"][0]["id"], "quantity": 1}],
        },
    )
    assert order_r.status_code == 201
    oid = order_r.json()["id"]

    callback_payload = {
        "callback_query": {
            "id": "cb-1",
            "from": {"id": 999000111},
            "data": f"order:confirm:{oid}",
            "message": {"chat": {"id": 999000111}, "message_id": 123, "text": "New order"},
        }
    }
    ok1 = await client.post(
        "/api/v1/webhook/telegram",
        headers={"X-Telegram-Bot-Api-Secret-Token": "test-tg-secret-xyz"},
        json=callback_payload,
    )
    assert ok1.status_code == 200
    assert ok1.json()["handled"] is True
    assert ok1.json()["status"] == "confirmed"

    # Repeated callback does not re-apply
    ok2 = await client.post(
        "/api/v1/webhook/telegram",
        headers={"X-Telegram-Bot-Api-Secret-Token": "test-tg-secret-xyz"},
        json=callback_payload,
    )
    assert ok2.status_code == 200
    assert ok2.json()["handled"] is False
    assert ok2.json()["reason"] == "STATUS_ALREADY_SET"


def test_websocket_auth_required_and_ticket_single_use():
    with TestClient(app) as tc:
        # Without ticket -> rejected
        with pytest.raises(WebSocketDisconnect):
            with tc.websocket_connect("/ws/notifications"):
                pass

        # With valid ticket -> connects and receives connected event + pong
        ticket = create_ws_ticket(user_id=1, role="admin")
        with tc.websocket_connect(f"/ws/notifications?ticket={ticket}") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "connected"
            ws.send_text("ping")
            assert ws.receive_text() == "pong"

        # Reusing same single-use ticket -> rejected
        with pytest.raises(WebSocketDisconnect):
            with tc.websocket_connect(f"/ws/notifications?ticket={ticket}"):
                pass


@pytest.mark.asyncio
async def test_enhanced_registration_cards_errors_and_admin_self_orders(client: AsyncClient):
    # Register with rich profile fields
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "vipbro@kori.uz",
            "phone": "+998907776655",
            "full_name": "VIP Buyer",
            "password": "StrongPassword2027!",
            "language": "ru",
            "city": "Самарканд",
            "default_address": "ул. Регистан, 10",
            "birth_date": "2000-05-15",
            "marketing_opt_in": True,
            "accept_terms": True,
        },
    )
    assert reg.status_code == 201, reg.text
    u_tok = reg.json()["access_token"]
    assert reg.json()["user"]["city"] == "Самарканд"
    assert reg.json()["user"]["is_verified"] is False

    # Send contact verification OTP -> verify wrong code rejected -> right code succeeds
    sent = await client.post("/api/v1/auth/send-verification", headers={"Authorization": f"Bearer {u_tok}"})
    assert sent.status_code == 200
    otp = sent.json()["demo_code"]
    wrong = "999999" if otp != "999999" else "888888"
    bad_v = await client.post(
        "/api/v1/auth/verify-contact",
        headers={"Authorization": f"Bearer {u_tok}"},
        json={"code": wrong},
    )
    assert bad_v.status_code == 400
    ok_v = await client.post(
        "/api/v1/auth/verify-contact",
        headers={"Authorization": f"Bearer {u_tok}"},
        json={"code": otp},
    )
    assert ok_v.status_code == 200
    assert ok_v.json()["is_verified"] is True

    # Forgot + reset password flow
    fg = await client.post("/api/v1/auth/forgot-password", json={"login": "vipbro@kori.uz"})
    assert fg.status_code == 200
    rst_code = fg.json()["demo_code"]
    rst = await client.post(
        "/api/v1/auth/reset-password",
        json={"login": "vipbro@kori.uz", "code": rst_code, "new_password": "BrandNewPassword99!"},
    )
    assert rst.status_code == 200
    u_tok, _ = await login_as(client, "vipbro@kori.uz", "BrandNewPassword99!")

    # Reject invalid Luhn card number
    bad_card = await client.post(
        "/api/v1/cards/bind/start",
        headers={"Authorization": f"Bearer {u_tok}"},
        json={"card_number": "8600490123456789", "exp_month": 12, "exp_year": 29, "cvv": "123", "holder_name": "VIP"},
    )
    assert bad_card.status_code == 400
    assert bad_card.json()["error"]["code"] == "CARD_INVALID_LUHN"

    # Admin places a self-order -> must appear in GET /orders?scope=all AND scope=mine with is_self_order=True
    admin_tok, admin_user = await login_as(client, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PASSWORD)
    prods = (await client.get("/api/v1/products?size=1")).json()["items"]
    p = prods[0]
    self_ord = await client.post(
        "/api/v1/orders",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "contact_name": admin_user["full_name"],
            "contact_phone": admin_user["phone"],
            "delivery_method": "pickup",
            "payment_method": "sandbox",
            "items": [{"product_id": p["id"], "variant_id": p["variants"][0]["id"], "quantity": 1}],
        },
    )
    assert self_ord.status_code == 201, self_ord.text
    self_oid = self_ord.json()["id"]

    # Test decline card (*0002) and insufficient funds card (*0004)
    decline_res = await client.post(
        f"/api/v1/orders/{self_oid}/payments/initiate",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "inline_card": {
                "card_number": "8600490123420002",
                "exp_month": 12,
                "exp_year": 29,
                "cvv": "321",
                "holder_name": "ADMIN TEST",
            }
        },
    )
    assert decline_res.status_code == 402
    assert decline_res.json()["error"]["code"] == "CARD_DECLINED"

    low_res = await client.post(
        f"/api/v1/orders/{self_oid}/payments/initiate",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "inline_card": {
                "card_number": "8600490123400004",
                "exp_month": 12,
                "exp_year": 29,
                "cvv": "321",
                "holder_name": "ADMIN TEST",
            }
        },
    )
    assert low_res.status_code == 402
    assert low_res.json()["error"]["code"] == "INSUFFICIENT_FUNDS"

    # Admin self-order appears in scope=mine and scope=all with customer email & is_self_order=True
    mine_list = await client.get("/api/v1/orders?scope=mine", headers={"Authorization": f"Bearer {admin_tok}"})
    assert mine_list.status_code == 200
    found_mine = [o for o in mine_list.json()["items"] if o["id"] == self_oid]
    assert len(found_mine) == 1
    assert found_mine[0]["is_self_order"] is True
    assert found_mine[0]["customer_email"] == settings.SEED_ADMIN_EMAIL
    assert found_mine[0]["customer_role"] == "admin"
    assert found_mine[0]["latest_payment"]["failure_reason"] == "INSUFFICIENT_FUNDS"

    all_list = await client.get("/api/v1/orders?scope=all&size=100", headers={"Authorization": f"Bearer {admin_tok}"})
    assert any(o["id"] == self_oid and o["is_self_order"] for o in all_list.json()["items"])

    # Live order preview works
    prev = await client.post(
        "/api/v1/orders/preview",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "delivery_method": "delivery",
            "gift_wrap": True,
            "promo_code": "NEWYEAR",
            "installment_months": 12,
            "items": [{"product_id": p["id"], "variant_id": p["variants"][0]["id"], "quantity": 1}],
        },
    )
    assert prev.status_code == 200
    assert prev.json()["gift_wrap_fee"] == 35000
    assert prev.json()["installment_schedule"]["months"] == 12

    # Reviews are strictly gated to verified buyers with completed orders
    unbought_elig = await client.get(
        f"/api/v1/products/{p['id']}/review-eligibility",
        headers={"Authorization": f"Bearer {u_tok}"},
    )
    assert unbought_elig.status_code == 200
    assert unbought_elig.json()["can_review"] is False
    assert unbought_elig.json()["reason"] == "not_purchased"

    blocked_rev = await client.post(
        f"/api/v1/products/{p['id']}/reviews",
        headers={"Authorization": f"Bearer {u_tok}"},
        json={"rating": 5, "comment": "Пытаюсь оставить отзыв без покупки!"},
    )
    assert blocked_rev.status_code == 403
    assert blocked_rev.json()["error"]["code"] == "REVIEW_NOT_ALLOWED"

    # Admin completes their own order -> NOW admin becomes eligible to review
    for st in ("confirmed", "in_progress", "completed"):
        tr = await client.patch(
            f"/api/v1/orders/{self_oid}/status",
            headers={"Authorization": f"Bearer {admin_tok}"},
            json={"status": st},
        )
        assert tr.status_code == 200, tr.text

    bought_elig = await client.get(
        f"/api/v1/products/{p['id']}/review-eligibility",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert bought_elig.status_code == 200
    assert bought_elig.json()["can_review"] is True
    assert bought_elig.json()["reason"] == "eligible"

    ok_rev = await client.post(
        f"/api/v1/products/{p['id']}/reviews",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"rating": 5, "comment": "Отличный товар, заказ получил лично!"},
    )
    assert ok_rev.status_code == 201

    after_rev = await client.get(
        f"/api/v1/products/{p['id']}/review-eligibility",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert after_rev.json()["reason"] == "already_reviewed"


@pytest.mark.asyncio
async def test_boss_reward_promo_weekly_activation(client):
    claim = await client.post("/api/v1/promo/claim-boss-reward")
    assert claim.status_code == 200, claim.text
    data = claim.json()
    assert data["code"] == "EYESLAYER"
    assert data["discount_value"] == 15
    assert data["days_valid"] == 7

    # Validate it applies cleanly against real catalog item
    prods = (await client.get("/api/v1/products?size=1")).json()["items"]
    p = prods[0]
    val = await client.post(
        "/api/v1/promo/validate",
        json={
            "code": "EYESLAYER",
            "items": [{"product_id": p["id"], "variant_id": p["variants"][0]["id"], "quantity": 1}],
        },
    )
    assert val.status_code == 200, val.text
    assert val.json()["valid"] is True
    assert val.json()["discount_value"] == 15
