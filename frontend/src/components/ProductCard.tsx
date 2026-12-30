import { useState } from "react";
import { Check, Heart, Scale, ShoppingBag, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, computeMonthlyInstallment, discountPercent, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Product } from "../types";

export function ProductCard({
  product,
  aspect = "square",
  variant = "light",
}: {
  product: Product;
  aspect?: "square" | "portrait";
  variant?: "light" | "dark";
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const user = useAuthStore((s) => s.user);
  const addGuestCartItem = useShopStore((s) => s.addGuestCartItem);
  const setServerCart = useShopStore((s) => s.setServerCart);
  const favoriteIds = useShopStore((s) => s.favoriteIds);
  const toggleFavoriteLocal = useShopStore((s) => s.toggleFavoriteLocal);
  const compareIds = useShopStore((s) => s.compareIds);
  const toggleCompare = useShopStore((s) => s.toggleCompare);
  const pushToast = useShopStore((s) => s.pushToast);
  const [justAdded, setJustAdded] = useState(false);

  const primaryVariant = product.variants[0];
  const price = primaryVariant?.price ?? product.min_price;
  const oldPrice = primaryVariant?.old_price ?? product.max_old_price;
  const disc = discountPercent(price, oldPrice);
  const installment = computeMonthlyInstallment(price, 12);
  const isFav = favoriteIds.includes(product.id);
  const isCmp = compareIds.includes(product.id);
  const imgUrl = assetUrl(product.images[0]?.url);
  const title = pickText(product.name, lang);
  const isManga = product.product_type === "manga";
  const isBoxSet = (product.category_slug || "").includes("boxset") || (product.slug || "").includes("box");
  const isDark = variant === "dark";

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

  const secondaryBadge =
    !disc && product.badges.includes("hit")
      ? { label: t("badges.hit", "Хит"), cls: isDark ? "bg-white/15 text-white border border-white/15" : "bg-slate-900 text-white" }
      : null;

  const metaVol =
    isManga && product.attributes.volume_number != null && Number(product.attributes.volume_number) < 50
      ? t("product_page.vol", { n: String(product.attributes.volume_number) })
      : null;
  const metaLang = isManga && product.attributes.language != null ? String(product.attributes.language) : null;

  return (
    <Link
      to={`/products/${product.id}`}
      className={`group relative flex flex-col rounded-2xl border transition-all duration-200 overflow-hidden h-full ${
        isDark
          ? "bg-[#121826] border-white/10 hover:border-white/25 hover:bg-[#161D2D]"
          : "bg-surface border-line shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_10px_28px_-12px_rgba(15,23,42,0.16)] hover:border-slate-300 dark:hover:border-slate-600"
      }`}
    >
      {/* Image stage */}
      <div
        className={`relative w-full overflow-hidden flex items-center justify-center ${
          aspect === "portrait" ? "aspect-[3/4]" : "aspect-square"
        } ${
          isDark
            ? "bg-[#0D121D] p-3"
            : isManga
            ? "bg-[#F3F4F6] dark:bg-[#161D2B] p-2.5"
            : "bg-white dark:bg-[#161D2B] p-4"
        }`}
      >
        <img
          src={imgUrl}
          alt={title}
          loading="lazy"
          className={`w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.04] ${
            isManga ? "rounded-md shadow-[0_10px_24px_rgba(0,0,0,0.22)]" : ""
          }`}
        />

        {/* Restrained badges (max 1 badge on image, skip on box sets that already display −20% in artwork) */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start pointer-events-none">
          {disc > 0 && !isBoxSet && (
            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-crimson text-white">
              −{disc}%
            </span>
          )}
          {secondaryBadge && (
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${secondaryBadge.cls}`}>
              {secondaryBadge.label}
            </span>
          )}
        </div>

        {/* Subtle floating action icons */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleFav}
            aria-label={t("favorites")}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all border backdrop-blur-sm ${
              isFav
                ? "bg-crimson text-white border-crimson"
                : isDark
                ? "bg-slate-950/65 text-slate-200 border-white/15 hover:text-rose-400"
                : "bg-white/85 dark:bg-slate-900/80 text-slate-500 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:text-crimson"
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? "fill-current" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleCompare}
            aria-label={t("compare")}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all border backdrop-blur-sm ${
              isCmp
                ? "bg-primary text-white border-primary"
                : isDark
                ? "bg-slate-950/65 text-slate-200 border-white/15 hover:text-blue-400"
                : "bg-white/85 dark:bg-slate-900/80 text-slate-500 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:text-primary"
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
          </button>
        </div>

        {!product.in_stock && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center">
            <span className="px-3 py-1 rounded-full bg-surface text-ink text-xs font-semibold shadow">
              {t("card.out_of_stock")}
            </span>
          </div>
        )}
      </div>

      {/* Body — uniform row alignment across mixed tech & manga grids */}
      <div
        className={`flex flex-col flex-1 p-3.5 sm:p-4 gap-1.5 border-t ${
          isDark ? "border-white/10" : "border-line/70"
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 text-[11px] font-medium h-4 ${
            isDark ? "text-slate-400" : "text-ink-secondary"
          }`}
        >
          <span className="truncate">
            {product.brand}
            {metaVol ? ` · ${metaVol}` : ""}
            {metaLang ? ` · ${metaLang}` : ""}
          </span>
          <span
            className={`inline-flex items-center gap-1 shrink-0 font-semibold ${
              isDark ? "text-slate-200" : "text-ink"
            }`}
          >
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            {product.rating_avg.toFixed(1)}
          </span>
        </div>

        <h3
          className={`text-[13.5px] sm:text-sm font-semibold leading-snug line-clamp-2 min-h-[2.45rem] transition-colors ${
            isDark
              ? "text-white group-hover:text-blue-300"
              : "text-ink group-hover:text-primary"
          }`}
        >
          {title}
        </h3>

        <div className="mt-auto pt-2.5 space-y-2.5">
          <div>
            <div className="h-4">
              {oldPrice && oldPrice > price && (
                <span
                  className={`text-[12px] line-through tabular-nums ${
                    isDark ? "text-slate-400" : "text-ink-secondary"
                  }`}
                >
                  {formatPrice(oldPrice, lang)}
                </span>
              )}
            </div>
            <div
              className={`text-[17px] sm:text-lg font-extrabold tracking-tight tabular-nums leading-tight ${
                isDark ? "text-white" : "text-ink"
              }`}
            >
              {formatPrice(price, lang)}
            </div>
            <div
              className={`text-[11px] font-medium tabular-nums mt-0.5 ${
                isDark ? "text-slate-400" : "text-ink-secondary"
              }`}
            >
              {t("card.installment_from", { price: formatPrice(installment.monthly, lang) })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!product.in_stock}
            className={`w-full flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-[13px] font-semibold transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
              justAdded
                ? "bg-pine text-white"
                : isDark
                ? "bg-white/10 hover:bg-white text-white hover:text-slate-950 border border-white/10"
                : "bg-slate-100 hover:bg-slate-900 dark:bg-white/10 dark:hover:bg-primary text-ink hover:text-white"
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

export function ProductCardSkeleton({
  aspect = "square",
  variant = "light",
}: {
  aspect?: "square" | "portrait";
  variant?: "light" | "dark";
}) {
  const isDark = variant === "dark";
  return (
    <div
      className={`rounded-2xl border overflow-hidden animate-pulse ${
        isDark ? "bg-[#121826] border-white/10" : "bg-surface border-line"
      }`}
    >
      <div
        className={`${aspect === "portrait" ? "aspect-[3/4]" : "aspect-square"} ${
          isDark ? "bg-white/5" : "bg-muted"
        }`}
      />
      <div className="p-4 space-y-2.5">
        <div className={`h-3 w-1/2 rounded ${isDark ? "bg-white/10" : "bg-muted"}`} />
        <div className={`h-4 w-full rounded ${isDark ? "bg-white/10" : "bg-muted"}`} />
        <div className={`h-4 w-3/4 rounded ${isDark ? "bg-white/10" : "bg-muted"}`} />
        <div className={`h-6 w-2/3 rounded mt-3 ${isDark ? "bg-white/10" : "bg-muted"}`} />
        <div className={`h-10 w-full rounded-xl ${isDark ? "bg-white/10" : "bg-muted"}`} />
      </div>
    </div>
  );
}
