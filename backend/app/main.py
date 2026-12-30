from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.bot import start_bot_polling, stop_bot_polling
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.db.session import Base, engine
from app.db.sqlite_upgrade import ensure_sqlite_columns
from app.routers import admin, auth, cards, cart, categories, orders, products, public, telegram_ws


@asynccontextmanager
async def lifespan(_app: FastAPI):
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    # Create tables automatically on SQLite local dev; PostgreSQL production uses Alembic migrations
    if not settings.is_postgres:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        await ensure_sqlite_columns(engine)
    await start_bot_polling()
    yield
    await stop_bot_polling()
    await engine.dispose()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        version="4.0.0",
        description="Multilingual Full-Stack Tech & Jujutsu Kaisen Manga Marketplace (New Year Edition)",
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")

    prefix = settings.API_V1_PREFIX
    app.include_router(public.router, prefix=prefix)
    app.include_router(auth.router, prefix=prefix)
    app.include_router(cards.router, prefix=prefix)
    app.include_router(categories.router, prefix=prefix)
    app.include_router(products.router, prefix=prefix)
    app.include_router(cart.router, prefix=prefix)
    app.include_router(orders.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(telegram_ws.router, prefix=prefix)
    # Also mount WebSocket at root /ws/notifications for convenience with TZ
    app.add_api_websocket_route("/ws/notifications", telegram_ws.ws_notifications)

    @app.get("/")
    async def root():
        return {
            "name": settings.APP_NAME,
            "docs": "/docs",
            "api": settings.API_V1_PREFIX,
        }

    return app


app = create_app()
