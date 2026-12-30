import re
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

PHONE_RE = re.compile(r"^\+998\d{9}$")


def validate_uz_phone(value: str) -> str:
    cleaned = re.sub(r"[\s\-\(\)]", "", value.strip())
    if not PHONE_RE.match(cleaned):
        raise ValueError("Phone must match +998XXXXXXXXX format")
    return cleaned


class LocalizedText(BaseModel):
    ru: str = Field(min_length=1)
    uz: str = Field(min_length=1)
    en: str = Field(min_length=1)


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    email: EmailStr
    phone: str
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    language: str = Field(default="ru", pattern="^(ru|uz|en)$")
    city: str | None = Field(default=None, max_length=80)
    default_address: str | None = Field(default=None, max_length=400)
    birth_date: str | None = Field(default=None, max_length=16)
    avatar_color: str | None = Field(default=None, max_length=24)
    marketing_opt_in: bool = False
    accept_terms: bool = True

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return validate_uz_phone(v)


class LoginRequest(BaseModel):
    login: str = Field(min_length=3, max_length=255)  # email or phone
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    phone: str
    full_name: str
    role: str
    is_active: bool
    language: str
    is_verified: bool = False
    verified_at: datetime | None = None
    city: str | None = None
    default_address: str | None = None
    birth_date: str | None = None
    avatar_color: str = "#0066FF"
    marketing_opt_in: bool = False
    telegram_chat_id: int | None = None
    created_at: datetime


class UpdateMeRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    language: str | None = Field(default=None, pattern="^(ru|uz|en)$")
    phone: str | None = None
    city: str | None = Field(default=None, max_length=80)
    default_address: str | None = Field(default=None, max_length=400)
    birth_date: str | None = Field(default=None, max_length=16)
    avatar_color: str | None = Field(default=None, max_length=24)
    marketing_opt_in: bool | None = None

    @field_validator("phone")
    @classmethod
    def check_optional_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_uz_phone(v)


class VerifyContactRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class ForgotPasswordRequest(BaseModel):
    login: str = Field(min_length=3, max_length=255)


class ResetPasswordRequest(BaseModel):
    login: str = Field(min_length=3, max_length=255)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class RoleUpdateRequest(BaseModel):
    role: str = Field(pattern="^(user|manager|admin)$")


# ---------- Cards & Payments ----------
class CardBindStartRequest(BaseModel):
    card_number: str = Field(min_length=13, max_length=24)
    exp_month: int = Field(ge=1, le=12)
    exp_year: int = Field(ge=24, le=2099)
    cvv: str = Field(min_length=3, max_length=4)
    holder_name: str = Field(min_length=2, max_length=120)
    bank_name: str | None = Field(default=None, max_length=80)
    card_theme: str | None = Field(default=None, pattern="^(cobalt|obsidian|crimson|emerald|gold)$")


class CardBindConfirmRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class CardTopUpRequest(BaseModel):
    amount: int = Field(ge=10000, le=50000000)


class SavedCardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    token: str
    brand: str
    last4: str
    masked_number: str
    exp_month: int
    exp_year: int
    holder_name: str
    bank_name: str
    card_theme: str
    demo_balance: int
    is_verified: bool
    is_default: bool
    created_at: datetime


class InlineCardInput(BaseModel):
    card_number: str = Field(min_length=13, max_length=24)
    exp_month: int = Field(ge=1, le=12)
    exp_year: int = Field(ge=24, le=2099)
    cvv: str = Field(min_length=3, max_length=4)
    holder_name: str = Field(min_length=2, max_length=120)
    save_card: bool = False


class PaymentInitiateRequest(BaseModel):
    card_id: int | None = None
    inline_card: InlineCardInput | None = None


