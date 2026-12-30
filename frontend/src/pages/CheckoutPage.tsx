import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Gift,
  Minus,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  Truck,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { PaymentWidget } from "../components/PaymentWidget";
import { formatUzPhoneDisplay, toUzPhoneE164 } from "../lib/cards";
import { assetUrl, extractErrorMessage, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Order, PublicSettings } from "../types";

export function CheckoutPage({ publicSettings }: { publicSettings?: PublicSettings }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const locState = (useLocation().state as { promoCode?: string; giftWrap?: boolean }) || {};
  const user = useAuthStore((s) => s.user);
  const { serverCart, setServerCart, pushToast, savedPromoCode, setSavedPromoCode } = useShopStore();

  const initialPromo = locState.promoCode || savedPromoCode;
  const [contactName, setContactName] = useState(user?.full_name || "");
  const [phoneDisplay, setPhoneDisplay] = useState(user?.phone ? formatUzPhoneDisplay(user.phone) : "+998 ");
  const [deliveryMethod, setDeliveryMethod] = useState<"delivery" | "pickup">("delivery");
  const [address, setAddress] = useState(
    user?.default_address || (user?.city ? t("checkout.city_prefix", { city: t(`cities.${user.city}`, user.city) }) : "")
  );
  const [comment, setComment] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"sandbox" | "installment" | "cash">("sandbox");
  const [months, setMonths] = useState<3 | 6 | 12>(12);
  const [promoDraft, setPromoDraft] = useState(initialPromo);
  const [appliedPromo, setAppliedPromo] = useState(initialPromo);
  const [giftWrap, setGiftWrap] = useState(Boolean(locState.giftWrap));
  const [submitting, setSubmitting] = useState(false);

  // Sync automatically if promo code is activated from the dedicated PromoMenuModal
  useEffect(() => {
    if (savedPromoCode && savedPromoCode !== appliedPromo) {
      setPromoDraft(savedPromoCode);
      setAppliedPromo(savedPromoCode);
    }
  }, [savedPromoCode]);

  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [idempotencyKey] = useState(() => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

  // Hydrate contact info if user restores session after page mount
  useEffect(() => {
    if (user && !contactName) setContactName(user.full_name);
    if (user && phoneDisplay.trim() === "+998") setPhoneDisplay(formatUzPhoneDisplay(user.phone));
    if (user?.default_address && !address) setAddress(user.default_address);
  }, [user?.id]);

  // Live server-authoritative order totals preview
  const cartFingerprint = serverCart.map((i) => `${i.variant_id}:${i.quantity}`).join(",");
  const previewQ = useQuery({
    queryKey: ["order-preview", cartFingerprint, deliveryMethod, giftWrap, appliedPromo, months],
    enabled: !!user && serverCart.length > 0 && !createdOrder,
    queryFn: async () =>
      (
        await api.post("/orders/preview", {
          delivery_method: deliveryMethod,
          gift_wrap: giftWrap,
          promo_code: appliedPromo || null,
          installment_months: months,
        })
      ).data as {
        subtotal: number;
        discount_amount: number;
        promo_code: string | null;
        promo_error: string | null;
        gift_wrap_fee: number;
        delivery_fee: number;
        total: number;
        installment_schedule: { months: number; monthly_payment: number; last_payment: number } | null;
      },
  });

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
          <CreditCard className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-ink">{t("checkout.title")}</h1>
        <p className="text-sm text-ink-secondary">
          {t("checkout.guest_desc")}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/login" state={{ from: "/checkout" }} className="ui-btn-primary px-6 py-3">
            {t("login")}
          </Link>
          <Link to="/register" state={{ from: "/checkout" }} className="ui-btn-ghost px-6 py-3">
            {t("register")}
          </Link>
        </div>
      </div>
    );
  }

  // Step 3: Order created, now run verified Card + 3DS Payment right inline!
  if (createdOrder) {
    return (
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="text-pine">{t("checkout.step1_done")}</span>
          <span className="text-ink-secondary">→</span>
          <span className="text-pine">{t("checkout.step2_created", { num: createdOrder.order_number })}</span>
          <span className="text-ink-secondary">→</span>
          <span className="text-primary">{t("checkout.step3_verify")}</span>
        </div>

        <PaymentWidget
          order={createdOrder}
          lang={lang}
          onPaid={(updated) => {
            qc.invalidateQueries({ queryKey: ["my-orders"] });
            navigate(`/orders/${updated.id}`);
          }}
        />

        <div className="text-center">
          <Link to={`/orders/${createdOrder.id}`} className="text-xs font-bold text-ink-secondary hover:text-primary hover:underline">
            {t("checkout.pay_later")}
          </Link>
        </div>
      </div>
    );
  }

  const changeQty = async (itemId: number | undefined, qty: number) => {
    if (!itemId || qty < 1) return;
    try {
      const res = await api.patch(`/cart/${itemId}`, { quantity: qty });
      setServerCart(res.data.items);
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const removeItem = async (itemId: number | undefined) => {
    if (!itemId) return;
    const res = await api.delete(`/cart/${itemId}`);
    setServerCart(res.data.items);
  };

  const localSubtotal = serverCart.reduce((s, i) => s + i.line_total, 0);
  const pv = previewQ.data;
  const subtotal = pv?.subtotal ?? localSubtotal;
  const discount = pv?.discount_amount ?? 0;
  const giftFee = pv?.gift_wrap_fee ?? (giftWrap ? (publicSettings?.gift_wrap_price ?? 35000) : 0);
  const deliveryFee = pv?.delivery_fee ?? 0;
  const total = pv?.total ?? Math.max(0, subtotal - discount + giftFee + deliveryFee);
  const inst = pv?.installment_schedule;

  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneE164 = toUzPhoneE164(phoneDisplay);
    if (!/^\+998\d{9}$/.test(phoneE164)) {
      pushToast({ title: t("checkout.err_phone"), variant: "error" });
      return;
    }
    if (deliveryMethod === "delivery" && !address.trim()) {
      pushToast({ title: t("checkout.err_address"), variant: "error" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(
        "/orders",
        {
          contact_name: contactName.trim(),
          contact_phone: phoneE164,
          delivery_method: deliveryMethod,
          address: deliveryMethod === "delivery" ? address.trim() : null,
          payment_method: paymentMethod,
          installment_months: paymentMethod === "installment" ? months : null,
          gift_wrap: giftWrap,
          promo_code: appliedPromo || null,
          comment: comment.trim() || null,
        },
        { headers: { "Idempotency-Key": idempotencyKey } }
      );
      const order = res.data as Order;
      setServerCart([]);
      qc.invalidateQueries({ queryKey: ["my-orders"] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      if (paymentMethod === "cash") {
        pushToast({ title: t("checkout.order_cash_ok", { num: order.order_number }), variant: "success" });
        navigate(`/orders/${order.id}`);
      } else {
        setCreatedOrder(order);
        pushToast({ title: t("checkout.order_created_3ds", { num: order.order_number }), variant: "info" });
      }
    } catch (err) {
      const { code, message } = extractErrorMessage(err);
      pushToast({ title: t(`errors.${code}`, message), variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  if (serverCart.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-ink">{t("cart_page.empty")}</h1>
        <p className="text-sm text-ink-secondary">{t("checkout.empty_desc")}</p>
        <Link to="/catalog" className="ui-btn-primary px-6 py-3">{t("cart_page.go_catalog")}</Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">{t("checkout.title")}</h1>
        <div className="flex items-center gap-2 text-xs font-bold mt-1.5">
          <span className="text-pine">{t("checkout.step1_done")}</span>
          <span className="text-ink-secondary">→</span>
          <span className="text-primary">{t("checkout.step2_active")}</span>
          <span className="text-ink-secondary">→</span>
          <span className="text-ink-secondary">{t("checkout.step3_idle")}</span>
        </div>
      </div>

      <form onSubmit={submitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left column: Contacts, Delivery, Payment Method */}
        <div className="lg:col-span-7 space-y-5">
          {/* Contacts */}
          <div className="ui-card p-5 sm:p-6 space-y-4">
            <h2 className="font-extrabold text-ink text-base">{t("checkout.contacts")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.full_name")}</label>
                <input required value={contactName} onChange={(e) => setContactName(e.target.value)} className="ui-input" />
              </div>
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.phone")}</label>
                <input
                  required
                  value={phoneDisplay}
                  onChange={(e) => setPhoneDisplay(formatUzPhoneDisplay(e.target.value))}
                  className="ui-input font-mono-num"
                />
              </div>
            </div>
          </div>

          {/* Delivery */}
          <div className="ui-card p-5 sm:p-6 space-y-4">
            <h2 className="font-extrabold text-ink text-base flex items-center gap-2">
              <Truck className="w-4 h-4 text-primary" /> {t("checkout.delivery_method")}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { v: "delivery" as const, label: t("checkout.delivery"), sub: t("checkout.delivery_sub") },
                { v: "pickup" as const, label: t("checkout.pickup"), sub: t("checkout.pickup_sub") },
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setDeliveryMethod(opt.v)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all ${
                    deliveryMethod === opt.v
                      ? "border-primary bg-primary/5"
                      : "border-line bg-canvas hover:border-primary/40"
                  }`}
                >
                  <div className="text-sm font-extrabold text-ink">{opt.label}</div>
                  <div className="text-[11px] text-ink-secondary mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>
            {deliveryMethod === "delivery" && (
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.address")}</label>
                <input
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={t("checkout.address_placeholder")}
                  className="ui-input"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.comment")}</label>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} className="ui-input" />
            </div>
          </div>

          {/* Payment Method */}
          <div className="ui-card p-5 sm:p-6 space-y-3.5">
            <h2 className="font-extrabold text-ink text-base flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-pine" /> {t("checkout.payment_method")}
            </h2>
            {[
              {
                v: "sandbox" as const,
                Icon: CreditCard,
                title: t("checkout.sandbox"),
                sub: t("checkout.sandbox_sub"),
              },
              {
                v: "installment" as const,
                Icon: CalendarClock,
                title: t("checkout.installment"),
                sub: t("checkout.installment_sub"),
              },
              {
                v: "cash" as const,
                Icon: Banknote,
                title: t("checkout.cash"),
                sub: t("checkout.cash_sub"),
              },
            ].map(({ v, Icon, title, sub }) => (
              <button
                key={v}
                type="button"
                onClick={() => setPaymentMethod(v)}
                className={`w-full text-left flex items-start gap-3.5 p-4 rounded-2xl border-2 transition-all ${
                  paymentMethod === v
                    ? "border-primary bg-primary/5"
                    : "border-line bg-canvas hover:border-primary/40"
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  paymentMethod === v ? "bg-primary text-white" : "bg-surface border border-line text-ink-secondary"
                }`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-extrabold text-ink">{title}</div>
                  <div className="text-xs text-ink-secondary mt-0.5">{sub}</div>
                </div>
                {paymentMethod === v && <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />}
              </button>
            ))}

            {paymentMethod === "installment" && (
              <div className="rounded-2xl bg-canvas border border-line p-4 space-y-2.5">
                <div className="flex gap-2">
                  {([3, 6, 12] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonths(m)}
                      className={`px-4 py-1.5 rounded-xl text-xs font-extrabold transition-all ${
                        months === m ? "bg-primary text-white shadow-sm" : "bg-surface border border-line text-ink"
                      }`}
                    >
                      {t("checkout.months", { n: m })}
                    </button>
                  ))}
                </div>
                {inst && (
                  <p className="text-xs font-bold text-primary">
                    {t("checkout.first_payment_note", {
                      first: formatPrice(inst.monthly_payment, lang),
                      last: formatPrice(inst.last_payment, lang),
                    })}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Unified LIVE Editable Cart & Server Totals */}
        <aside className="lg:col-span-5">
          <div className="sticky top-28 ui-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-ink text-base">
                {t("checkout.your_cart", { count: serverCart.reduce((s, i) => s + i.quantity, 0) })}
              </h2>
              <Link to="/cart" className="text-xs font-bold text-primary hover:underline">
                {t("checkout.expand")}
              </Link>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
              {serverCart.map((i) => (
                <div key={i.variant_id} className="flex items-center gap-3 p-2.5 rounded-xl bg-canvas border border-line/70">
                  <img
                    src={assetUrl(i.image_url)}
                    alt=""
                    className="w-14 h-14 object-contain rounded-lg bg-white dark:bg-[#192438] p-1 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-ink truncate">{pickText(i.title, lang)}</p>
                    <p className="text-[10.5px] text-ink-secondary">{i.variant_label}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="inline-flex items-center rounded-lg border border-line bg-surface">
                        <button type="button" onClick={() => changeQty(i.id, i.quantity - 1)} className="p-1 hover:text-primary">
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 text-[11px] font-extrabold tabular-nums">{i.quantity}</span>
                        <button type="button" onClick={() => changeQty(i.id, i.quantity + 1)} className="p-1 hover:text-primary">
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <button type="button" onClick={() => removeItem(i.id)} className="text-ink-secondary hover:text-crimson p-1">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-xs font-extrabold text-ink tabular-nums shrink-0">
                    {formatPrice(i.line_total, lang)}
                  </div>
                </div>
              ))}
            </div>

            {/* Promo input live */}
            <div className="border-t border-line pt-3 space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-primary absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoDraft}
                    onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                    placeholder="NEWYEAR / ROCKBRO / JUJUTSU10"
                    className="ui-input pl-8 font-mono-num uppercase text-xs font-bold py-2"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setAppliedPromo(promoDraft.trim())}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-primary text-white text-xs font-bold shrink-0"
                >
                  {t("checkout.ok")}
                </button>
              </div>
              {pv?.promo_code && (
                <div className="flex items-center justify-between text-xs font-bold text-pine bg-pine/10 px-3 py-1.5 rounded-lg">
                  <span>{pv.promo_code}: −{formatPrice(pv.discount_amount, lang)}</span>
                  <button type="button" onClick={() => { setAppliedPromo(""); setPromoDraft(""); setSavedPromoCode(""); }} className="text-crimson hover:underline">
                    {t("checkout.remove")}
                  </button>
                </div>
              )}
              {pv?.promo_error && (
                <p className="text-xs font-bold text-crimson">{pv.promo_error}</p>
              )}

              <label className="flex items-center justify-between text-xs font-bold text-ink p-2.5 rounded-xl bg-canvas border border-line cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-crimson" />
                  {t("cart_page.gift_wrap")}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-primary tabular-nums">+{formatPrice(publicSettings?.gift_wrap_price ?? 35000, lang)}</span>
                  <input type="checkbox" checked={giftWrap} onChange={(e) => setGiftWrap(e.target.checked)} className="w-4 h-4 accent-primary" />
                </span>
              </label>
            </div>

            <dl className="border-t border-line pt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">{t("cart_page.subtotal")}</dt>
                <dd className="font-bold tabular-nums">{formatPrice(subtotal, lang)}</dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-pine">
                  <dt>{t("cart_page.discount")}</dt>
                  <dd className="font-bold tabular-nums">−{formatPrice(discount, lang)}</dd>
                </div>
              )}
              {giftFee > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">{t("cart_page.gift_wrap")}</dt>
                  <dd className="font-bold tabular-nums">{formatPrice(giftFee, lang)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-ink-secondary">{t("cart_page.delivery")}</dt>
                <dd className="font-bold tabular-nums">{deliveryFee === 0 ? <span className="text-pine">{t("cart_page.free")}</span> : formatPrice(deliveryFee, lang)}</dd>
              </div>
              <div className="flex justify-between text-xl font-extrabold border-t border-line pt-3">
                <dt>{t("cart_page.total")}</dt>
                <dd className="text-primary tabular-nums">{formatPrice(total, lang)}</dd>
              </div>
            </dl>

            <button
              type="submit"
              disabled={submitting || serverCart.length === 0}
              className="ui-btn-primary w-full py-3.5 text-sm"
            >
              {submitting
                ? t("checkout.submitting")
                : paymentMethod === "cash"
                ? t("checkout.submit_cash")
                : t("checkout.submit_pay", {
                    price: formatPrice(paymentMethod === "installment" && inst ? inst.monthly_payment : total, lang),
                  })}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
