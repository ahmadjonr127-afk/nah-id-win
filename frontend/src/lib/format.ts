import i18n from "../i18n";
import { Lang, LocalizedText } from "../types";

export function pickText(text: Partial<LocalizedText> | null | undefined, lang: Lang | string): string {
  if (!text) return "";
  const short = (lang || "ru").slice(0, 2) as Lang;
  const normalized: Lang = short === "uz" || short === "en" ? short : "ru";
  return text[normalized] || text.ru || text.en || text.uz || "";
}

export function formatPrice(amount: number, lang: Lang = "ru"): string {
  const safe = Math.round(Number(amount) || 0);
  const formatted = safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (lang === "uz") return `${formatted} so‘m`;
  if (lang === "en") return `${formatted} UZS`;
  return `${formatted} сум`;
}

export function computeMonthlyInstallment(total: number, months: number = 12) {
  const safe = Math.max(0, Math.round(total));
  const monthly = Math.floor(safe / months);
  const remainder = safe % months;
  return { monthly, last: monthly + remainder, months };
}

export function discountPercent(price: number, oldPrice?: number | null): number {
  if (!oldPrice || oldPrice <= price) return 0;
  return Math.round(((oldPrice - price) / oldPrice) * 100);
}

export function extractErrorMessage(err: unknown, fallback?: string): { code: string; message: string } {
  const fb = fallback || i18n.t("common.req_error");
  const anyErr = err as { response?: { data?: { error?: { code?: string; message?: string } } }; message?: string };
  const apiErr = anyErr?.response?.data?.error;
  if (apiErr?.code) {
    return { code: apiErr.code, message: apiErr.message || fb };
  }
  return { code: "UNKNOWN", message: anyErr?.message || fb };
}

export function assetUrl(url?: string | null): string {
  if (!url) return "/images/tech-laptop-pro.jpg";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/images/")) {
    return url;
  }
  // Backend uploaded files
  const apiBase = (import.meta.env.VITE_API_URL as string | undefined) || "/api/v1";
  if (url.startsWith("/uploads/") && apiBase.startsWith("http")) {
    const origin = apiBase.replace(/\/api\/v1\/?$/, "");
    return `${origin}${url}`;
  }
  return url;
}
