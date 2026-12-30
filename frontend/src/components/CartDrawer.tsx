import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, Truck, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, extractErrorMessage, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, PublicSettings } from "../types";

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  publicSettings?: PublicSettings;
}

export function CartDrawer({ open, onClose, publicSettings }: CartDrawerProps) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const {
    guestCart,
    serverCart,
    updateGuestQty,
    removeGuestItem,
    setServerCart,
    pushToast,
  } = useShopStore();

  const items = user ? serverCart : guestCart;
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const freeThreshold = publicSettings?.free_delivery_threshold ?? 1000000;
  const remaining = Math.max(0, freeThreshold - subtotal);
  const progress = Math.min(100, Math.round((subtotal / Math.max(1, freeThreshold)) * 100));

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

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-md bg-surface h-full shadow-2xl border-l border-line flex flex-col"
          >
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-ink text-base leading-tight">{t("cart_page.title")}</h2>
                  <p className="text-[11px] text-ink-secondary">
                    {t("cart_page.pcs", { n: items.reduce((s, i) => s + i.quantity, 0) })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-muted text-ink-secondary hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length > 0 && (
              <div className="px-5 py-3 bg-canvas/80 border-b border-line space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink">
                  <Truck className={`w-4 h-4 shrink-0 ${remaining === 0 ? "text-pine" : "text-primary"}`} />
                  {remaining === 0 ? (
                    <span className="text-pine">{t("cart_page.free_unlocked_short")}</span>
                  ) : (
                    <span>
                      {t("cart_page.free_remaining_pre")}<span className="text-primary">{formatPrice(remaining, lang)}</span>{t("cart_page.free_remaining_post")}
                    </span>
                  )}
                </div>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${remaining === 0 ? "bg-pine" : "bg-primary"}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                    <ShoppingBag className="w-8 h-8" />
                  </div>
                  <p className="font-extrabold text-ink">{t("cart_page.empty")}</p>
                  <p className="text-xs text-ink-secondary max-w-[220px]">{t("cart_page.empty_desc")}</p>
                  <Link
                    to="/catalog"
                    onClick={onClose}
                    className="ui-btn-primary text-xs px-5 py-2.5"
                  >
                    {t("cart_page.go_catalog")}
                  </Link>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.variant_id}
                    className="flex gap-3 p-3 rounded-2xl bg-canvas/70 border border-line"
                  >
                    <Link
                      to={`/products/${item.product_id}`}
                      onClick={onClose}
                      className="w-16 h-16 rounded-xl bg-white dark:bg-[#192438] p-1.5 shrink-0 flex items-center justify-center border border-line/60"
                    >
                      <img src={assetUrl(item.image_url)} alt="" className="w-full h-full object-contain" />
                    </Link>
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/products/${item.product_id}`}
                            onClick={onClose}
                            className="text-xs font-bold text-ink hover:text-primary line-clamp-2"
                          >
                            {pickText(item.title, lang)}
                          </Link>
                          <p className="text-[10.5px] text-ink-secondary">{item.variant_label}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id, item.variant_id)}
                          className="p-1 text-ink-secondary hover:text-crimson"
                          aria-label="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-lg border border-line bg-surface">
                          <button
                            type="button"
                            onClick={() => changeQty(item.id, item.variant_id, item.quantity - 1)}
                            className="p-1 hover:text-primary"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-extrabold tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => changeQty(item.id, item.variant_id, item.quantity + 1)}
                            className="p-1 hover:text-primary"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-xs font-extrabold text-ink tabular-nums">
                          {formatPrice(item.line_total, lang)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {items.length > 0 && (
              <div className="p-5 border-t border-line bg-surface space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink-secondary">{t("cart_page.subtotal")}</span>
                  <span className="text-xl font-extrabold text-ink tabular-nums">{formatPrice(subtotal, lang)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/checkout");
                  }}
                  className="ui-btn-primary w-full py-3.5 text-sm"
                >
                  <span>{t("cart_page.pay_and_checkout")}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/cart");
                  }}
                  className="ui-btn-ghost w-full py-2.5 text-xs"
                >
                  {t("cart_page.open_full_cart")}
                </button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
