import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Lock,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import {
  BRAND_META,
  SANDBOX_TEST_CARDS,
  cleanDigits,
  detectBrand,
  formatCardNumber,
  formatExpiry,
  luhnCheck,
  parseExpiry,
} from "../lib/cards";
import { extractErrorMessage, formatPrice } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Order, PaymentSummary, SavedCard } from "../types";
import { CardBindModal } from "./CardBindModal";
import { OtpInput } from "./OtpInput";

interface PaymentWidgetProps {
  order: Order;
  lang: Lang;
  onPaid: (updatedOrder: Order, payment: PaymentSummary) => void;
}

export function PaymentWidget({ order, lang, onPaid }: PaymentWidgetProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const pushToast = useShopStore((s) => s.pushToast);

  const cardsQ = useQuery({
    queryKey: ["my-cards"],
    enabled: !!user,
    queryFn: async () => (await api.get("/cards")).data as SavedCard[],
  });
  const cards = cardsQ.data || [];

  const [mode, setMode] = useState<"saved" | "new">(cards.length > 0 ? "saved" : "new");
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);
  const [bindOpen, setBindOpen] = useState(false);

  // Inline card fields
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [holder, setHolder] = useState((user?.full_name || "").toUpperCase());
  const [saveCard, setSaveCard] = useState(true);

  // 3DS step
  const [pendingPay, setPendingPay] = useState<PaymentSummary | null>(null);
  const [maskedPhone, setMaskedPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const activeMode = cards.length > 0 && mode === "saved" ? "saved" : "new";
  const effectiveCardId =
    selectedCardId && cards.some((c) => c.id === selectedCardId)
      ? selectedCardId
      : cards.find((c) => c.is_default)?.id ?? cards[0]?.id ?? null;

  const chargeAmount =
    order.payment_method === "installment" && order.installment_schedule
      ? order.installment_schedule.monthly_payment
      : order.total;

  const digits = cleanDigits(cardNumber);
  const brand = detectBrand(digits);
  const luhnOk = digits.length === 16 ? luhnCheck(digits) : null;
  const expParsed = parseExpiry(expiry);

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const payload =
        activeMode === "saved" && effectiveCardId
          ? { card_id: effectiveCardId }
          : {
              inline_card: {
                card_number: digits,
                exp_month: expParsed.month,
                exp_year: expParsed.year,
                cvv: cleanDigits(cvv),
                holder_name: holder.trim() || "CARD HOLDER",
                save_card: saveCard,
              },
            };
      const res = await api.post(`/orders/${order.id}/payments/initiate`, payload);
      setPendingPay(res.data.payment);
      setMaskedPhone(res.data.masked_target || res.data.masked_phone || order.contact_phone);
      setOtp("");
      pushToast({ title: t("card_ui.toast_3ds_sent"), variant: "info" });
    } catch (err) {
      const { message } = extractErrorMessage(err);
      setErrorMsg(message);
      pushToast({ title: message, variant: "error" });
      qc.invalidateQueries({ queryKey: ["order", String(order.id)] });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm3ds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPay || otp.length !== 6) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.post(
        `/orders/${order.id}/payments/${pendingPay.id}/confirm`,
        { otp_code: otp }
      );
      qc.invalidateQueries({ queryKey: ["my-cards"] });
      qc.invalidateQueries({ queryKey: ["order", String(order.id)] });
      qc.invalidateQueries({ queryKey: ["order-verify", String(order.id)] });
      qc.invalidateQueries({ queryKey: ["my-orders"] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      pushToast({ title: t("card_ui.toast_pay_ok"), variant: "success" });
      onPaid(res.data.order, res.data.payment);
    } catch (err) {
      const { message } = extractErrorMessage(err);
      setErrorMsg(message);
      setOtp("");
      pushToast({ title: message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  if (pendingPay) {
    return (
      <form onSubmit={handleConfirm3ds} className="ui-card border-primary/35 p-6 space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
          <Smartphone className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-[11px] font-extrabold uppercase">
            <ShieldCheck className="w-3.5 h-3.5" /> {t("card_ui.sec_3ds_badge")}
          </span>
          <h3 className="text-xl font-extrabold text-ink">{t("card_ui.confirm_charge")}</h3>
          <p className="text-sm text-ink-secondary">
            {t("card_ui.charge_pre")}<span className="font-mono-num font-bold text-ink">{pendingPay.masked_card}</span>{t("card_ui.charge_mid")}
            <span className="font-extrabold text-primary">{formatPrice(pendingPay.amount, lang)}</span>.
            <br />{t("card_ui.charge_sent")}<span className="font-bold text-ink">{maskedPhone}</span>.
          </p>
        </div>

        <div className="rounded-2xl bg-primary/10 border border-primary/25 p-3.5 text-left max-w-md mx-auto text-xs text-ink">
          {t("card_ui.gmail_3ds_hint", { target: maskedPhone })}
        </div>

        <OtpInput value={otp} onChange={setOtp} disabled={loading} error={Boolean(errorMsg)} />

        {errorMsg && (
          <div className="rounded-xl bg-crimson/10 border border-crimson/25 p-3 text-xs font-bold text-crimson max-w-md mx-auto">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => { setPendingPay(null); setErrorMsg(null); setOtp(""); }}
            className="ui-btn-ghost flex-1"
          >
            {t("card_ui.change_card")}
          </button>
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="ui-btn-primary flex-1 py-3"
          >
            {loading ? t("card_ui.checking_code") : t("card_ui.confirm_pay")}
          </button>
        </div>
        <p className="text-[11px] font-mono-num text-ink-secondary">
          Ref: {pendingPay.transaction_ref}
        </p>
      </form>
    );
  }

  return (
    <div className="ui-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-extrabold text-ink flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" />
            <span>{t("card_ui.pay_order", { num: order.order_number })}</span>
          </h3>
          <p className="text-xs text-ink-secondary mt-0.5">
            {order.payment_method === "installment"
              ? t("card_ui.first_inst", { n: order.installment_months })
              : t("card_ui.pay_desc")}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-bold text-ink-secondary">{t("card_ui.to_charge")}</p>
          <p className="text-2xl font-extrabold text-primary tabular-nums">{formatPrice(chargeAmount, lang)}</p>
        </div>
      </div>

      {/* Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-line bg-canvas p-1 text-xs font-bold">
          {cards.length > 0 && (
            <button
              type="button"
              onClick={() => setMode("saved")}
              className={`px-3.5 py-2 rounded-lg transition-all ${
                activeMode === "saved" ? "bg-surface text-primary shadow-sm" : "text-ink-secondary hover:text-ink"
              }`}
            >
              {t("card_ui.my_cards", { count: cards.length })}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode("new")}
            className={`px-3.5 py-2 rounded-lg transition-all ${
              activeMode === "new" ? "bg-surface text-primary shadow-sm" : "text-ink-secondary hover:text-ink"
            }`}
          >
            {t("card_ui.new_card")}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setBindOpen(true)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <Plus className="w-3.5 h-3.5" /> {t("card_ui.bind_card")}
        </button>
      </div>

      <form onSubmit={handleInitiate} className="space-y-4">
        {activeMode === "saved" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cards.map((card) => {
              const selected = card.id === effectiveCardId;
              const lowBalance = card.demo_balance < chargeAmount;
              const meta = BRAND_META[card.brand] || BRAND_META.unknown;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardId(card.id)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all space-y-2 ${
                    selected
                      ? "border-primary bg-primary/5 shadow-sm"
                      : "border-line bg-canvas hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                      {meta.name}
                    </span>
                    {card.is_default && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface border border-line text-ink-secondary">
                        {t("card_ui.default_badge")}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-num font-bold text-sm text-ink">{card.masked_number}</div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-bold inline-flex items-center gap-1 ${lowBalance ? "text-crimson" : "text-pine"}`}>
                      <Wallet className="w-3.5 h-3.5" />
                      {formatPrice(card.demo_balance, lang)}
                    </span>
                    <span className="text-ink-secondary font-mono-num">
                      {String(card.exp_month).padStart(2, "0")}/{String(card.exp_year).slice(-2)}
                    </span>
                  </div>
                  {lowBalance && (
                    <p className="text-[10.5px] font-bold text-crimson">{t("card_ui.low_funds")}</p>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-canvas border border-line p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink-secondary">
                <Sparkles className="w-3.5 h-3.5 text-gold" />
                <span>{t("card_ui.sandbox_short")}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SANDBOX_TEST_CARDS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setCardNumber(formatCardNumber(p.number));
                      setExpiry(p.exp);
                      setCvv(p.cvv);
                      setHolder(p.holder);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                      p.tone === "decline"
                        ? "bg-crimson/5 border-crimson/30 text-crimson"
                        : p.tone === "low"
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"
                        : "bg-surface border-line text-ink hover:border-primary"
                    }`}
                  >
                    {p.tone === "decline"
                      ? t("card_ui.preset_decline")
                      : p.tone === "low"
                      ? t("card_ui.preset_low")
                      : p.label.split(" • ")[0]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-ink-secondary">{t("card_ui.card_number")}</label>
                {luhnOk === true && (
                  <span className="text-[11px] font-bold text-pine inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {brand.toUpperCase()}
                  </span>
                )}
                {luhnOk === false && (
                  <span className="text-[11px] font-bold text-crimson">{t("card_ui.luhn_error_short")}</span>
                )}
              </div>
              <input
                required
                value={cardNumber}
                onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                placeholder="8600 4901 2345 6782"
                className="ui-input font-mono-num font-bold tracking-wider"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">{t("card_ui.exp_short")}</label>
                <input
                  required
                  value={expiry}
                  onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                  placeholder="12/29"
                  className="ui-input font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">CVV</label>
                <input
                  required
                  type="password"
                  maxLength={3}
                  value={cvv}
                  onChange={(e) => setCvv(cleanDigits(e.target.value).slice(0, 3))}
                  placeholder="•••"
                  className="ui-input font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-ink-secondary block mb-1">{t("card_ui.holder")}</label>
                <input
                  required
                  value={holder}
                  onChange={(e) => setHolder(e.target.value.toUpperCase())}
                  placeholder="NAME"
                  className="ui-input uppercase font-semibold"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={saveCard}
                onChange={(e) => setSaveCard(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span>{t("card_ui.save_card")}</span>
            </label>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-crimson/10 border border-crimson/25 p-3.5 flex items-start gap-2.5 text-xs font-bold text-crimson">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || (activeMode === "saved" && !effectiveCardId)}
          className="ui-btn-primary w-full py-3.5 text-sm"
        >
          <Lock className="w-4 h-4" />
          <span>{loading ? t("card_ui.checking_balance") : t("card_ui.pay_amount", { price: formatPrice(chargeAmount, lang) })}</span>
        </button>
      </form>

      <CardBindModal
        open={bindOpen}
        onClose={() => setBindOpen(false)}
        defaultHolder={user?.full_name || ""}
        onBound={(newCard) => {
          qc.invalidateQueries({ queryKey: ["my-cards"] });
          setSelectedCardId(newCard.id);
          setMode("saved");
        }}
      />
    </div>
  );
}
