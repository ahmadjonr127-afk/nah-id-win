import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  ShieldCheck,
  User as UserIcon,
  XCircle,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { PaymentWidget } from "../components/PaymentWidget";
import { assetUrl, formatPrice, pickText } from "../lib/format";
import { Lang, Order, PaymentSummary } from "../types";

const STATUS_COLOR: Record<string, string> = {
  new: "bg-primary/15 text-primary",
  confirmed: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  in_progress: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  completed: "bg-pine/15 text-pine",
  cancelled: "bg-crimson/15 text-crimson",
  pending: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  paid: "bg-pine/15 text-pine",
  failed: "bg-crimson/15 text-crimson",
  refunded: "bg-slate-500/20 text-ink-secondary",
  requires_confirmation: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
};

export function OrderDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const qc = useQueryClient();

  const orderQ = useQuery({
    queryKey: ["order", id],
    enabled: !!id,
    queryFn: async () => (await api.get(`/orders/${id}`)).data as Order,
  });

  const verifyQ = useQuery({
    queryKey: ["order-verify", id],
    enabled: !!id && !!orderQ.data,
    queryFn: async () =>
      (await api.get(`/orders/${id}/payments/verify`)).data as {
        verified: boolean;
        payment_status: string;
        receipt: PaymentSummary | null;
        attempts: PaymentSummary[];
      },
  });

  if (orderQ.isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <div className="h-96 rounded-2xl bg-surface border border-line animate-pulse" />
      </div>
    );
  }

  if (orderQ.isError || !orderQ.data) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <XCircle className="w-12 h-12 text-crimson mx-auto" />
        <h1 className="text-xl font-extrabold text-ink">{t("order_page.not_found")}</h1>
        <Link to="/profile" className="ui-btn-primary">
          {t("orders")}
        </Link>
      </div>
    );
  }

  const order = orderQ.data;
  const verify = verifyQ.data;
  const needsCardPayment =
    order.status !== "cancelled" &&
    order.payment_method !== "cash" &&
    (order.payment_status === "pending" || order.payment_status === "failed");

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <Link to="/profile" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-secondary hover:text-primary">
        <ArrowLeft className="w-4 h-4" />
        {t("orders")}
      </Link>

      {/* Main header card */}
      <div className="ui-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-ink-secondary">{t("order_page.ws_label")}</p>
              {order.is_self_order && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-extrabold uppercase">
                  {t("order_page.your_order")}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink font-mono-num tracking-tight mt-0.5">
              #{order.order_number}
            </h1>
            <p className="text-xs text-ink-secondary mt-0.5">{new Date(order.created_at).toLocaleString()}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${STATUS_COLOR[order.status]}`}>
              {t(`statuses.${order.status}`)}
            </span>
            <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${STATUS_COLOR[order.payment_status]}`}>
              {t(`statuses.${order.payment_status}`)}
            </span>
          </div>
        </div>

        {/* Customer & delivery summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-canvas border border-line space-y-1">
            <div className="font-extrabold text-ink flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-primary" /> {t("order_page.recipient")}
            </div>
            <div className="font-bold text-ink">{order.contact_name}</div>
            <div className="text-ink-secondary font-mono-num">{order.contact_phone}</div>
            {order.customer_email && <div className="text-ink-secondary">{order.customer_email}</div>}
          </div>
          <div className="p-3.5 rounded-2xl bg-canvas border border-line space-y-1">
            <div className="font-extrabold text-ink flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-primary" /> {t("order_page.receiving")}
            </div>
            <div className="font-bold text-ink">
              {order.delivery_method === "delivery" ? t("order_page.delivery_courier") : t("order_page.delivery_pickup")}
            </div>
            {order.address && <div className="text-ink-secondary">{order.address}</div>}
            {order.comment && <div className="text-ink-secondary italic">«{order.comment}»</div>}
          </div>
        </div>

        {/* Verified Payment Receipt */}
        {verify?.receipt && (
          <div className="rounded-2xl bg-pine/10 border border-pine/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-pine text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="text-xs space-y-0.5">
                <div className="font-extrabold text-pine text-sm">
                  {verify.verified ? t("order_page.verified_title") : t("order_page.payment_status_title")}
                </div>
                <div className="text-ink font-semibold">
                  {verify.receipt.masked_card
                    ? `${(verify.receipt.card_brand || "").toUpperCase()} ${verify.receipt.masked_card}`
                    : verify.receipt.provider}{" "}
                  • {formatPrice(verify.receipt.amount, lang)}
                </div>
                <div className="text-ink-secondary font-mono-num">
                  Ref: {verify.receipt.transaction_ref}
                  {verify.receipt.signature_short ? ` • HMAC: ${verify.receipt.signature_short}…` : ""}
                </div>
              </div>
            </div>
            {verify.receipt.verified_at && (
              <div className="text-[11px] font-bold text-pine">
                {new Date(verify.receipt.verified_at).toLocaleString()}
              </div>
            )}
          </div>
        )}

        {/* Items */}
        <div className="space-y-2.5">
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-canvas border border-line">
              <img
                src={assetUrl(item.image_snapshot)}
                alt=""
                className="w-16 h-16 object-contain rounded-xl bg-white dark:bg-[#192438] p-1 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm text-ink truncate">{pickText(item.title_snapshot, lang)}</div>
                <div className="text-xs text-ink-secondary">
                  {item.variant_label_snapshot} • {item.quantity} × {formatPrice(item.unit_price_at_purchase, lang)}
                </div>
                {item.imei && (
                  <div className="text-[11px] font-mono-num font-bold text-pine mt-0.5">IMEI: {item.imei}</div>
                )}
              </div>
              <div className="font-extrabold text-sm text-ink tabular-nums shrink-0">
                {formatPrice(item.line_total, lang)}
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <dl className="border-t border-line pt-4 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-secondary">{t("cart_page.subtotal")}</dt>
            <dd className="font-bold tabular-nums">{formatPrice(order.subtotal, lang)}</dd>
          </div>
          {order.discount_amount > 0 && (
            <div className="flex justify-between text-pine">
              <dt>{t("cart_page.discount")} ({order.promo_code_snapshot})</dt>
              <dd className="font-bold tabular-nums">−{formatPrice(order.discount_amount, lang)}</dd>
            </div>
          )}
          {order.gift_wrap_fee > 0 && (
            <div className="flex justify-between">
              <dt className="text-ink-secondary">{t("cart_page.gift_wrap")}</dt>
              <dd className="font-bold tabular-nums">{formatPrice(order.gift_wrap_fee, lang)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-ink-secondary">{t("cart_page.delivery")}</dt>
            <dd className="font-bold tabular-nums">
              {order.delivery_fee === 0 ? t("cart_page.free") : formatPrice(order.delivery_fee, lang)}
            </dd>
          </div>
          <div className="flex justify-between text-xl font-extrabold border-t border-line pt-3">
            <dt>{t("cart_page.total")}</dt>
            <dd className="text-primary tabular-nums">{formatPrice(order.total, lang)}</dd>
          </div>
        </dl>
      </div>

      {/* Inline PaymentWidget if payment still required */}
      {needsCardPayment && (
        <PaymentWidget
          order={order}
          lang={lang}
          onPaid={() => {
            qc.invalidateQueries({ queryKey: ["order", id] });
            qc.invalidateQueries({ queryKey: ["order-verify", id] });
          }}
        />
      )}

      {/* Payment Attempts Log */}
      {verify && verify.attempts.length > 0 && (
        <div className="ui-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-ink">{t("order_page.attempts_title", { count: verify.attempts.length })}</h3>
          <div className="space-y-2 text-xs">
            {verify.attempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line">
                <div>
                  <span className="font-mono-num font-bold text-ink">{a.transaction_ref}</span>
                  {a.masked_card && <span className="ml-2 text-ink-secondary">{a.masked_card}</span>}
                  {a.failure_reason && <span className="ml-2 text-crimson font-bold">({a.failure_reason})</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${STATUS_COLOR[a.status] || "bg-muted"}`}>
                    {a.status}
                  </span>
                  <span className="font-bold tabular-nums">{formatPrice(a.amount, lang)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status Timeline */}
      <div className="ui-card p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
          <Package className="w-4 h-4 text-primary" />
          {t("order_page.history_title")}
        </h3>
        <div className="space-y-3">
          {order.status_history.map((h) => (
            <div key={h.id} className="flex items-start gap-2.5 text-xs">
              {h.to_status === "completed" ? (
                <CheckCircle2 className="w-4 h-4 text-pine shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-bold text-ink">{t(`statuses.${h.to_status}`)}</span>
                <span className="text-ink-secondary ml-2">({h.source})</span>
                {h.note && <span className="text-ink-secondary ml-2">— {h.note}</span>}
                <div className="text-[10.5px] text-ink-secondary">
                  {new Date(h.created_at).toLocaleString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
