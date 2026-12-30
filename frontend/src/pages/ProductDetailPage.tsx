import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Heart,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Star,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import {
  assetUrl,
  computeMonthlyInstallment,
  discountPercent,
  extractErrorMessage,
  formatPrice,
  pickText,
} from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Product, Review } from "../types";

export function ProductDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const {
    addGuestCartItem,
    setServerCart,
    favoriteIds,
    toggleFavoriteLocal,
    toggleCompare,
    pushToast,
  } = useShopStore();

  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [months, setMonths] = useState<3 | 6 | 12>(12);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const productQ = useQuery({
    queryKey: ["product", id],
    enabled: !!id,
    queryFn: async () => (await api.get(`/products/${id}`)).data as Product,
  });

  const reviewsQ = useQuery({
    queryKey: ["reviews", id],
    enabled: !!id,
    queryFn: async () => (await api.get(`/products/${id}/reviews`)).data as Review[],
  });

  const eligQ = useQuery({
    queryKey: ["review-eligibility", id, user?.id],
    enabled: !!id,
    queryFn: async () =>
      (await api.get(`/products/${id}/review-eligibility`)).data as {
        can_review: boolean;
        reason: "not_authenticated" | "not_purchased" | "already_reviewed" | "eligible";
        completed_orders_count: number;
      },
  });

  if (productQ.isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="h-[440px] rounded-lg bg-surface border border-line animate-pulse" />
      </div>
    );
  }

  if (productQ.isError || !productQ.data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-xl font-extrabold text-ink mb-4">{t("common.error")}</p>
        <Link to="/catalog" className="px-5 py-2.5 rounded-md bg-primary text-white font-bold text-sm">
          {t("cart_page.go_catalog")}
        </Link>
      </div>
    );
  }

  const product = productQ.data;
  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const price = activeVariant?.price ?? product.min_price;
  const oldPrice = activeVariant?.old_price ?? product.max_old_price;
  const disc = discountPercent(price, oldPrice);
  const inst = computeMonthlyInstallment(price, months);
  const isFav = favoriteIds.includes(product.id);
  const title = pickText(product.name, lang);

  const handleAdd = async () => {
    if (!activeVariant || activeVariant.stock <= 0) return;
    if (user) {
      try {
        const res = await api.post("/cart", {
          product_id: product.id,
          variant_id: activeVariant.id,
          quantity: 1,
        });
        setServerCart(res.data.items);
      } catch (e) {
        const { message } = extractErrorMessage(e);
        pushToast({ title: message, variant: "error" });
        return;
      }
    } else {
      addGuestCartItem(product, activeVariant.id, 1);
    }
    pushToast({ title: t("card.added"), description: `${title} (${activeVariant.label})`, variant: "success" });
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmittingReview(true);
    try {
      await api.post(`/products/${product.id}/reviews`, { rating, comment });
      setComment("");
      qc.invalidateQueries({ queryKey: ["reviews", id] });
      qc.invalidateQueries({ queryKey: ["review-eligibility", id, user?.id] });
      qc.invalidateQueries({ queryKey: ["product", id] });
      pushToast({ title: t("product_page.review_published"), variant: "success" });
    } catch (err) {
      const { code, message } = extractErrorMessage(err);
      pushToast({ title: t(`errors.${code}`, message), variant: "error" });
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 space-y-10">
      <Link
        to="/catalog"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-secondary hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t("common.back")}</span>
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Image gallery */}
        <div className="lg:col-span-5">
          <div className={`sticky top-28 rounded-3xl bg-white dark:bg-[#152036] border border-line shadow-card flex items-center justify-center p-6 overflow-hidden ${product.product_type === "manga" ? "aspect-[3/4]" : "aspect-square"}`}>
            <img
              src={assetUrl(product.images[0]?.url)}
              alt={title}
              className={`w-full h-full ${product.product_type === "manga" ? "object-contain rounded-md shadow-md" : "object-contain"}`}
            />
          </div>
        </div>

        {/* Info & Purchase Box */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink-secondary mb-2">
              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary">{product.brand}</span>
              <span className="inline-flex items-center gap-1 text-ink">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {product.rating_avg.toFixed(1)} ({reviewsQ.data?.length ?? 0} {t("card.reviews")})
              </span>
              {disc > 0 && (
                <span className="px-2 py-0.5 rounded bg-crimson text-white">−{disc}%</span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink leading-tight">{title}</h1>
          </div>

          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            {pickText(product.description, lang)}
          </p>

          {/* Variant Selector */}
          {product.variants.length > 0 && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary mb-2">
                {t("product_page.variant_label")}
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const active = v.id === activeVariant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`px-3.5 py-2 rounded-md border text-xs sm:text-sm font-bold transition-all ${
                        active
                          ? "border-primary bg-primary/10 text-primary shadow-sm"
                          : "border-line bg-surface text-ink hover:border-primary/40"
                      }`}
                    >
                      <span>{v.label}</span>
                      <span className="ml-2 text-ink-secondary font-semibold">
                        ({v.stock > 0 ? t("product_page.pcs", { n: v.stock }) : "0"})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Price + Installment Calculator Card */}
          <div className="ui-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                {oldPrice && oldPrice > price && (
                  <div className="text-sm text-ink-secondary line-through">
                    {formatPrice(oldPrice, lang)}
                  </div>
                )}
                <div className="text-3xl font-extrabold text-ink">{formatPrice(price, lang)}</div>
                <div className="text-xs font-bold mt-1 flex items-center gap-1.5 text-pine">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {activeVariant && activeVariant.stock > 0
                      ? `${t("card.in_stock")} (${activeVariant.stock})`
                      : t("card.out_of_stock")}
                  </span>
                </div>
              </div>

              {product.warranty_months && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-pine/10 text-pine text-xs font-bold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t("card.warranty", { months: product.warranty_months })}</span>
                </div>
              )}
            </div>

            {/* Installment calculator (3 / 6 / 12 months, remainder in last payment) */}
            <div className="rounded-md bg-canvas border border-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  {t("checkout.installment")}
                </span>
                <div className="flex gap-1">
                  {([3, 6, 12] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonths(m)}
                      className={`px-2.5 py-1 rounded text-xs font-bold ${
                        months === m ? "bg-primary text-white" : "bg-surface border border-line text-ink"
                      }`}
                    >
                      {t("checkout.months", { n: m })}
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-sm font-extrabold text-primary">
                {formatPrice(inst.monthly, lang)} {t("product_page.per_month", { n: months })}
              </div>
              {inst.last !== inst.monthly && (
                <div className="text-[11px] text-ink-secondary">
                  {t("checkout.last_payment_note", { price: formatPrice(inst.last, lang) })}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!activeVariant || activeVariant.stock <= 0}
                onClick={handleAdd}
                className="flex-1 min-w-[200px] flex items-center justify-center gap-2 rounded-md bg-primary hover:bg-primary-hover text-white font-bold py-3.5 px-5 transition-colors disabled:opacity-50"
              >
                <ShoppingBag className="w-5 h-5" />
                <span>{t("card.add_to_cart")}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const added = toggleFavoriteLocal(product.id);
                  if (user) {
                    if (added) await api.post(`/favorites/${product.id}`).catch(() => {});
                    else await api.delete(`/favorites/${product.id}`).catch(() => {});
                  }
                }}
                className={`px-4 rounded-md border flex items-center justify-center transition-colors ${
                  isFav
                    ? "bg-crimson text-white border-crimson"
                    : "bg-surface border-line text-ink hover:border-crimson"
                }`}
                aria-label={t("favorites")}
              >
                <Heart className={`w-5 h-5 ${isFav ? "fill-current" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = toggleCompare(product);
                  pushToast({
                    title: res.ok
                      ? t("card.compare_added")
                      : res.reason === "limit"
                      ? t("card.compare_limit")
                      : t("card.compare_mismatch"),
                    variant: res.ok ? "info" : "warning",
                  });
                }}
                className="px-4 rounded-md border border-line bg-surface text-ink hover:border-primary flex items-center justify-center"
                aria-label={t("compare")}
              >
                <Scale className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Specifications / Manga metadata */}
          <div className="ui-card p-5 sm:p-6">
            <h2 className="text-base font-extrabold text-ink mb-3">
              {product.product_type === "manga" ? t("product_page.specs_edition") : t("product_page.specs")}
            </h2>
            <dl className="divide-y divide-line text-sm">
              {Object.entries(product.attributes || {}).map(([k, v]) => (
                <div key={k} className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-ink-secondary capitalize">{k.replace(/_/g, " ")}</dt>
                  <dd className="font-bold text-ink text-right">{String(v)}</dd>
                </div>
              ))}
              <div className="py-2 flex items-center justify-between gap-4">
                <dt className="text-ink-secondary">SKU</dt>
                <dd className="font-mono text-xs font-bold text-ink">{activeVariant?.sku}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="ui-card p-5 sm:p-6 space-y-5">
        <h2 className="text-xl font-extrabold text-ink">
          {t("product_page.reviews_title", { count: reviewsQ.data?.length ?? 0 })}
        </h2>

        {!user ? (
          <div className="rounded-xl bg-canvas border border-line p-4 text-sm text-ink-secondary">
            <Link to="/login" className="text-primary font-bold hover:underline">
              {t("login")}
            </Link>{" "}
            {t("product_page.review_login_hint")}
          </div>
        ) : eligQ.data?.can_review ? (
          <form onSubmit={handleReviewSubmit} className="rounded-xl bg-canvas border border-line p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-ink-secondary">{t("product_page.rating")}</span>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-0.5"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-pine/10 text-pine px-2.5 py-0.5 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t("product_page.verified_purchase")}
              </span>
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              minLength={5}
              required
              rows={2}
              placeholder={t("product_page.review_placeholder")}
              className="ui-input"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="ui-btn-primary px-5 py-2.5 text-sm"
            >
              {t("product_page.submit_review")}
            </button>
          </form>
        ) : eligQ.data?.reason === "already_reviewed" ? (
          <div className="rounded-xl bg-pine/10 border border-pine/25 p-4 text-sm font-semibold text-pine flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t("product_page.already_reviewed")}</span>
          </div>
        ) : (
          <div className="rounded-xl bg-canvas border border-line p-4 text-sm text-ink-secondary flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              {t("product_page.review_rule_prefix")}
              <b className="text-ink">{t("product_page.review_rule_bold")}</b>
              {t("product_page.review_rule_suffix")}
            </span>
          </div>
        )}

        <div className="space-y-3">
          {(reviewsQ.data || []).length === 0 ? (
            <p className="text-sm text-ink-secondary">{t("product_page.no_reviews")}</p>
          ) : (
            reviewsQ.data!.map((rev) => (
              <div key={rev.id} className="border-t border-line pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-ink">{rev.user_name}</span>
                  <span className="text-xs text-ink-secondary">
                    {new Date(rev.created_at).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 my-1">
                  {Array.from({ length: rev.rating }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-sm text-ink-secondary">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
