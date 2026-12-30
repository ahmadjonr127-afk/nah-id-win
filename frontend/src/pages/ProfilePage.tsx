import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  KeyRound,
  Package,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  User as UserIcon,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { BankCardVisual } from "../components/BankCardVisual";
import { CardBindModal } from "../components/CardBindModal";
import { OtpInput } from "../components/OtpInput";
import { UZ_CITIES, formatUzPhoneDisplay, toUzPhoneE164 } from "../lib/cards";
import { extractErrorMessage, formatPrice } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Order, PaginatedProducts, SavedCard } from "../types";

type ProfileTab = "orders" | "cards" | "settings" | "security";

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useShopStore((s) => s.pushToast);

  const [tab, setTab] = useState<ProfileTab>("orders");
  const [tgLink, setTgLink] = useState<string | null>(null);
  const [bindOpen, setBindOpen] = useState(false);

  // Verification modal state
  const [verifOpen, setVerifOpen] = useState(false);
  const [verifTarget, setVerifTarget] = useState("");
  const [verifOtp, setVerifOtp] = useState("");

  // Edit profile state
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [city, setCity] = useState(user?.city || "Ташкент");
  const [defaultAddress, setDefaultAddress] = useState(user?.default_address || "");
  const [phoneDisp, setPhoneDisp] = useState(user?.phone ? formatUzPhoneDisplay(user.phone) : "+998 ");
  const [birthDate, setBirthDate] = useState(user?.birth_date || "");

  // Change password state
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");

  const ordersQ = useQuery({
    queryKey: ["my-orders"],
    enabled: !!user,
    queryFn: async () => (await api.get("/orders/my")).data as Order[],
  });

  const cardsQ = useQuery({
    queryKey: ["my-cards"],
    enabled: !!user,
    queryFn: async () => (await api.get("/cards")).data as SavedCard[],
  });

  const mangaQ = useQuery({
    queryKey: ["all-manga-series"],
    enabled: !!user,
    queryFn: async () =>
      (await api.get("/products?product_type=manga&sort_by=volume_asc&size=50")).data as PaginatedProducts,
  });

  const ownedQ = useQuery({
    queryKey: ["owned-manga"],
    enabled: !!user,
    queryFn: async () => (await api.get("/orders/my-manga-collection")).data as { owned_product_ids: number[] },
  });

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
          <UserIcon className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-ink">{t("profile")}</h1>
        <p className="text-sm text-ink-secondary">{t("profile_page.login_desc")}</p>
        <Link to="/login" className="ui-btn-primary px-7 py-3">
          {t("login")}
        </Link>
      </div>
    );
  }

  const initials = user.full_name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const generateTgLink = async () => {
    try {
      const res = await api.post("/auth/telegram-link");
      setTgLink(res.data.deep_link);
      pushToast({ title: t("profile_page.tg_toast_ok"), variant: "success" });
    } catch {
      pushToast({ title: t("profile_page.tg_toast_err"), variant: "error" });
    }
  };

  const startVerifyContact = async () => {
    try {
      const res = await api.post("/auth/send-verification");
      setVerifTarget(res.data.masked_target || user.email);
      setVerifOpen(true);
      pushToast({ title: t("auth.otp_sent_toast"), variant: "info" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const confirmVerifyContact = async () => {
    try {
      const res = await api.post("/auth/verify-contact", { code: verifOtp });
      const tok = useAuthStore.getState().accessToken;
      if (tok) setSession(tok, res.data);
      setVerifOpen(false);
      setVerifOtp("");
      pushToast({ title: t("profile_page.contact_verified"), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.patch("/auth/me", {
        full_name: fullName.trim(),
        city,
        default_address: defaultAddress.trim() || null,
        phone: toUzPhoneE164(phoneDisp),
        birth_date: birthDate || null,
      });
      const tok = useAuthStore.getState().accessToken;
      if (tok) setSession(tok, res.data);
      pushToast({ title: t("profile_page.profile_updated"), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/auth/change-password", {
        current_password: curPw,
        new_password: newPw,
      });
      setCurPw("");
      setNewPw("");
      pushToast({ title: t("profile_page.pw_changed"), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const setDefaultCard = async (cardId: number) => {
    await api.patch(`/cards/${cardId}/default`);
    qc.invalidateQueries({ queryKey: ["my-cards"] });
    pushToast({ title: t("profile_page.default_updated"), variant: "success" });
  };

  const topUpCard = async (cardId: number, amount: number) => {
    try {
      await api.post(`/cards/${cardId}/topup`, { amount });
      qc.invalidateQueries({ queryKey: ["my-cards"] });
      pushToast({ title: t("profile_page.topup_ok", { amount: formatPrice(amount, lang) }), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const removeCard = async (cardId: number) => {
    if (!window.confirm(t("profile_page.unbind_confirm"))) return;
    await api.delete(`/cards/${cardId}`);
    qc.invalidateQueries({ queryKey: ["my-cards"] });
    pushToast({ title: t("profile_page.unbind_ok"), variant: "info" });
  };

  const singleVolumes = (mangaQ.data?.items || []).filter(
    (p) => Number(p.attributes.volume_number ?? 99) < 50
  );
  const ownedSet = new Set(ownedQ.data?.owned_product_ids || []);
  const ownedCount = singleVolumes.filter((p) => ownedSet.has(p.id)).length;
  const cards = cardsQ.data || [];

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      {/* Header Profile Card */}
      <div className="ui-card p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl text-white font-extrabold text-xl flex items-center justify-center shadow-lg shrink-0"
            style={{ backgroundColor: user.avatar_color || "#0062FF" }}
          >
            {initials}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-[11px] font-extrabold uppercase">
                <ShieldCheck className="w-3 h-3" /> {user.role}
              </span>
              {user.is_verified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-pine/10 text-pine px-2.5 py-0.5 text-[11px] font-extrabold">
                  <CheckCircle2 className="w-3 h-3" /> {t("profile_page.verified")}
                </span>
              ) : (
                <button
                  onClick={startVerifyContact}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold hover:bg-amber-500/25"
                >
                  <ShieldAlert className="w-3 h-3" /> {t("profile_page.verify_contact")}
                </button>
              )}
            </div>
            <h1 className="text-2xl font-extrabold text-ink tracking-tight mt-1">{user.full_name}</h1>
            <p className="text-xs sm:text-sm text-ink-secondary">
              {user.email} • {user.phone} {user.city ? `• ${t(`cities.${user.city}`, user.city)}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(user.role === "admin" || user.role === "manager") && (
            <Link to="/admin" className="ui-btn-primary text-xs px-4 py-2.5">
              {user.role === "admin" ? t("admin_panel") : t("manager_panel")}
            </Link>
          )}
          <button
            onClick={generateTgLink}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#229ED9] text-white text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <Send className="w-4 h-4" />
            {user.telegram_chat_id ? t("profile_page.tg_connected") : t("profile_page.tg_bind")}
          </button>
        </div>
      </div>

      {tgLink && (
        <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="font-semibold text-ink">{t("profile_page.tg_link_note")}</span>
          <a href={tgLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline break-all">
            {tgLink} <ExternalLink className="w-4 h-4 shrink-0" />
          </a>
        </div>
      )}

      {/* Verify OTP panel */}
      {verifOpen && (
        <div className="ui-card border-primary/40 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-ink">{t("profile_page.verify_modal_title")}</h3>
            <button onClick={() => setVerifOpen(false)} className="text-xs font-bold text-ink-secondary hover:text-ink">{t("profile_page.close")}</button>
          </div>
          <div className="rounded-xl bg-primary/10 border border-primary/25 p-3 text-xs text-ink">
            {t("profile_page.verify_modal_hint", { target: verifTarget || user.email })}
          </div>
          <OtpInput value={verifOtp} onChange={setVerifOtp} />
          <button onClick={confirmVerifyContact} disabled={verifOtp.length !== 6} className="ui-btn-primary w-full py-2.5">
            {t("profile_page.confirm")}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "orders", label: t("profile_page.tab_orders", { count: ordersQ.data?.length ?? 0 }), Icon: Package },
          { id: "cards", label: t("profile_page.tab_cards", { count: cards.length }), Icon: CreditCard },
          { id: "settings", label: t("profile_page.tab_settings"), Icon: UserIcon },
          { id: "security", label: t("profile_page.tab_security"), Icon: KeyRound },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id as ProfileTab)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              tab === id
                ? "bg-primary text-white shadow-sm"
                : "bg-surface border border-line text-ink hover:border-primary/40"
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ORDERS TAB */}
      {tab === "orders" && (
        <div className="space-y-6">
          {singleVolumes.length > 0 && (
            <div className="ui-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-crimson" />
                  {t("profile_page.jjk_title")}
                </h2>
                <span className="text-xs font-extrabold text-primary">
                  {t("profile_page.jjk_count", { owned: ownedCount, total: singleVolumes.length })}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary to-crimson transition-all"
                  style={{ width: `${Math.round((ownedCount / singleVolumes.length) * 100)}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {singleVolumes.map((p) => {
                  const vol = String(p.attributes.volume_number);
                  const owned = ownedSet.has(p.id);
                  return (
                    <Link
                      key={p.id}
                      to={`/products/${p.id}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold border transition-colors ${
                        owned
                          ? "bg-pine/15 border-pine/35 text-pine"
                          : "bg-canvas border-line text-ink-secondary hover:border-primary hover:text-primary"
                      }`}
                    >
                      {owned && <CheckCircle2 className="w-3 h-3" />} #{vol}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          <div className="ui-card p-5 space-y-3">
            <h2 className="text-base font-extrabold text-ink">{t("profile_page.orders_history")}</h2>
            {(ordersQ.data || []).length === 0 ? (
              <p className="text-sm text-ink-secondary py-6 text-center">{t("profile_page.no_orders")}</p>
            ) : (
              <div className="divide-y divide-line">
                {ordersQ.data!.map((o) => (
                  <Link
                    key={o.id}
                    to={`/orders/${o.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-muted/40 px-2 rounded-xl transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-extrabold text-sm text-primary">#{o.order_number}</span>
                        {o.latest_payment?.verified && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-pine bg-pine/10 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" /> {t("profile_page.payment_verified")}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-ink-secondary mt-0.5">
                        {new Date(o.created_at).toLocaleString()} • {t("profile_page.pos_short", { n: o.items.length })} • {o.payment_method}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-primary/10 text-primary">
                        {t(`statuses.${o.status}`)}
                      </span>
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        o.payment_status === "paid" ? "bg-pine/15 text-pine" : o.payment_status === "failed" ? "bg-crimson/15 text-crimson" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}>
                        {t(`statuses.${o.payment_status}`)}
                      </span>
                      <span className="font-extrabold text-sm text-ink tabular-nums">
                        {formatPrice(o.total, lang)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SAVED CARDS TAB */}
      {tab === "cards" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{t("profile_page.cards_title")}</h2>
              <p className="text-xs text-ink-secondary">
                {t("profile_page.cards_desc")}
              </p>
            </div>
            <button onClick={() => setBindOpen(true)} className="ui-btn-primary text-xs px-4 py-2.5">
              <Plus className="w-4 h-4" /> {t("card_ui.bind_card")}
            </button>
          </div>

          {cards.length === 0 ? (
            <div className="ui-card p-12 text-center space-y-3">
              <CreditCard className="w-12 h-12 mx-auto text-primary/60" />
              <h3 className="font-extrabold text-ink">{t("profile_page.no_cards_title")}</h3>
              <p className="text-sm text-ink-secondary max-w-md mx-auto">
                {t("profile_page.no_cards_desc")}
              </p>
              <button onClick={() => setBindOpen(true)} className="ui-btn-primary">
                <Plus className="w-4 h-4" /> {t("profile_page.bind_first")}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {cards.map((card) => (
                <div key={card.id} className="space-y-2.5">
                  <BankCardVisual
                    brand={card.brand}
                    maskedNumber={card.masked_number}
                    expLabel={`${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`}
                    holderName={card.holder_name}
                    bankName={card.bank_name}
                    theme={card.card_theme}
                    balance={card.demo_balance}
                    isDefault={card.is_default}
                    isVerified={card.is_verified}
                    lang={lang}
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!card.is_default && (
                      <button
                        onClick={() => setDefaultCard(card.id)}
                        className="ui-btn-ghost flex-1 py-2 text-xs"
                      >
                        <Star className="w-3.5 h-3.5" /> {t("card_ui.default_badge")}
                      </button>
                    )}
                    <button
                      onClick={() => topUpCard(card.id, 10000000)}
                      className="ui-btn-ghost flex-1 py-2 text-xs text-pine border-pine/30"
                      title={t("profile_page.topup_title")}
                    >
                      <Wallet className="w-3.5 h-3.5" /> {t("profile_page.topup_btn")}
                    </button>
                    <button
                      onClick={() => removeCard(card.id)}
                      className="p-2 rounded-xl border border-line hover:border-crimson/40 hover:bg-crimson/10 text-ink-secondary hover:text-crimson"
                      title={t("profile_page.unbind_title")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SETTINGS TAB */}
      {tab === "settings" && (
        <form onSubmit={saveProfile} className="ui-card p-6 max-w-2xl space-y-4">
          <h2 className="text-lg font-extrabold text-ink">{t("profile_page.personal_data")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.full_name")}</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="ui-input" />
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("checkout.phone")}</label>
              <input value={phoneDisp} onChange={(e) => setPhoneDisp(formatUzPhoneDisplay(e.target.value))} required className="ui-input font-mono-num" />
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("auth.city")}</label>
              <select value={city} onChange={(e) => setCity(e.target.value)} className="ui-input">
                {UZ_CITIES.map((c) => <option key={c} value={c}>{t(`cities.${c}`, c)}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("profile_page.birth_date")}</label>
              <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="ui-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-ink-secondary block mb-1">{t("profile_page.default_address")}</label>
              <input value={defaultAddress} onChange={(e) => setDefaultAddress(e.target.value)} className="ui-input" />
            </div>
          </div>
          <button type="submit" className="ui-btn-primary px-6 py-3">{t("profile_page.save_changes")}</button>
        </form>
      )}

      {/* SECURITY TAB */}
      {tab === "security" && (
        <form onSubmit={changePassword} className="ui-card p-6 max-w-lg space-y-4">
          <h2 className="text-lg font-extrabold text-ink">{t("profile_page.change_pw_title")}</h2>
          <div>
            <label className="text-xs font-bold text-ink-secondary block mb-1">{t("profile_page.current_pw")}</label>
            <input type="password" required value={curPw} onChange={(e) => setCurPw(e.target.value)} className="ui-input" />
          </div>
          <div>
            <label className="text-xs font-bold text-ink-secondary block mb-1">{t("profile_page.new_pw_min")}</label>
            <input type="password" required minLength={8} value={newPw} onChange={(e) => setNewPw(e.target.value)} className="ui-input" />
          </div>
          <button type="submit" className="ui-btn-primary px-6 py-3">{t("profile_page.update_pw")}</button>
        </form>
      )}

      <CardBindModal
        open={bindOpen}
        onClose={() => setBindOpen(false)}
        defaultHolder={user.full_name}
        onBound={() => qc.invalidateQueries({ queryKey: ["my-cards"] })}
      />
    </div>
  );
}
