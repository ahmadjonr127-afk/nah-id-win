import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { AxiosError, AxiosHeaders } from "axios";
import type { Category, Product, PublicSettings, Review, Slide } from "../types";

interface StaticPromo {
  code: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_amount: number;
  applies_to: "all" | "tech" | "manga";
  is_active: boolean;
  description: Record<string, string>;
}

interface StaticStore {
  slides: Slide[];
  categories: Category[];
  settings: PublicSettings;
  brands: {
    all: string[];
    tech: string[];
    manga: string[];
  };
  products: Product[];
  reviews: Record<string, Review[]>;
  promo_codes: StaticPromo[];
}

const BOSS_REWARD_CODE = "EYESLAYER";
const BOSS_REWARD_DAYS = 7;

let storePromise: Promise<StaticStore> | null = null;

async function loadStore(): Promise<StaticStore> {
  if (!storePromise) {
    storePromise = fetch("/data/static-store.json", { cache: "no-cache" }).then(async (res) => {
      if (!res.ok) {
        storePromise = null;
        throw new Error(`Failed to load static catalog (${res.status})`);
      }
      return (await res.json()) as StaticStore;
    });
  }
  return storePromise;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc\u02bb`´']/g, "'")
    .replace(/o'/g, "o")
    .replace(/g'/g, "g")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesSearch(p: Product, rawQuery: string): boolean {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const tokens = q.split(" ").filter(Boolean);
  const parts = [
    p.name?.ru || "",
    p.name?.uz || "",
    p.name?.en || "",
    p.description?.ru || "",
    p.description?.uz || "",
    p.description?.en || "",
    p.brand || "",
    p.slug || "",
    p.category_slug || "",
    String(p.attributes?.volume_number ?? ""),
    String(p.attributes?.language ?? ""),
  ];
  const haystack = normalizeText(parts.join(" "));
  return tokens.every((tok) => haystack.includes(tok));
}

function flattenCategories(cats: Category[]): Category[] {
  const out: Category[] = [];
  for (const c of cats) {
    out.push(c);
    if (Array.isArray(c.children) && c.children.length > 0) {
      out.push(...flattenCategories(c.children));
    }
  }
  return out;
}

function okResponse<T>(config: InternalAxiosRequestConfig, data: T, status = 200): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status === 200 ? "OK" : String(status),
    headers: new AxiosHeaders({ "content-type": "application/json" }),
    config,
  };
}

function errorResponse(
  config: InternalAxiosRequestConfig,
  code: string,
  message: string,
  status = 400
): Promise<never> {
  const res: AxiosResponse = {
    data: { error: { code, message } },
    status,
    statusText: String(status),
    headers: new AxiosHeaders({ "content-type": "application/json" }),
    config,
  };
  return Promise.reject(new AxiosError(message, String(status), config, undefined, res));
}

function parseBody(data: unknown): Record<string, unknown> {
  if (!data) return {};
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof data === "object") return data as Record<string, unknown>;
  return {};
}

function buildSearchParams(config: InternalAxiosRequestConfig): { path: string; params: URLSearchParams } {
  const rawUrl = (config.url || "/").replace(/^https?:\/\/[^/]+/, "").replace(/^\/api\/v1/, "");
  const [rawPath, queryStr = ""] = rawUrl.split("?");
  const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const params = new URLSearchParams(queryStr);
  if (config.params && typeof config.params === "object") {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null && v !== "") {
        params.set(k, String(v));
      }
    }
  }
  return { path, params };
}

export function isHtmlPayload(data: unknown, contentType: string): boolean {
  if (contentType.toLowerCase().includes("text/html")) return true;
  if (typeof data === "string") {
    const trimmed = data.trimStart().toLowerCase();
    return trimmed.startsWith("<!doctype") || trimmed.startsWith("<html") || trimmed.startsWith("<");
  }
  return false;
}

export async function handleStaticFallback(
  config: InternalAxiosRequestConfig
): Promise<AxiosResponse> {
  const method = (config.method || "get").toUpperCase();
  const { path, params } = buildSearchParams(config);
  const store = await loadStore();

  // Auth refresh in static showcase mode silently fails with 401
  if (path === "/auth/refresh") {
    return errorResponse(config, "UNAUTHORIZED", "No backend connected", 401);
  }
  if (path === "/auth/logout") {
    return okResponse(config, { ok: true });
  }
  if (path === "/auth/me" && method === "PATCH") {
    return okResponse(config, { ok: true });
  }

  // Public catalog endpoints
  if (method === "GET" && path === "/slides") {
    const slides = [...store.slides]
      .filter((s) => s.is_active)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    return okResponse(config, slides);
  }

  if (method === "GET" && path === "/categories") {
    return okResponse(config, store.categories);
  }

  if (method === "GET" && path === "/settings/public") {
    return okResponse(config, store.settings);
  }

  if (method === "GET" && path === "/products/brands") {
    const pt = params.get("product_type");
    if (pt === "tech") return okResponse(config, store.brands.tech);
    if (pt === "manga") return okResponse(config, store.brands.manga);
    return okResponse(config, store.brands.all);
  }

  if (method === "GET" && path === "/products/suggestions") {
    const q = params.get("q") || "";
    const items = store.products
      .filter((p) => p.is_active && matchesSearch(p, q))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        product_type: p.product_type,
        min_price: p.min_price,
        image_url: p.images?.[0]?.url || null,
      }));
    return okResponse(config, { items });
  }

  if (method === "GET" && path === "/products") {
    const search = params.get("search") || params.get("q") || "";
    const categoryIdParam = params.get("category_id");
    const categorySlug = params.get("category_slug");
    const productType = params.get("product_type");
    const brandParam = params.get("brand");
    const minPriceParam = params.get("min_price");
    const maxPriceParam = params.get("max_price");
    const inStockParam = params.get("in_stock");
    const featuredParam = params.get("featured");
    const mangaLang = params.get("manga_lang");
    const sortBy = params.get("sort_by") || "popular";
    const page = Math.max(1, Number(params.get("page") || 1) || 1);
    const size = Math.min(100, Math.max(1, Number(params.get("size") || 12) || 12));

    let items = store.products.filter((p) => p.is_active);

    if (productType) {
      items = items.filter((p) => p.product_type === productType);
    }

    if (brandParam) {
      const wanted = brandParam
        .split(",")
        .map((b) => b.trim().toLowerCase())
        .filter(Boolean);
      if (wanted.length > 0) {
        items = items.filter((p) => wanted.includes((p.brand || "").toLowerCase()));
      }
    }

    if (featuredParam === "true") items = items.filter((p) => p.is_featured);
    if (featuredParam === "false") items = items.filter((p) => !p.is_featured);

    if (categoryIdParam || categorySlug) {
      const allCats = flattenCategories(store.categories);
      let targetId: number | null = categoryIdParam ? Number(categoryIdParam) : null;
      if ((targetId === null || Number.isNaN(targetId)) && categorySlug) {
        const match = allCats.find((c) => c.slug === categorySlug);
        targetId = match ? match.id : -1;
      }
      if (targetId === -1 || targetId === null) {
        return okResponse(config, { items: [], total: 0, page, size, pages: 1 });
      }
      const allowedSlugs = new Set<string>();
      const allowedIds = new Set<number>([targetId]);
      for (const c of allCats) {
        if (c.parent_id === targetId || c.id === targetId) {
          allowedIds.add(c.id);
          allowedSlugs.add(c.slug);
        }
      }
      items = items.filter(
        (p) => allowedIds.has(p.category_id) || (p.category_slug ? allowedSlugs.has(p.category_slug) : false)
      );
    }

    if (search) {
      items = items.filter((p) => matchesSearch(p, search));
    }

    if (mangaLang) {
      items = items.filter(
        (p) => String(p.attributes?.language || "").toUpperCase() === mangaLang.toUpperCase()
      );
    }

    if (minPriceParam !== null && minPriceParam !== "") {
      const minP = Number(minPriceParam);
      if (!Number.isNaN(minP)) items = items.filter((p) => p.min_price >= minP);
    }
    if (maxPriceParam !== null && maxPriceParam !== "") {
      const maxP = Number(maxPriceParam);
      if (!Number.isNaN(maxP)) items = items.filter((p) => p.min_price <= maxP);
    }
    if (inStockParam === "true") items = items.filter((p) => p.in_stock);
    if (inStockParam === "false") items = items.filter((p) => !p.in_stock);

    items = [...items];
    if (sortBy === "price_asc") {
      items.sort((a, b) => a.min_price - b.min_price);
    } else if (sortBy === "price_desc") {
      items.sort((a, b) => b.min_price - a.min_price);
    } else if (sortBy === "newest") {
      items.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    } else if (sortBy === "volume_asc") {
      items.sort(
        (a, b) =>
          Number(a.attributes?.volume_number ?? 999) - Number(b.attributes?.volume_number ?? 999)
      );
    } else {
      items.sort((a, b) => {
        if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
        if (b.sold_count !== a.sold_count) return b.sold_count - a.sold_count;
        return b.rating_avg - a.rating_avg;
      });
    }

    const total = items.length;
    const pages = Math.max(1, Math.ceil(total / size));
    const start = (page - 1) * size;
    return okResponse(config, {
      items: items.slice(start, start + size),
      total,
      page,
      size,
      pages,
    });
  }

  const productMatch = path.match(/^\/products\/([^/]+)$/);
  if (method === "GET" && productMatch) {
    const key = decodeURIComponent(productMatch[1]);
    const numericId = Number(key);
    const product = store.products.find(
      (p) => (!Number.isNaN(numericId) && p.id === numericId) || p.slug === key
    );
    if (!product) {
      return errorResponse(config, "PRODUCT_NOT_FOUND", "Product not found", 404);
    }
    return okResponse(config, product);
  }

  const reviewsMatch = path.match(/^\/products\/(\d+)\/reviews$/);
  if (method === "GET" && reviewsMatch) {
    const pid = reviewsMatch[1];
    return okResponse(config, store.reviews[pid] || []);
  }

  const eligMatch = path.match(/^\/products\/(\d+)\/review-eligibility$/);
  if (method === "GET" && eligMatch) {
    return okResponse(config, {
      can_review: false,
      reason: "not_authenticated",
      completed_orders_count: 0,
    });
  }

  if (method === "GET" && path === "/compare") {
    const ids = (params.get("ids") || "")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n) && n > 0);
    const byId = new Map(store.products.map((p) => [p.id, p]));
    const result = ids.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
    return okResponse(config, result);
  }

  if (method === "POST" && path === "/promo/claim-boss-reward") {
    const now = new Date();
    const ends = new Date(now.getTime() + BOSS_REWARD_DAYS * 86400 * 1000);
    return okResponse(config, {
      code: BOSS_REWARD_CODE,
      discount_type: "percent",
      discount_value: 15,
      applies_to: "all",
      starts_at: now.toISOString(),
      ends_at: ends.toISOString(),
      days_valid: BOSS_REWARD_DAYS,
      description: {
        ru: "Награда за победу над боссом-глазом (−15% на 7 дней)",
        uz: "Ko‘z-bossni yengganingiz uchun mukofot (7 kunga −15%)",
        en: "Eye Boss victory reward (−15% for 7 days)",
      },
    });
  }

  if (method === "POST" && path === "/promo/validate") {
    const body = parseBody(config.data);
    const code = String(body.code || "").trim().toUpperCase();
    const reqItems = Array.isArray(body.items)
      ? (body.items as Array<{ product_id: number; variant_id: number; quantity: number }>)
      : [];

    if (reqItems.length === 0) {
      return errorResponse(config, "CART_EMPTY", "Add items to cart before applying a promo code", 400);
    }

    const promo = store.promo_codes.find((pr) => pr.is_active && pr.code.toUpperCase() === code);
    if (!promo) {
      return errorResponse(config, "PROMO_INVALID", "Promo code not found or inactive", 400);
    }

    let totalSubtotal = 0;
    let eligibleSubtotal = 0;
    for (const item of reqItems) {
      const prod = store.products.find((p) => p.id === item.product_id);
      if (!prod) continue;
      const variant = prod.variants.find((v) => v.id === item.variant_id) || prod.variants[0];
      if (!variant) continue;
      const lineTotal = variant.price * Math.max(1, Number(item.quantity) || 1);
      totalSubtotal += lineTotal;
      if (promo.applies_to === "all" || promo.applies_to === prod.product_type) {
        eligibleSubtotal += lineTotal;
      }
    }

    if (promo.min_order_amount > 0 && totalSubtotal < promo.min_order_amount) {
      return errorResponse(
        config,
        "PROMO_INVALID",
        `Minimum order for ${promo.code} is ${promo.min_order_amount}`,
        400
      );
    }
    if (eligibleSubtotal <= 0) {
      return errorResponse(
        config,
        "PROMO_INVALID",
        "Promo code does not apply to items in your cart",
        400
      );
    }

    const discount =
      promo.discount_type === "percent"
        ? Math.round((eligibleSubtotal * promo.discount_value) / 100)
        : Math.min(promo.discount_value, eligibleSubtotal);

    return okResponse(config, {
      code: promo.code,
      valid: true,
      discount_amount: discount,
      eligible_subtotal: eligibleSubtotal,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
      applies_to: promo.applies_to,
      description: promo.description || {},
    });
  }

  // Helpful response for backend-only actions in static showcase mode
  return errorResponse(
    config,
    "SERVER_UNAVAILABLE",
    "Сервер не подключён (режим витрины Netlify). Каталог, слайды, корзина и промокоды работают локально; для входа и оформления заказов требуется запущенный бэкенд.",
    503
  );
}
