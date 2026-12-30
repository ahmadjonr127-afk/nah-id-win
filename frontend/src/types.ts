export type Lang = "ru" | "uz" | "en";

export type LocalizedText = {
  ru: string;
  uz: string;
  en: string;
};

export interface User {
  id: number;
  email: string;
  phone: string;
  full_name: string;
  role: "user" | "manager" | "admin";
  is_active: boolean;
  language: Lang;
  is_verified: boolean;
  verified_at: string | null;
  city: string | null;
  default_address: string | null;
  birth_date: string | null;
  avatar_color: string;
  marketing_opt_in: boolean;
  telegram_chat_id: number | null;
  created_at: string;
}

export interface SavedCard {
  id: number;
  token: string;
  brand: "uzcard" | "humo" | "visa" | "mastercard";
  last4: string;
  masked_number: string;
  exp_month: number;
  exp_year: number;
  holder_name: string;
  bank_name: string;
  card_theme: "cobalt" | "obsidian" | "crimson" | "emerald" | "gold";
  demo_balance: number;
  is_verified: boolean;
  is_default: boolean;
  created_at: string;
}

export interface PaymentSummary {
  id: number;
  order_id: number;
  provider: string;
  status: "pending" | "requires_confirmation" | "paid" | "failed" | "refunded";
  amount: number;
  transaction_ref: string;
  card_id: number | null;
  card_brand: string | null;
  card_last4: string | null;
  masked_card: string | null;
  failure_reason: string | null;
  verified: boolean;
  signature_short: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface Category {
  id: number;
  parent_id: number | null;
  slug: string;
  name: LocalizedText;
  type: "tech" | "manga";
  icon: string | null;
  sort_order: number;
  is_active: boolean;
  children: Category[];
}

export interface ProductVariant {
  id: number;
  sku: string;
  label: string;
  options: Record<string, unknown>;
  price: number;
  old_price: number | null;
  stock: number;
  is_active: boolean;
}

export interface ProductImage {
  id: number;
  url: string;
  alt: string | null;
  position: number;
}

export interface Product {
  id: number;
  category_id: number;
  category_slug: string | null;
  category_name: LocalizedText | null;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  brand: string;
  product_type: "tech" | "manga";
  attributes: Record<string, unknown>;
  badges: string[];
  warranty_months: number | null;
  rating_avg: number;
  reviews_count: number;
  sold_count: number;
  is_featured: boolean;
  is_active: boolean;
  min_price: number;
  max_old_price: number | null;
  in_stock: boolean;
  total_stock: number;
  variants: ProductVariant[];
  images: ProductImage[];
  created_at: string;
}

export interface PaginatedProducts {
  items: Product[];
  total: number;
  page: number;
  size: number;
  pages: number;
}

export interface CartItem {
  id?: number;
  product_id: number;
  variant_id: number;
  quantity: number;
  title: LocalizedText;
  slug: string;
  brand: string;
  product_type: "tech" | "manga";
  variant_label: string;
  unit_price: number;
  old_price: number | null;
  stock: number;
  line_total: number;
  image_url: string | null;
}

export interface Review {
  id: number;
  user_id: number;
  user_name: string;
  product_id: number;
  rating: number;
  comment: string;
  is_visible: boolean;
  created_at: string;
}

export interface OrderItem {
  id: number;
  product_id: number;
  variant_id: number;
  quantity: number;
  unit_price_at_purchase: number;
  line_total: number;
  title_snapshot: LocalizedText;
  variant_label_snapshot: string;
  product_type_snapshot: string;
  image_snapshot: string | null;
  imei: string | null;
}

export interface OrderStatusHistory {
  id: number;
  from_status: string | null;
  to_status: string;
  changed_by_user_id: number | null;
  source: string;
  note: string | null;
  created_at: string;
}

export interface InstallmentSchedule {
  months: number;
  monthly_payment: number;
  last_payment: number;
  total: number;
  is_demo: boolean;
}

export interface Order {
  id: number;
  order_number: string;
  user_id: number;
  status: "new" | "confirmed" | "in_progress" | "completed" | "cancelled";
  payment_status: "pending" | "paid" | "failed" | "refunded";
  payment_method: "sandbox" | "cash" | "installment";
  installment_months: number | null;
  installment_schedule: InstallmentSchedule | null;
  subtotal: number;
  discount_amount: number;
  gift_wrap_requested: boolean;
  gift_wrap_fee: number;
  delivery_fee: number;
  total: number;
  promo_code_snapshot: string | null;
  contact_name: string;
  contact_phone: string;
  delivery_method: "delivery" | "pickup";
  address: string | null;
  comment: string | null;
  customer_email: string | null;
  customer_full_name: string | null;
  customer_role: string | null;
  is_self_order: boolean;
  latest_payment: PaymentSummary | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  status_history: OrderStatusHistory[];
}

export interface Slide {
  id: number;
  title: LocalizedText;
  subtitle: LocalizedText;
  cta_label: LocalizedText;
  cta_link: string;
  image_url: string;
  mobile_image_url: string | null;
  theme_tag: string;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
}

export interface PromoCode {
  id: number;
  code: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_amount: number;
  applies_to: "all" | "tech" | "manga";
  usage_limit: number | null;
  per_user_limit: number;
  used_count: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  description: LocalizedText;
}

export interface PublicSettings {
  seasonal_decor_enabled: boolean;
  snow_default_enabled: boolean;
  garland_enabled: boolean;
  season_start: string;
  target_new_year: string;
  season_end: string;
  gift_wrap_price: number;
  delivery_fee: number;
  free_delivery_threshold: number;
  brand_name: string;
  timezone: string;
  telegram_bot_username: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}
