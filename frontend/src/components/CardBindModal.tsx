import { useState } from "react";
import { CheckCircle2, CreditCard, Lock, ShieldCheck, Smartphone, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import {
  CardTheme,
  SANDBOX_TEST_CARDS,
  cleanDigits,
  detectBrand,
  formatCardNumber,
  formatExpiry,
  luhnCheck,
  parseExpiry,
} from "../lib/cards";
import { extractErrorMessage } from "../lib/format";
import { useShopStore } from "../stores/useShopStore";
import { SavedCard } from "../types";
import { BankCardVisual } from "./BankCardVisual";
import { OtpInput } from "./OtpInput";

interface CardBindModalProps {
  open: boolean;
  onClose: () => void;
  onBound: (card: SavedCard) => void;
  defaultHolder?: string;
}

const THEMES: Array<{ id: CardTheme; dot: string }> = [
  { id: "cobalt", dot: "bg-blue-600" },
  { id: "emerald", dot: "bg-emerald-600" },
  { id: "obsidian", dot: "bg-slate-800" },
  { id: "crimson", dot: "bg-rose-600" },
  { id: "gold", dot: "bg-amber-500" },
];

export function CardBindModal({ open, onClose, onBound, defaultHolder = "" }: CardBindModalProps) {
  const { t } = useTranslation();
  const pushToast = useShopStore((s) => s.pushToast);

  const [step, setStep] = useState<"details" | "otp">("details");
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [holder, setHolder] = useState(defaultHolder.toUpperCase());
  const [theme, setTheme] = useState<CardTheme>("cobalt");
  const [loading, setLoading] = useState(false);

  const [pendingCard, setPendingCard] = useState<SavedCard | null>(null);
  const [maskedPhone, setMaskedPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);

  if (!open) return null;

  const digits = cleanDigits(cardNumber);
  const brand = detectBrand(digits);
  const luhnOk = digits.length === 16 ? luhnCheck(digits) : null;
  const expParsed = parseExpiry(expiry);

  const resetAndClose = () => {
    setStep("details");
    setCardNumber("");
    setExpiry("");
    setCvv("");
    setOtp("");
    setOtpError(null);
    setPendingCard(null);
    onClose();
  };

  const applyPreset = (p: (typeof SANDBOX_TEST_CARDS)[number]) => {
    setCardNumber(formatCardNumber(p.number));
    setExpiry(p.exp);
    setCvv(p.cvv);
    setHolder(p.holder);
    setTheme(p.brand === "humo" ? "emerald" : p.brand === "visa" ? "obsidian" : p.brand === "mastercard" ? "crimson" : "cobalt");
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (digits.length !== 16 || !luhnOk) {
      pushToast({ title: t("card_ui.toast_luhn"), variant: "error" });
      return;
    }
    if (!expParsed.valid) {
      pushToast({ title: t("card_ui.toast_exp"), variant: "error" });
      return;
    }
    if (cleanDigits(cvv).length !== 3) {
      pushToast({ title: t("card_ui.toast_cvv"), variant: "error" });
      return;
    }
    setLoading(true);
    try {
      const res = await api.post("/cards/bind/start", {
        card_number: digits,
        exp_month: expParsed.month,
        exp_year: expParsed.year,
        cvv: cleanDigits(cvv),
        holder_name: holder.trim() || "CARD HOLDER",
        card_theme: theme,
      });
      setPendingCard(res.data.card);
      setMaskedPhone(res.data.masked_target || res.data.masked_phone);
      setStep("otp");
      pushToast({ title: t("card_ui.toast_otp_sent"), variant: "info" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCard || otp.length !== 6) return;
    setLoading(true);
    setOtpError(null);
    try {
      const res = await api.post(`/cards/${pendingCard.id}/bind/confirm`, { code: otp });
      pushToast({ title: t("card_ui.toast_card_bound"), variant: "success" });
      onBound(res.data as SavedCard);
      resetAndClose();
    } catch (err) {
      const msg = extractErrorMessage(err).message;
      setOtpError(msg);
      setOtp("");
      pushToast({ title: msg, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="relative w-full max-w-lg rounded-3xl bg-surface border border-line shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-ink text-base leading-tight">
                {step === "details" ? t("card_ui.bind_title") : t("card_ui.otp_title")}
              </h3>
              <p className="text-[11px] text-ink-secondary">
                {t("card_ui.tokenized_note")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-2 rounded-xl hover:bg-muted text-ink-secondary hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {step === "details" ? (
            <form onSubmit={handleStart} className="space-y-4">
              {/* Live visual card preview */}
              <BankCardVisual
                brand={brand}
                maskedNumber={cardNumber || "8600 •••• •••• ••••"}
                expLabel={expiry || "12/29"}
                holderName={holder || "TIMUR ALIEV"}
                theme={theme}
                compact
              />

              {/* Theme dots + sandbox presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-ink-secondary mr-1">{t("card_ui.design")}</span>
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className={`w-5 h-5 rounded-full ${t.dot} transition-transform ${
                        theme === t.id ? "ring-2 ring-offset-2 ring-primary scale-110 dark:ring-offset-surface" : "opacity-65 hover:opacity-100"
                      }`}
                      aria-label={t.id}
                    />
                  ))}
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-pine bg-pine/10 px-2 py-0.5 rounded-full">
                  <Lock className="w-3 h-3" /> Luhn + Token
                </span>
              </div>

              {/* Sandbox test card quick fill */}
              <div className="rounded-xl bg-canvas border border-line p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-ink-secondary uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5 text-gold" />
                  <span>{t("card_ui.sandbox_fill")}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SANDBOX_TEST_CARDS.slice(0, 4).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className="px-2.5 py-1 rounded-lg bg-surface border border-line hover:border-primary text-[11px] font-bold text-ink transition-colors"
                    >
                      {p.label.split(" • ")[0]}
                    </button>
                  ))}
                  {SANDBOX_TEST_CARDS.slice(4).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                        p.tone === "decline"
                          ? "bg-crimson/5 border-crimson/30 text-crimson hover:bg-crimson/10"
                          : "bg-gold/10 border-gold/40 text-amber-700 dark:text-amber-300 hover:bg-gold/20"
                      }`}
                    >
                      {p.tone === "decline" ? t("card_ui.preset_decline") : t("card_ui.preset_low")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-ink-secondary">{t("card_ui.card_number")}</label>
                    {luhnOk === true && (
                      <span className="text-[11px] font-bold text-pine inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {t("card_ui.valid", { brand: brand.toUpperCase() })}
                      </span>
                    )}
                    {luhnOk === false && (
                      <span className="text-[11px] font-bold text-crimson">{t("card_ui.luhn_error_long")}</span>
                    )}
                  </div>
                  <input
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                    placeholder="8600 4901 2345 6782"
                    className="ui-input font-mono-num text-base font-bold tracking-wider"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-ink-secondary block mb-1">{t("card_ui.exp_label")}</label>
                    <input
                      required
                      value={expiry}
                      onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                      placeholder="12/29"
                      className="ui-input font-mono-num font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-ink-secondary block mb-1">CVV / CVC</label>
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
                </div>

                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">{t("card_ui.holder_label")}</label>
                  <input
                    required
                    value={holder}
                    onChange={(e) => setHolder(e.target.value.toUpperCase())}
                    placeholder="TIMUR ALIEV"
                    className="ui-input uppercase font-semibold tracking-wide"
                  />
                </div>
              </div>

              <button type="submit" disabled={loading} className="ui-btn-primary w-full py-3.5 text-sm">
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? t("card_ui.checking_card") : t("card_ui.continue_otp")}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-5 text-center">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
                <Smartphone className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h4 className="text-lg font-extrabold text-ink">{t("card_ui.enter_otp_title")}</h4>
                <p className="text-sm text-ink-secondary">
                  {t("card_ui.sent_otp_pre")}<span className="font-bold text-ink">{maskedPhone}</span>{t("card_ui.sent_otp_mid")}
                  <span className="font-mono-num font-bold text-ink">•••• {pendingCard?.last4}</span>
                </p>
              </div>

              <div className="rounded-xl bg-primary/10 border border-primary/25 p-3.5 text-left text-xs text-ink">
                {t("card_ui.gmail_hint", { target: maskedPhone })}
              </div>

              <OtpInput value={otp} onChange={setOtp} disabled={loading} error={Boolean(otpError)} />
              {otpError && <p className="text-xs font-bold text-crimson">{otpError}</p>}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep("details")}
                  className="ui-btn-ghost flex-1"
                >
                  {t("common.back")}
                </button>
                <button
                  type="submit"
                  disabled={loading || otp.length !== 6}
                  className="ui-btn-primary flex-1 py-3"
                >
                  {loading ? t("card_ui.checking") : t("card_ui.confirm_card")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
