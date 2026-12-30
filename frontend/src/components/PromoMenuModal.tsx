import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Copy, Gift, Sparkles, Tag, Trophy, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useShopStore } from "../stores/useShopStore";

interface BossPromoStored {
  code: string;
  discount_value: number;
  ends_at: string;
}

export function readValidBossPromo(): BossPromoStored | null {
  try {
    const raw = localStorage.getItem("kori_boss_promo");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BossPromoStored;
    if (!parsed?.code || !parsed?.ends_at) return null;
    if (new Date(parsed.ends_at).getTime() <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function PromoMenuModal() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const {
    promoModalOpen,
    promoAutoFillCode,
    savedPromoCode,
    setPromoModalOpen,
    setSavedPromoCode,
    pushToast,
  } = useShopStore();

  const [inputVal, setInputVal] = useState("");
  const [typingAuto, setTypingAuto] = useState(false);
  const [autoDone, setAutoDone] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const bossPromo = promoModalOpen ? readValidBossPromo() : null;

  // Typewriter auto-fill effect whenever opened with promoAutoFillCode (e.g. after beating the boss!)
  useEffect(() => {
    if (!promoModalOpen) {
      setTypingAuto(false);
      setAutoDone(false);
      return;
    }

    if (promoAutoFillCode) {
      const target = promoAutoFillCode.toUpperCase();
      setInputVal("");
      setTypingAuto(true);
      setAutoDone(false);
      let idx = 0;
      const timer = window.setInterval(() => {
        idx += 1;
        setInputVal(target.slice(0, idx));
        if (idx >= target.length) {
          window.clearInterval(timer);
          setTypingAuto(false);
          setAutoDone(true);
          setSavedPromoCode(target);
        }
      }, 95);
      return () => clearInterval(timer);
    }

    setInputVal(savedPromoCode || bossPromo?.code || "");
    setAutoDone(false);
  }, [promoModalOpen, promoAutoFillCode]);

  const applyCode = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) {
      setSavedPromoCode("");
      pushToast({ title: t("promo_menu.cleared"), variant: "info" });
      return;
    }
    setSavedPromoCode(clean);
    setInputVal(clean);
    setAutoDone(true);
    pushToast({ title: t("promo_menu.saved_toast", { code: clean }), variant: "success" });
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1500);
  };

  const validUntilDate = bossPromo
    ? new Date(bossPromo.ends_at).toLocaleDateString(i18n.language === "en" ? "en-US" : "ru-RU")
    : "";

  return (
    <AnimatePresence>
      {promoModalOpen && (
        <div className="fixed inset-0 z-[9800] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPromoModalOpen(false)}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="relative z-10 w-full max-w-md rounded-3xl bg-surface border border-line shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-line flex items-center justify-between bg-canvas/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Tag className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-ink text-base leading-tight">
                    {t("promo_menu.title")}
                  </h2>
                  <p className="text-[11px] text-ink-secondary">
                    {t("promo_menu.subtitle")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPromoModalOpen(false)}
                className="p-2 rounded-xl hover:bg-muted text-ink-secondary hover:text-ink"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Auto-unlocked Boss Reward Card */}
              {bossPromo && (
                <div className="rounded-2xl bg-[#04120B] border-2 border-[#00FF66]/80 p-4 text-white space-y-2 shadow-[0_0_24px_rgba(0,255,102,0.16)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#00FF66] uppercase tracking-wider">
                      <Trophy className="w-3.5 h-3.5 text-[#FACC15]" />
                      {t("promo_menu.boss_reward_label")}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#00FF66]/20 text-[#00FF66] text-[10px] font-mono-num font-extrabold">
                      −{bossPromo.discount_value}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xl font-extrabold tracking-[0.14em] text-[#FACC15]">
                      {bossPromo.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCode(bossPromo.code)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold"
                    >
                      {copiedCode === bossPromo.code ? <CheckCircle2 className="w-3.5 h-3.5 text-[#00FF66]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{t("promo_menu.copy")}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-200/90">
                    {t("boss.promo_weekly_note", { date: validUntilDate })}
                  </p>
                </div>
              )}

              {/* Promo Input with typewriter autofill visual */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyCode(inputVal);
                }}
                className="space-y-3"
              >
                <label className="text-xs font-bold text-ink-secondary flex items-center justify-between">
                  <span>{t("promo_menu.input_label")}</span>
                  {typingAuto && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-primary animate-pulse">
                      <Sparkles className="w-3 h-3" /> {t("promo_menu.auto_typing")}
                    </span>
                  )}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputVal}
                    onChange={(e) => {
                      setTypingAuto(false);
                      setInputVal(e.target.value.toUpperCase());
                    }}
                    placeholder="EYESLAYER / NEWYEAR"
                    className={`ui-input font-mono-num font-extrabold uppercase tracking-wider text-sm flex-1 min-w-0 ${
                      typingAuto ? "border-primary ring-4 ring-primary/15" : ""
                    }`}
                  />
                  <button
                    type="submit"
                    className="ui-btn-primary px-4 py-2.5 text-xs shrink-0"
                  >
                    {t("cart_page.apply")}
                  </button>
                </div>

                {(autoDone || savedPromoCode) && !typingAuto && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-pine/10 border border-pine/25 px-3.5 py-2.5 text-xs font-bold text-pine">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {t("promo_menu.active_note", { code: savedPromoCode || inputVal })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedPromoCode("");
                        setInputVal("");
                        setAutoDone(false);
                      }}
                      className="text-crimson hover:underline text-[11px]"
                    >
                      {t("cart_page.promo_removed")}
                    </button>
                  </div>
                )}
              </form>

              {/* Standard available promos */}
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                  <Gift className="w-3.5 h-3.5 text-crimson" />
                  {t("promo_menu.available_title")}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { code: "NEWYEAR", desc: t("home_page.promo_tech_title") },
                    { code: "JUJUTSU10", desc: t("home_page.promo_manga_title") },
                    { code: "ROCKBRO", desc: t("home_page.promo_rockbro_title") },
                  ].map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => applyCode(p.code)}
                      className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all ${
                        savedPromoCode === p.code
                          ? "border-primary bg-primary/8"
                          : "border-line bg-canvas hover:border-primary/40"
                      }`}
                    >
                      <div>
                        <div className="font-mono-num font-extrabold text-xs text-primary">{p.code}</div>
                        <div className="text-[11px] text-ink-secondary">{p.desc}</div>
                      </div>
                      <span className="text-[11px] font-bold text-ink">
                        {savedPromoCode === p.code ? "✓" : t("cart_page.apply")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPromoModalOpen(false);
                  navigate("/cart");
                }}
                className="ui-btn-primary w-full py-3 text-sm"
              >
                <span>{t("promo_menu.go_cart")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
