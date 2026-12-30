import i18n from "../i18n";

export type CardBrand = "uzcard" | "humo" | "visa" | "mastercard" | "unknown";
export type CardTheme = "cobalt" | "obsidian" | "crimson" | "emerald" | "gold";

export interface SandboxPresetCard {
  label: string;
  desc: string;
  brand: CardBrand;
  number: string;
  exp: string;
  cvv: string;
  holder: string;
  tone: "ok" | "decline" | "low";
}

/** Mathematically Luhn-valid sandbox test cards */
export const SANDBOX_TEST_CARDS: SandboxPresetCard[] = [
  {
    label: "Uzcard • 50M сум",
    desc: "Успешная оплата",
    brand: "uzcard",
    number: "8600 4901 2345 6782",
    exp: "12/29",
    cvv: "777",
    holder: "TIMUR ALIEV",
    tone: "ok",
  },
  {
    label: "Humo • 50M сум",
    desc: "Успешная оплата",
    brand: "humo",
    number: "9860 1701 2345 6783",
    exp: "10/29",
    cvv: "555",
    holder: "TIMUR ALIEV",
    tone: "ok",
  },
  {
    label: "Visa • 50M сум",
    desc: "Успешная оплата",
    brand: "visa",
    number: "4242 4242 4242 4242",
    exp: "08/30",
    cvv: "424",
    holder: "TIMUR ALIEV",
    tone: "ok",
  },
  {
    label: "Mastercard • 50M сум",
    desc: "Успешная оплата",
    brand: "mastercard",
    number: "5555 5555 5555 4444",
    exp: "11/28",
    cvv: "888",
    holder: "TIMUR ALIEV",
    tone: "ok",
  },
  {
    label: "Отказ банка (*0002)",
    desc: "Проверка ошибки CARD_DECLINED",
    brand: "uzcard",
    number: "8600 4901 2342 0002",
    exp: "12/29",
    cvv: "111",
    holder: "TEST DECLINE",
    tone: "decline",
  },
  {
    label: "Мало средств (*0004)",
    desc: "Баланс 50 000 сум — INSUFFICIENT_FUNDS",
    brand: "uzcard",
    number: "8600 4901 2340 0004",
    exp: "12/29",
    cvv: "111",
    holder: "LOW BALANCE",
    tone: "low",
  },
];

export const CARD_THEME_GRADIENT: Record<CardTheme, string> = {
  cobalt: "from-[#0A2B6E] via-[#0066FF] to-[#0284C7]",
  obsidian: "from-[#0F172A] via-[#1E293B] to-[#334155]",
  crimson: "from-[#4C0519] via-[#BE123C] to-[#F43F5E]",
  emerald: "from-[#022C22] via-[#047857] to-[#10B981]",
  gold: "from-[#451A03] via-[#B45309] to-[#F59E0B]",
};

export const BRAND_META: Record<CardBrand, { name: string; badge: string }> = {
  uzcard: { name: "UZCARD", badge: "bg-sky-400/25 text-white border-white/30" },
  humo: { name: "HUMO", badge: "bg-emerald-400/25 text-white border-white/30" },
  visa: { name: "VISA", badge: "bg-indigo-400/25 text-white border-white/30" },
  mastercard: { name: "Mastercard", badge: "bg-amber-400/25 text-white border-white/30" },
  unknown: { name: "CARD", badge: "bg-white/15 text-white border-white/25" },
};

export function cleanDigits(val: string): string {
  return (val || "").replace(/\D+/g, "");
}

export function formatCardNumber(val: string): string {
  const digits = cleanDigits(val).slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

export function formatExpiry(val: string): string {
  const digits = cleanDigits(val).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function detectBrand(val: string): CardBrand {
  const d = cleanDigits(val);
  if (/^(8600|5614|6262)/.test(d)) return "uzcard";
  if (/^9860/.test(d)) return "humo";
  if (/^4/.test(d)) return "visa";
  if (/^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/.test(d)) return "mastercard";
  return "unknown";
}

export function luhnCheck(val: string): boolean {
  const digits = cleanDigits(val);
  if (digits.length !== 16) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let n = Number(digits[15 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function parseExpiry(exp: string): { month: number; year: number; valid: boolean } {
  const d = cleanDigits(exp);
  if (d.length !== 4) return { month: 0, year: 0, valid: false };
  const month = Number(d.slice(0, 2));
  const year2 = Number(d.slice(2, 4));
  const fullYear = 2000 + year2;
  if (month < 1 || month > 12) return { month, year: year2, valid: false };
  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  const notExpired = fullYear > curY || (fullYear === curY && month >= curM);
  return { month, year: year2, valid: notExpired };
}

export function formatUzPhoneDisplay(raw: string): string {
  const digits = cleanDigits(raw);
  let body = digits;
  if (body.startsWith("998")) body = body.slice(3);
  body = body.slice(0, 9);
  if (body.length === 0) return "+998 ";
  let out = "+998 ";
  out += body.slice(0, 2);
  if (body.length > 2) out += ` ${body.slice(2, 5)}`;
  if (body.length > 5) out += `-${body.slice(5, 7)}`;
  if (body.length > 7) out += `-${body.slice(7, 9)}`;
  return out;
}

export function toUzPhoneE164(raw: string): string {
  const digits = cleanDigits(raw);
  if (digits.startsWith("998")) return `+${digits.slice(0, 12)}`;
  return `+998${digits.slice(0, 9)}`;
}

export interface PasswordStrength {
  score: number; // 0..4
  label: string;
  color: string;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    digit: boolean;
    special: boolean;
  };
}

export function evaluatePasswordStrength(pw: string): PasswordStrength {
  const checks = {
    length: pw.length >= 8,
    upper: /[A-ZА-ЯЁ]/.test(pw),
    lower: /[a-zа-яё]/.test(pw),
    digit: /\d/.test(pw),
    special: /[^A-Za-zА-Яа-яЁё0-9]/.test(pw),
  };
  const met = Object.values(checks).filter(Boolean).length;
  const score = pw.length === 0 ? 0 : met <= 2 ? 1 : met === 3 ? 2 : met === 4 ? 3 : 4;
  const map: Record<number, { label: string; color: string }> = {
    0: { label: i18n.t("pw_strength.0"), color: "bg-slate-300 dark:bg-slate-700" },
    1: { label: i18n.t("pw_strength.1"), color: "bg-rose-500" },
    2: { label: i18n.t("pw_strength.2"), color: "bg-amber-500" },
    3: { label: i18n.t("pw_strength.3"), color: "bg-sky-500" },
    4: { label: i18n.t("pw_strength.4"), color: "bg-emerald-500" },
  };
  return { score, ...map[score], checks };
}

export const UZ_CITIES = [
  "Ташкент",
  "Самарканд",
  "Бухара",
  "Андижан",
  "Наманган",
  "Фергана",
  "Нукус",
  "Карши",
  "Ургенч",
  "Навои",
  "Термез",
  "Джизак",
];

export const AVATAR_COLORS = [
  "#0066FF",
  "#4F46E5",
  "#E11D48",
  "#059669",
  "#D97706",
  "#0F172A",
];
