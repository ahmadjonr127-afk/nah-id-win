from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "bro.uz Marketplace"
    ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "dev-secret-key-change-in-production-kori-uz-2026-new-year-edition"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    WS_TICKET_EXPIRE_SECONDS: int = 60

    COOKIE_NAME: str = "kori_refresh_token"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    ALLOWED_ORIGINS: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173,http://localhost:3000"
    )

    # Defaults to SQLite async locally if DATABASE_URL not set; docker-compose sets PostgreSQL 16
    DATABASE_URL: str = f"sqlite+aiosqlite:///{(BASE_DIR / 'kori_dev.db').as_posix()}"

    @property
    def is_public_site_url(self) -> bool:
        return self.SITE_URL.startswith("https://")

    SEED_ADMIN_EMAIL: str = "admin@kori.uz"
    SEED_ADMIN_PASSWORD: str = "AdminNewYear2026!"
    SEED_ADMIN_PHONE: str = "+998901000001"
    SEED_MANAGER_EMAIL: str = "manager@kori.uz"
    SEED_MANAGER_PASSWORD: str = "ManagerNewYear2026!"
    SEED_MANAGER_PHONE: str = "+998901000002"
    SEED_USER_EMAIL: str = "user@kori.uz"
    SEED_USER_PASSWORD: str = "UserNewYear2026!"
    SEED_USER_PHONE: str = "+998901000003"

    TELEGRAM_BOT_TOKEN: str = ""
    TELEGRAM_BOT_USERNAME: str = "kori_market_bot"
    TELEGRAM_WEBHOOK_SECRET: str = "kori-dev-webhook-secret"
    TELEGRAM_ADMIN_CHAT_IDS: str = ""
    TELEGRAM_MODE: str = "webhook"
    SITE_URL: str = "http://127.0.0.1:5173"

    # Gmail SMTP for OTP / verification / 3DS email codes
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    EMAIL_SHOW_DEMO_OTP: bool = False

    UPLOAD_DIR: str = str(BASE_DIR / "uploads")
    MAX_UPLOAD_MB: int = 5

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def telegram_admin_ids(self) -> set[int]:
        ids: set[int] = set()
        for raw in self.TELEGRAM_ADMIN_CHAT_IDS.split(","):
            raw = raw.strip()
            if raw.lstrip("-").isdigit():
                ids.add(int(raw))
        return ids

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith("postgresql")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
