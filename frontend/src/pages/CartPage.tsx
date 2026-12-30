import { ArrowRight, Gift, Minus, Plus, ShieldCheck, ShoppingCart, Tag, Trash2, Truck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, extractErrorMessage, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, PublicSettings } from "../types";

export function CartPage({ publicSettings }: { publicSettings?: PublicSettings }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const {
    guestCart,
    serverCart,
    updateGuestQty,
    removeGuestItem,
    clearGuestCart,
    setServerCart,
    pushToast,
    savedPromoCode,
    setSavedPromoCode,
    setPromoModalOpen,
  } = useShopStore();

  const items = user ? serverCart : guestCart;
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);

  const [promoCode, setPromoCode] = useState(savedPromoCode);
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [giftWrap, setGiftWrap] = useState(false);
  const autoTriedRef = useRef(false);

  // Sync automatically if user applies promo inside the separate PromoMenuModal
  useEffect(() => {
    if (savedPromoCode && savedPromoCode !== promoCode) {
      setPromoCode(savedPromoCode);
      autoTriedRef.current = false;
    }
  }, [savedPromoCode]);

  // Auto-validate saved/unlocked promo code once items are loaded
  useEffect(() => {
    if (!promoCode.trim() || items.length === 0 || appliedPromo || autoTriedRef.current) return;
    autoTriedRef.current = true;
    api
      .post("/promo/validate", {
        code: promoCode.trim(),
        items: items.map((i) => ({ product_id: i.product_id, variant_id: i.variant_id, quantity: i.quantity })),
      })
      .then((res) => {
        setAppliedPromo({ code: res.data.code, discount: res.data.discount_amount });
      })
      .catch(() => {
        // leave silently if not applicable to current cart items
      });
  }, [promoCode, items.length]);

  const freeThreshold = publicSettings?.free_delivery_threshold ?? 1000000;
  const remaining = Math.max(0, freeThreshold - subtotal);
  const giftFee = giftWrap ? (publicSettings?.gift_wrap_price ?? 35000) : 0;
  const deliveryFee = remaining === 0 ? 0 : (publicSettings?.delivery_fee ?? 25000);
  const discount = appliedPromo?.discount ?? 0;
  const total = Math.max(0, subtotal - discount + giftFee + deliveryFee);

  const changeQty = async (itemId: number | undefined, variantId: number, qty: number) => {
    if (qty < 1) return;
    if (user && itemId) {
      try {
        const res = await api.patch(`/cart/${itemId}`, { quantity: qty });
        setServerCart(res.data.items);
      } catch (e) {
        pushToast({ title: extractErrorMessage(e).message, variant: "error" });
      }
    } else {
      updateGuestQty(variantId, qty);
    }
  };

  const removeItem = async (itemId: number | undefined, variantId: number) => {
    if (user && itemId) {
      const res = await api.delete(`/cart/${itemId}`);
      setServerCart(res.data.items);
    } else {
      removeGuestItem(variantId);
    }
  };

  const clearAll = async () => {
    if (user) {
      await api.delete("/cart");
      setServerCart([]);
    } else {
      clearGuestCart();
    }
    setAppliedPromo(null);
  };

  const applyPromo = async () => {
    if (!promoCode.trim()) return;
    try {
      const res = await api.post("/promo/validate", {
        code: promoCode.trim(),
        items: items.map((i) => ({
          product_id: i.product_id,
          variant_id: i.variant_id,
          quantity: i.quantity,
        })),
      });
      setAppliedPromo({ code: res.data.code, discount: res.data.discount_amount });
      pushToast({ title: `${t("cart_page.promo_applied")}: ${res.data.code}`, variant: "success" });
    } catch (e) {
      const { code, message } = extractErrorMessage(e);
      setAppliedPromo(null);
      pushToast({ title: t(`errors.${code}`, message), variant: "error" });
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-20 h-20 rounded-3xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
          <ShoppingCart className="w-10 h-10" />
        </div>
        <h1 className="text-2xl font-extrabold text-ink">{t("cart_page.empty")}</h1>
        <p className="text-sm text-ink-secondary">{t("cart_page.empty_desc")}</p>
        <Link to="/catalog" className="ui-btn-primary px-7 py-3">
          {t("cart_page.go_catalog")}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      {/* Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">{t("cart_page.title")}</h1>
          <div className="flex items-center gap-2 text-xs font-bold mt-1.5">
            <span className="text-primary">{t("cart_page.step1")}</span>
            <span className="text-ink-secondary">→</span>
            <span className="text-ink-secondary">{t("cart_page.step2")}</span>
            <span className="text-ink-secondary">→</span>
            <span className="text-ink-secondary">{t("cart_page.step3")}</span>
          </div>
        </div>
        <button
          onClick={clearAll}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-crimson/25 text-xs font-bold text-crimson hover:bg-crimson/10 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t("cart_page.clear")}</span>
        </button>
      </div>

      {/* Free delivery banner */}
      <div className="ui-card p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-ink">
          <Truck className={`w-4 h-4 ${remaining === 0 ? "text-pine" : "text-primary"}`} />
          {remaining === 0 ? (
            <span className="text-pine">{t("cart_page.free_unlocked")}</span>
          ) : (
            <span>{t("cart_page.add_more_pre")}<span className="text-primary">{formatPrice(remaining, lang)}</span>{t("cart_page.add_more_post")}</span>
          )}
        </div>
        <div className="h-2 rounded-full bg-muted overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${remaining === 0 ? "bg-pine" : "bg-primary"}`}
            style={{ width: `${Math.min(100, Math.round((subtotal / Math.max(1, freeThreshold)) * 100))}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-3">
          {items.map((item) => (
            <div key={item.variant_id} className="ui-card flex gap-4 p-4 sm:p-5">
              <Link
                to={`/products/${item.product_id}`}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white dark:bg-[#192438] border border-line/60 p-2 shrink-0 flex items-center justify-center"
              >
                <img src={assetUrl(item.image_url)} alt="" className="w-full h-full object-contain" />
              </Link>
              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-ink-secondary">{item.brand}</span>
                    <Link
                      to={`/products/${item.product_id}`}
                      className="block text-sm sm:text-base font-bold text-ink hover:text-primary line-clamp-2"
                    >
                      {pickText(item.title, lang)}
                    </Link>
                    <p className="text-xs text-ink-secondary mt-0.5">{item.variant_label}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id, item.variant_id)}
                    className="p-2 rounded-xl hover:bg-crimson/10 text-ink-secondary hover:text-crimson transition-colors"
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-xl border border-line bg-canvas">
                    <button
                      type="button"
                      onClick={() => changeQty(item.id, item.variant_id, item.quantity - 1)}
                      className="p-2 hover:text-primary"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="px-3.5 text-sm font-extrabold tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => changeQty(item.id, item.variant_id, item.quantity + 1)}
                      className="p-2 hover:text-primary"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-extrabold text-ink tabular-nums">
                      {formatPrice(item.line_total, lang)}
                    </div>
                    <div className="text-[11px] text-ink-secondary tabular-nums">
                      {t("cart_page.unit_price", { price: formatPrice(item.unit_price, lang) })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary */}
        <aside className="lg:col-span-4">
          <div className="sticky top-28 ui-card p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-ink-secondary flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  <span>{t("cart_page.promo_label")}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPromoModalOpen(true)}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  {t("promo_menu.open_btn")}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase();
                    setPromoCode(v);
                    setSavedPromoCode(v);
                  }}
                  placeholder="NEWYEAR"
                  className="ui-input font-mono-num font-bold uppercase text-xs flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={applyPromo}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-primary text-white text-xs font-bold shrink-0"
                >
                  {t("cart_page.apply")}
                </button>
              </div>
              {appliedPromo && (
                <div className="mt-2 flex items-center justify-between text-xs font-bold text-pine bg-pine/10 px-3 py-2 rounded-xl">
                  <span>{appliedPromo.code}: −{formatPrice(appliedPromo.discount, lang)}</span>
                  <button
                    onClick={() => {
                      setAppliedPromo(null);
                      setSavedPromoCode("");
                      setPromoCode("");
                    }}
                    className="text-crimson hover:underline"
                  >
                    {t("cart_page.promo_removed")}
                  </button>
                </div>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-line bg-canvas cursor-pointer">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Gift className="w-4 h-4 text-crimson shrink-0" />
                <span>{t("cart_page.gift_wrap")}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-extrabold text-primary tabular-nums">
                  +{formatPrice(publicSettings?.gift_wrap_price ?? 35000, lang)}
                </span>
                <input
                  type="checkbox"
                  checked={giftWrap}
                  onChange={(e) => setGiftWrap(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
              </div>
            </label>

            <dl className="space-y-2.5 text-sm border-t border-line pt-4">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">{t("cart_page.subtotal")}</dt>
                <dd className="font-bold text-ink tabular-nums">{formatPrice(subtotal, lang)}</dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-pine">
                  <dt>{t("cart_page.discount")}</dt>
                  <dd className="font-bold tabular-nums">−{formatPrice(discount, lang)}</dd>
                </div>
              )}
              {giftWrap && (
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">{t("cart_page.gift_wrap")}</dt>
                  <dd className="font-bold text-ink tabular-nums">{formatPrice(giftFee, lang)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-ink-secondary">{t("cart_page.delivery")}</dt>
                <dd className="font-bold text-ink tabular-nums">
                  {deliveryFee === 0 ? <span className="text-pine">{t("cart_page.free")}</span> : formatPrice(deliveryFee, lang)}
                </dd>
              </div>
              <div className="flex justify-between text-xl font-extrabold border-t border-line pt-3">
                <dt>{t("cart_page.total")}</dt>
                <dd className="text-primary tabular-nums">{formatPrice(total, lang)}</dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() =>
                navigate("/checkout", {
                  state: { promoCode: appliedPromo?.code || "", giftWrap },
                })
              }
              className="ui-btn-primary w-full py-3.5 text-sm"
            >
              <span>{t("cart_page.go_checkout")}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <p className="text-[11px] text-ink-secondary flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-pine" />
              {t("cart_page.secured_3ds")}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
