import { Check, Heart, Scale, ShoppingBag, Star } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, computeMonthlyInstallment, discountPercent, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Product } from "../types";

const BADGE_STYLE: Record<string, string> = {
  new_year_sale: "bg-crimson text-white",
  hit: "bg-amber-400 text-slate-950",
  original: "bg-emerald-600 text-white",
  installment_0: "bg-primary text-white",
  gift_wrap: "bg-violet-600 text-white",
};

interface ProductCardProps {
  product: Product;
  aspect?: "square" | "portrait";
}

export function ProductCard({ product, aspect = "square" }: ProductCardProps) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const user = useAuthStore((s) => s.user);
  const [justAdded, setJustAdded] = useState(false);
  const {
    favoriteIds,
    compareIds,
    toggleFavoriteLocal,
    addGuestCartItem,
    setServerCart,
    toggleCompare,
    pushToast,
  } = useShopStore();

  const isFav = favoriteIds.includes(product.id);
  const isCmp = compareIds.includes(product.id);
  const primaryVariant = product.variants[0];
  const price = primaryVariant?.price ?? product.min_price;
  const oldPrice = primaryVariant?.old_price ?? product.max_old_price;
  const disc = discountPercent(price, oldPrice);
  const installment = computeMonthlyInstallment(price, 12);
  const title = pickText(product.name, lang);
  const imgUrl = assetUrl(product.images[0]?.url);
  const isManga = product.product_type === "manga";

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!primaryVariant || !product.in_stock) return;
    if (user) {
      try {
        const res = await api.post("/cart", {
          product_id: product.id,
          variant_id: primaryVariant.id,
          quantity: 1,
        });
        setServerCart(res.data.items);
      } catch {
        pushToast({ title: t("errors.OUT_OF_STOCK"), variant: "error" });
        return;
      }
    } else {
      addGuestCartItem(product, primaryVariant.id, 1);
    }
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1200);
    pushToast({ title: t("card.added"), description: title, variant: "success" });
  };

  const handleFav = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const added = toggleFavoriteLocal(product.id);
    if (user) {
      try {
        if (added) await api.post(`/favorites/${product.id}`);
        else await api.delete(`/favorites/${product.id}`);
      } catch {
        // optimistic
      }
    }
  };

  const handleCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const res = toggleCompare(product);
    if (!res.ok) {
      pushToast({
        title: res.reason === "limit" ? t("card.compare_limit") : t("card.compare_mismatch"),
        variant: "warning",
      });
    } else {
      pushToast({ title: t("card.compare_added"), description: title, variant: "info" });
    }
  };

  const primaryBadge = product.badges.find((b) => b === "hit" || b === "installment_0" || b === "original");

  return (
    <Link
      to={`/products/${product.id}`}
      className="group relative flex flex-col rounded-2xl bg-surface border border-line shadow-card hover:shadow-card-hover hover:-translate-y-1 hover:border-primary/35 transition-all duration-300 overflow-hidden h-full"
    >
      {/* Image stage */}
      <div
        className={`relative w-full overflow-hidden flex items-center justify-center ${
          aspect === "portrait" ? "aspect-[3/4]" : "aspect-square"
        } ${
          isManga
            ? "bg-gradient-to-b from-slate-100 via-slate-100 to-slate-200/80 dark:from-[#162136] dark:to-[#0c1322] p-3.5"
            : "bg-white dark:bg-[#152036] p-4"
        }`}
      >
        <img
          src={imgUrl}
          alt={title}
          loading="lazy"
          className={`w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.06] ${
            isManga ? "rounded-lg shadow-[0_12px_28px_rgba(15,23,42,0.3)]" : ""
          }`}
        />

        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-col gap-1 items-start pointer-events-none">
          {disc > 0 && (
            <span className="px-2 py-0.5 rounded-lg text-[11px] font-extrabold bg-crimson text-white shadow-sm">
              −{disc}%
            </span>
          )}
          {primaryBadge && (
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold shadow-sm ${
                BADGE_STYLE[primaryBadge] || "bg-slate-800 text-white"
              }`}
            >
              {t(`badges.${primaryBadge}`, primaryBadge)}
            </span>
          )}
        </div>

        {/* Floating action icons */}
        <div className="absolute top-3 right-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleFav}
            aria-label={t("favorites")}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shadow-sm border backdrop-blur-md ${
              isFav
                ? "bg-crimson text-white border-crimson"
                : "bg-white/90 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:text-crimson hover:scale-105"
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? "fill-current" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleCompare}
            aria-label={t("compare")}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shadow-sm border backdrop-blur-md ${
              isCmp
                ? "bg-primary text-white border-primary"
                : "bg-white/90 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:text-primary hover:scale-105"
            }`}
          >
            <Scale className="w-4 h-4" />
          </button>
        </div>

        {!product.in_stock && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center">
            <span className="px-3.5 py-1.5 rounded-full bg-surface text-ink text-xs font-extrabold shadow-lg">
              {t("card.out_of_stock")}
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-col flex-1 p-3.5 sm:p-4 gap-1.5 border-t border-line/70">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-secondary">
          <span className="truncate uppercase tracking-wider">{product.brand}</span>
          <span className="inline-flex items-center gap-1 shrink-0 text-amber-600 dark:text-amber-300 font-bold">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            {product.rating_avg.toFixed(1)}
          </span>
        </div>

        <h3 className="text-[13.5px] sm:text-sm font-bold text-ink leading-snug line-clamp-2 min-h-[2.45rem] group-hover:text-primary transition-colors">
          {title}
        </h3>

        {isManga && (
          <div className="flex items-center gap-1.5 pt-0.5">
            {product.attributes.language != null && (
              <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-extrabold">
                {String(product.attributes.language)}
              </span>
            )}
            {product.attributes.volume_number != null &&
              Number(product.attributes.volume_number) < 50 && (
                <span className="px-1.5 py-0.5 rounded-md bg-muted text-ink-secondary text-[10px] font-bold">
                  {t("product_page.vol", { n: String(product.attributes.volume_number) })}
                </span>
              )}
          </div>
        )}

        <div className="mt-auto pt-2.5 space-y-2.5">
          <div>
            {oldPrice && oldPrice > price && (
              <div className="text-[11px] text-ink-secondary line-through tabular-nums">
                {formatPrice(oldPrice, lang)}
              </div>
            )}
            <div className="text-[17px] sm:text-lg font-extrabold text-ink tracking-tight tabular-nums leading-tight">
              {formatPrice(price, lang)}
            </div>
            <div className="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold tabular-nums">
              {t("card.installment_from", { price: formatPrice(installment.monthly, lang) })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!product.in_stock}
            className={`w-full flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-[13px] font-extrabold transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
              justAdded
                ? "bg-pine text-white shadow-sm"
                : "bg-primary/10 hover:bg-primary text-primary hover:text-white group-hover:bg-primary group-hover:text-white"
            }`}
          >
            {justAdded ? <Check className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
            <span>
              {!product.in_stock
                ? t("card.out_of_stock")
                : justAdded
                ? t("card.added")
                : t("card.add_to_cart")}
            </span>
          </button>
        </div>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton({ aspect = "square" }: { aspect?: "square" | "portrait" }) {
  return (
    <div className="rounded-2xl bg-surface border border-line overflow-hidden animate-pulse">
      <div className={aspect === "portrait" ? "aspect-[3/4] bg-muted" : "aspect-square bg-muted"} />
      <div className="p-4 space-y-2.5">
        <div className="h-3 w-1/2 bg-muted rounded" />
        <div className="h-4 w-full bg-muted rounded" />
        <div className="h-4 w-3/4 bg-muted rounded" />
        <div className="h-6 w-2/3 bg-muted rounded mt-3" />
        <div className="h-10 w-full bg-muted rounded-xl" />
      </div>
    </div>
  );
}
