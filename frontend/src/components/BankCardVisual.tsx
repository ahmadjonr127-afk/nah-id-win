import { CheckCircle2, Wifi } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BRAND_META, CARD_THEME_GRADIENT, CardBrand, CardTheme } from "../lib/cards";
import { formatPrice } from "../lib/format";
import { Lang } from "../types";

interface BankCardVisualProps {
  brand: CardBrand;
  maskedNumber: string;
  expLabel: string;
  holderName: string;
  bankName?: string;
  theme?: CardTheme;
  balance?: number;
  isDefault?: boolean;
  isVerified?: boolean;
  compact?: boolean;
  lang?: Lang;
}

export function BankCardVisual({
  brand,
  maskedNumber,
  expLabel,
  holderName,
  bankName = "bro.uz Sandbox",
  theme = "cobalt",
  balance,
  isDefault,
  isVerified,
  compact = false,
  lang = "ru",
}: BankCardVisualProps) {
  const { t } = useTranslation();
  const grad = CARD_THEME_GRADIENT[theme] || CARD_THEME_GRADIENT.cobalt;
  const meta = BRAND_META[brand] || BRAND_META.unknown;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${grad} text-white shadow-xl border border-white/15 select-none ${
        compact ? "p-4 min-h-[146px]" : "p-5 min-h-[192px]"
      } flex flex-col justify-between`}
    >
      <div className="pointer-events-none absolute inset-0 card-sheen" />
      <div className="pointer-events-none absolute -right-10 -bottom-10 w-40 h-40 rounded-full bg-white/10 blur-2xl" />

      {/* Top row */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-white/75 truncate">{bankName}</p>
          {typeof balance === "number" && (
            <p className={`${compact ? "text-sm" : "text-lg"} font-extrabold tracking-tight font-mono-num mt-0.5`}>
              {formatPrice(balance, lang)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isDefault && (
            <span className="px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[10px] font-extrabold uppercase tracking-wider">
              {t("card_ui.default_badge")}
            </span>
          )}
          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold tracking-wider ${meta.badge}`}>
            {meta.name}
          </span>
        </div>
      </div>

      {/* Middle chip + number */}
      <div className="relative z-10 my-2.5 space-y-2">
        <div className="flex items-center gap-2.5 opacity-90">
          {/* Metallic EMV chip */}
          <div className="w-9 h-6 rounded-md bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-500 border border-amber-100/50 shadow-inner grid grid-cols-2 gap-[1px] p-[2px]">
            <div className="border border-amber-800/30 rounded-[1px]" />
            <div className="border border-amber-800/30 rounded-[1px]" />
            <div className="border border-amber-800/30 rounded-[1px]" />
            <div className="border border-amber-800/30 rounded-[1px]" />
          </div>
          <Wifi className="w-4 h-4 rotate-90 text-white/75" />
          {isVerified && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-200 bg-emerald-500/20 border border-emerald-300/30 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" /> Verified
            </span>
          )}
        </div>
        <div className={`${compact ? "text-base" : "text-lg sm:text-xl"} font-bold font-mono-num tracking-[0.14em] drop-shadow-sm`}>
          {maskedNumber || "•••• •••• •••• ••••"}
        </div>
      </div>

      {/* Footer holder & expiry */}
      <div className="relative z-10 flex items-end justify-between gap-2 text-xs">
        <div className="min-w-0">
          <div className="text-[9px] uppercase tracking-widest text-white/60">{t("card_ui.holder")}</div>
          <div className="font-bold tracking-wider uppercase truncate">{holderName || "CARD HOLDER"}</div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[9px] uppercase tracking-widest text-white/60">{t("card_ui.expiry")}</div>
          <div className="font-bold font-mono-num tracking-wider">{expLabel || "MM/YY"}</div>
        </div>
      </div>
    </div>
  );
}