class PaymentConfirmRequest(BaseModel):
    otp_code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class MarkPaidRequest(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class PaymentSummaryOut(BaseModel):
    id: int
    order_id: int
    provider: str
    status: str
    amount: int
    transaction_ref: str
    card_id: int | None = None
    card_brand: str | None = None
    card_last4: str | None = None
    masked_card: str | None = None
    failure_reason: str | None = None
    verified: bool = False
    signature_short: str | None = None
    verified_at: datetime | None = None
    created_at: datetime


# ---------- Categories ----------
class CategoryCreate(BaseModel):
    parent_id: int | None = None
    slug: str = Field(min_length=2, max_length=120, pattern=r"^[a-z0-9\-]+$")
    name: LocalizedText
    type: str = Field(default="tech", pattern="^(tech|manga)$")
    icon: str | None = None
    sort_order: int = 0
    is_active: bool = True


class CategoryUpdate(BaseModel):
    parent_id: int | None = None
    slug: str | None = Field(default=None, min_length=2, max_length=120, pattern=r"^[a-z0-9\-]+$")
    name: LocalizedText | None = None
    type: str | None = Field(default=None, pattern="^(tech|manga)$")
    icon: str | None = None
    sort_order: int | None = None
    is_active: bool | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    parent_id: int | None
    slug: str
    name: dict[str, str]
    type: str
    icon: str | None
    sort_order: int
    is_active: bool
    children: list["CategoryOut"] = []


# ---------- Products ----------
class VariantIn(BaseModel):
    sku: str = Field(min_length=2, max_length=80)
    label: str = Field(min_length=1, max_length=120)
    options: dict[str, Any] = Field(default_factory=dict)
    price: int = Field(gt=0)
    old_price: int | None = Field(default=None, gt=0)
    stock: int = Field(ge=0)
    is_active: bool = True


class VariantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    label: str
    options: dict[str, Any]
    price: int
    old_price: int | None
    stock: int
    is_active: bool


class ImageIn(BaseModel):
    url: str = Field(min_length=1, max_length=500)
    alt: str | None = None
    position: int = 0


class ImageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    url: str
    alt: str | None
    position: int


class ProductCreate(BaseModel):
    category_id: int
    slug: str = Field(min_length=2, max_length=180, pattern=r"^[a-z0-9\-]+$")
    name: LocalizedText
    description: LocalizedText
    brand: str = Field(min_length=1, max_length=100)
    product_type: str = Field(default="tech", pattern="^(tech|manga)$")
    attributes: dict[str, Any] = Field(default_factory=dict)
    badges: list[str] = Field(default_factory=list)
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    is_featured: bool = False
    is_active: bool = True
    variants: list[VariantIn] = Field(min_length=1)
    images: list[ImageIn] = Field(default_factory=list)


class ProductUpdate(BaseModel):
    category_id: int | None = None
    slug: str | None = Field(default=None, min_length=2, max_length=180, pattern=r"^[a-z0-9\-]+$")
    name: LocalizedText | None = None
    description: LocalizedText | None = None
    brand: str | None = Field(default=None, min_length=1, max_length=100)
    product_type: str | None = Field(default=None, pattern="^(tech|manga)$")
    attributes: dict[str, Any] | None = None
    badges: list[str] | None = None
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    is_featured: bool | None = None
    is_active: bool | None = None
    variants: list[VariantIn] | None = None
    images: list[ImageIn] | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category_id: int
    category_slug: str | None = None
    category_name: dict[str, str] | None = None
    slug: str
    name: dict[str, str]
    description: dict[str, str]
    brand: str
    product_type: str
    attributes: dict[str, Any]
    badges: list[str]
    warranty_months: int | None
    rating_avg: float
    reviews_count: int
    sold_count: int
    is_featured: bool
    is_active: bool
    min_price: int = 0
    max_old_price: int | None = None
    in_stock: bool = False
    total_stock: int = 0
    variants: list[VariantOut] = []
    images: list[ImageOut] = []
    created_at: datetime


class PaginatedProducts(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    size: int
    pages: int


# ---------- Cart & Favorites ----------
class CartItemIn(BaseModel):
    product_id: int
    variant_id: int
    quantity: int = Field(ge=1, le=50)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=50)


class CartMergeRequest(BaseModel):
    items: list[CartItemIn] = Field(default_factory=list)


class CartItemOut(BaseModel):
    id: int
    product_id: int
    variant_id: int
    quantity: int
    title: dict[str, str]
    slug: str
    brand: str
    product_type: str
    variant_label: str
    unit_price: int
    old_price: int | None
    stock: int
    line_total: int
    image_url: str | None


class CartOut(BaseModel):
    items: list[CartItemOut]
    total_quantity: int
    subtotal: int


# ---------- Reviews ----------
class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=5, max_length=1500)


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    user_name: str
    product_id: int
    rating: int
    comment: str
    is_visible: bool
    created_at: datetime


# ---------- Promo ----------
class PromoValidateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    items: list[CartItemIn] | None = None  # optional for guest validation


class PromoValidateResponse(BaseModel):
    code: str
    valid: bool
    discount_amount: int
    eligible_subtotal: int
    discount_type: str
    discount_value: int
    applies_to: str
    description: dict[str, str]


class PromoCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    discount_type: str = Field(pattern="^(percent|fixed)$")
    discount_value: int = Field(gt=0)
    min_order_amount: int = Field(default=0, ge=0)
    applies_to: str = Field(default="all", pattern="^(all|tech|manga)$")
    usage_limit: int | None = Field(default=None, ge=1)
    per_user_limit: int = Field(default=1, ge=1)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool = True
    description: LocalizedText = Field(
        default_factory=lambda: LocalizedText(ru="Промокод", uz="Promokod", en="Promo code")
    )


class PromoUpdate(BaseModel):
    discount_type: str | None = Field(default=None, pattern="^(percent|fixed)$")
    discount_value: int | None = Field(default=None, gt=0)
    min_order_amount: int | None = Field(default=None, ge=0)
    applies_to: str | None = Field(default=None, pattern="^(all|tech|manga)$")
    usage_limit: int | None = None
    per_user_limit: int | None = Field(default=None, ge=1)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool | None = None
    description: LocalizedText | None = None


class PromoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    discount_type: str
    discount_value: int
    min_order_amount: int
    applies_to: str
    usage_limit: int | None
    per_user_limit: int
    used_count: int
    starts_at: datetime | None
    ends_at: datetime | None
    is_active: bool
    description: dict[str, str]


# ---------- Orders ----------
class OrderCreateItem(BaseModel):
    product_id: int
    variant_id: int
    quantity: int = Field(ge=1, le=50)


class OrderCreateRequest(BaseModel):
    contact_name: str = Field(min_length=2, max_length=160)
    contact_phone: str
    delivery_method: str = Field(default="delivery", pattern="^(delivery|pickup)$")
    address: str | None = Field(default=None, max_length=400)
    payment_method: str = Field(default="sandbox", pattern="^(sandbox|cash|installment)$")
    installment_months: int | None = Field(default=None)
    gift_wrap: bool = False
    promo_code: str | None = Field(default=None, max_length=40)
    comment: str | None = Field(default=None, max_length=1000)
    items: list[OrderCreateItem] | None = None  # optional override if not from server cart

    @field_validator("contact_phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return validate_uz_phone(v)

    @field_validator("installment_months")
    @classmethod
    def check_months(cls, v: int | None) -> int | None:
        if v is not None and v not in (3, 6, 12):
            raise ValueError("installment_months must be 3, 6, or 12")
        return v


class OrderStatusUpdateRequest(BaseModel):
    status: str = Field(pattern="^(new|confirmed|in_progress|completed|cancelled)$")
    note: str | None = Field(default=None, max_length=300)


class OrderItemImeiRequest(BaseModel):
    imei: str = Field(min_length=5, max_length=64)


class SandboxPayRequest(BaseModel):
    outcome: str = Field(default="success", pattern="^(success|fail)$")


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    variant_id: int
    quantity: int
    unit_price_at_purchase: int
    line_total: int
    title_snapshot: dict[str, str]
    variant_label_snapshot: str
    product_type_snapshot: str
    image_snapshot: str | None
    imei: str | None = None


class OrderStatusHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: str | None
    to_status: str
    changed_by_user_id: int | None
    source: str
    note: str | None
    created_at: datetime


class InstallmentSchedule(BaseModel):
    months: int
    monthly_payment: int
    last_payment: int
    total: int
    is_demo: bool = True


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_number: str
    user_id: int
    status: str
    payment_status: str
    payment_method: str
    installment_months: int | None
    installment_schedule: InstallmentSchedule | None = None
    subtotal: int
    discount_amount: int
    gift_wrap_requested: bool
    gift_wrap_fee: int
    delivery_fee: int
    total: int
    promo_code_snapshot: str | None
    contact_name: str
    contact_phone: str
    delivery_method: str
    address: str | None
    comment: str | None
    customer_email: str | None = None
    customer_full_name: str | None = None
    customer_role: str | None = None
    is_self_order: bool = False
    latest_payment: PaymentSummaryOut | None = None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut] = []
    status_history: list[OrderStatusHistoryOut] = []


class PaginatedOrders(BaseModel):
    items: list[OrderOut]
    total: int
    page: int
    size: int
    pages: int


# ---------- Slides ----------
class SlideCreate(BaseModel):
    title: LocalizedText
    subtitle: LocalizedText
    cta_label: LocalizedText
    cta_link: str = Field(default="/catalog", max_length=255)
    image_url: str = Field(min_length=1, max_length=500)
    mobile_image_url: str | None = None
    theme_tag: str = Field(default="newyear", max_length=40)
    sort_order: int = 0
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool = True


class SlideUpdate(BaseModel):
    title: LocalizedText | None = None
    subtitle: LocalizedText | None = None
    cta_label: LocalizedText | None = None
    cta_link: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)
    mobile_image_url: str | None = None
    theme_tag: str | None = Field(default=None, max_length=40)
    sort_order: int | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool | None = None


class SlideOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: dict[str, str]
    subtitle: dict[str, str]
    cta_label: dict[str, str]
    cta_link: str
    image_url: str
    mobile_image_url: str | None
    theme_tag: str
    sort_order: int
    starts_at: datetime | None
    ends_at: datetime | None
    is_active: bool


# ---------- Settings ----------
class NewYearSettings(BaseModel):
    seasonal_decor_enabled: bool = True
    snow_default_enabled: bool = True
    garland_enabled: bool = True
    season_start: str = "2026-12-01T00:00:00+05:00"
    target_new_year: str = "2027-01-01T00:00:00+05:00"
    season_end: str = "2027-01-15T23:59:59+05:00"
    gift_wrap_price: int = Field(default=35000, ge=0)
    delivery_fee: int = Field(default=25000, ge=0)
    free_delivery_threshold: int = Field(default=1000000, ge=0)


class PublicSettingsOut(NewYearSettings):
    brand_name: str = "bro.uz"
    timezone: str = "Asia/Tashkent"
    telegram_bot_username: str = "kori_market_bot"
