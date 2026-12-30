import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { OtpInput } from "../components/OtpInput";
import {
  AVATAR_COLORS,
  UZ_CITIES,
  evaluatePasswordStrength,
  formatUzPhoneDisplay,
  toUzPhoneE164,
} from "../lib/cards";
import { extractErrorMessage } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";

async function mergeGuestCartAfterAuth() {
  const { guestCart, clearGuestCart, setServerCart } = useShopStore.getState();
  if (guestCart.length > 0) {
    try {
      const res = await api.post("/cart/merge", {
        items: guestCart.map((i) => ({
          product_id: i.product_id,
          variant_id: i.variant_id,
          quantity: i.quantity,
        })),
      });
      setServerCart(res.data.items);
      clearGuestCart();
      return;
    } catch {
      // ignore
    }
  }
  try {
    const cartRes = await api.get("/cart");
    setServerCart(cartRes.data.items);
  } catch {
    // ignore
  }
}

function AuthSidePanel({ title, subtitle }: { title: string; subtitle: string }) {
  const { t } = useTranslation();
  const perks = [
    { icon: ShieldCheck, text: t("auth.perk_cards") },
    { icon: Smartphone, text: t("auth.perk_otp") },
    { icon: Sparkles, text: t("auth.perk_promo") },
  ];
  return (
    <div className="hidden lg:flex relative flex-col justify-between rounded-3xl bg-[#060C1B] text-white p-9 overflow-hidden border border-white/10 shadow-glass">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_20%_15%,rgba(0,98,255,0.45),transparent_65%),radial-gradient(ellipse_60%_50%_at_85%_85%,rgba(225,29,72,0.3),transparent_65%)]" />
      <div className="relative z-10 space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
          <Sparkles className="w-3.5 h-3.5" /> bro.uz Account
        </span>
        <h2 className="text-3xl font-extrabold leading-tight tracking-tight pt-3">{title}</h2>
        <p className="text-sm text-slate-300 leading-relaxed max-w-sm">{subtitle}</p>
      </div>

      <div className="relative z-10 space-y-3.5 my-8">
        {perks.map(({ icon: Icon, text }) => (
          <div key={text} className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/8 backdrop-blur-md border border-white/10">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4 text-sky-300" />
            </div>
            <p className="text-xs font-semibold text-white/90 leading-relaxed">{text}</p>
          </div>
        ))}
      </div>

      <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400 border-t border-white/10 pt-4">
        <span>Argon2id + httpOnly JWT Rotate</span>
        <span className="font-mono-num">SSL / 3DS Sandbox</span>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string })?.from || "/";
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useShopStore((s) => s.pushToast);

  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  // Forgot/reset password state
  const [resetCode, setResetCode] = useState("");
  const [resetMasked, setResetMasked] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const resetStrength = evaluatePasswordStrength(newPassword);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post("/auth/login", { login: login.trim(), password });
      setSession(res.data.access_token, res.data.user);
      await mergeGuestCartAfterAuth();
      pushToast({ title: t("auth.welcome_toast", { name: res.data.user.full_name }), variant: "success" });
      navigate(from, { replace: true });
    } catch (err) {
      const { code, message } = extractErrorMessage(err);
      pushToast({ title: t(`errors.${code}`, message), variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post("/auth/forgot-password", { login: login.trim() });
      setResetMasked(res.data.masked_target || login.trim());
      setMode("reset");
      pushToast({ title: t("auth.reset_sent"), variant: "info" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/reset-password", {
        login: login.trim(),
        code: resetCode,
        new_password: newPassword,
      });
      pushToast({ title: t("auth.pw_updated"), variant: "success" });
      setPassword("");
      setResetCode("");
      setNewPassword("");
      setResetMasked("");
      setMode("login");
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <AuthSidePanel
          title={t("auth.welcome_title")}
          subtitle={t("auth.welcome_sub")}
        />

        <div className="ui-card p-6 sm:p-8 flex flex-col justify-center space-y-5">
          {mode === "login" && (
            <>
              <div>
                <h1 className="text-2xl font-extrabold text-ink tracking-tight">{t("login")}</h1>
                <p className="text-sm text-ink-secondary mt-1">{t("auth.login_sub")}</p>
              </div>

              <form onSubmit={submitLogin} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1.5">{t("auth.login_label")}</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={login}
                      onChange={(e) => setLogin(e.target.value)}
                      placeholder={t("auth.login_placeholder")}
                      className="ui-input pl-10"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-ink-secondary">{t("auth.password_label")}</label>
                    <button
                      type="button"
                      onClick={() => setMode("forgot")}
                      className="text-xs font-bold text-primary hover:underline"
                    >
                      {t("auth.forgot")}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPw ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="ui-input pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button type="submit" disabled={loading} className="ui-btn-primary w-full py-3.5">
                  <span>{loading ? t("common.loading") : t("login")}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="rounded-2xl bg-canvas border border-line p-3.5 space-y-2">
                <p className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider">
                  {t("auth.demo_quick")}
                </p>
                <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => { setLogin("admin@kori.uz"); setPassword("AdminNewYear2026!"); }}
                    className="py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white hover:opacity-90 transition-opacity"
                  >
                    Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLogin("manager@kori.uz"); setPassword("ManagerNewYear2026!"); }}
                    className="py-2 rounded-xl bg-primary text-white hover:opacity-90 transition-opacity"
                  >
                    Manager
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLogin("user@kori.uz"); setPassword("UserNewYear2026!"); }}
                    className="py-2 rounded-xl bg-pine text-white hover:opacity-90 transition-opacity"
                  >
                    User
                  </button>
                </div>
              </div>

              <p className="text-center text-sm text-ink-secondary">
                {t("auth.new_here")}{" "}
                <Link to="/register" state={{ from }} className="text-primary font-extrabold hover:underline">
                  {t("auth.create_account")}
                </Link>
              </p>
            </>
          )}

          {mode === "forgot" && (
            <form onSubmit={requestReset} className="space-y-4">
              <button
                type="button"
                onClick={() => setMode("login")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-secondary hover:text-primary"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {t("auth.back_login")}
              </button>
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <KeyRound className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-ink">{t("auth.reset_title")}</h1>
                <p className="text-sm text-ink-secondary mt-1">
                  {t("auth.reset_sub")}
                </p>
              </div>
              <input
                type="text"
                required
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="user@kori.uz"
                className="ui-input"
              />
              <button type="submit" disabled={loading} className="ui-btn-primary w-full py-3.5">
                {loading ? t("auth.sending") : t("auth.get_reset_code")}
              </button>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={submitReset} className="space-y-4">
              <button
                type="button"
                onClick={() => setMode("forgot")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-secondary hover:text-primary"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {t("auth.change_email")}
              </button>
              <h1 className="text-2xl font-extrabold text-ink">{t("auth.enter_code_pw")}</h1>
              <div className="rounded-xl bg-primary/10 border border-primary/25 p-3.5 text-xs text-ink flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  {t("auth.code_sent_gmail", { target: resetMasked || login })}
                </span>
              </div>
              <OtpInput value={resetCode} onChange={setResetCode} disabled={loading} />
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-secondary">{t("auth.new_password")}</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="ui-input"
                />
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex gap-1">
                    {[1, 2, 3, 4].map((lvl) => (
                      <span
                        key={lvl}
                        className={`h-1.5 flex-1 rounded-full ${
                          resetStrength.score >= lvl ? resetStrength.color : "bg-muted"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-bold text-ink-secondary">{resetStrength.label}</span>
                </div>
              </div>
              <button type="submit" disabled={loading || resetCode.length !== 6} className="ui-btn-primary w-full py-3.5">
                {loading ? t("auth.saving") : t("auth.change_password")}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string })?.from || "/profile";
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useShopStore((s) => s.pushToast);

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneDisplay, setPhoneDisplay] = useState("+998 ");
  const [city, setCity] = useState("Ташкент");
  const [address, setAddress] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Step 2: OTP verification via Gmail
  const [maskedTarget, setMaskedTarget] = useState("");
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setInterval(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [resendIn]);

  const strength = evaluatePasswordStrength(password);
  const phoneE164 = toUzPhoneE164(phoneDisplay);
  const phoneValid = /^\+998\d{9}$/.test(phoneE164);

  const requestVerificationCode = async () => {
    setOtpError(null);
    try {
      const res = await api.post("/auth/send-verification");
      setMaskedTarget(res.data.masked_target || email);
      setResendIn(30);
      pushToast({ title: t("auth.otp_sent_toast"), variant: "info" });
    } catch (err) {
      const msg = extractErrorMessage(err).message;
      setOtpError(msg);
      pushToast({ title: msg, variant: "error" });
    }
  };

  const submitRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!phoneValid) {
      setFormError(t("auth.err_phone"));
      return;
    }
    if (password.length < 8) {
      setFormError(t("auth.err_pw_len"));
      return;
    }
    if (password !== confirmPassword) {
      setFormError(t("auth.err_pw_match"));
      return;
    }
    if (!acceptTerms) {
      setFormError(t("auth.err_terms"));
      return;
    }

    setLoading(true);
    try {
      const res = await api.post("/auth/register", {
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phoneE164,
        password,
        language: i18n.language || "ru",
        city,
        default_address: address.trim() || null,
        birth_date: birthDate || null,
        avatar_color: avatarColor,
        marketing_opt_in: marketingOptIn,
        accept_terms: acceptTerms,
      });
      setSession(res.data.access_token, res.data.user);
      await mergeGuestCartAfterAuth();
      await requestVerificationCode();
      setStep(2);
      pushToast({ title: t("auth.created_toast"), variant: "success" });
    } catch (err) {
      const { code, message } = extractErrorMessage(err);
      const translated = t(`errors.${code}`, message);
      setFormError(translated);
      pushToast({ title: translated, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== 6) return;
    setLoading(true);
    setOtpError(null);
    try {
      const res = await api.post("/auth/verify-contact", { code: otp });
      const tok = useAuthStore.getState().accessToken;
      if (tok) setSession(tok, res.data);
      pushToast({ title: t("auth.verified_toast"), variant: "success" });
      navigate(from, { replace: true });
    } catch (err) {
      const msg = extractErrorMessage(err).message;
      setOtpError(msg);
      setOtp("");
    } finally {
      setLoading(false);
    }
  };

  const initials = (fullName.trim() || "U")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 flex">
          <AuthSidePanel
            title={t("auth.reg_title")}
            subtitle={t("auth.reg_sub")}
          />
        </div>

        <div className="lg:col-span-7 ui-card p-6 sm:p-8 space-y-5">
          {/* Progress header */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-extrabold text-ink tracking-tight">{t("register")}</h1>
              <span className="text-xs font-extrabold text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                {t("auth.step_of", { step })}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-1.5 rounded-full bg-primary" />
              <div className={`h-1.5 rounded-full transition-colors ${step === 2 ? "bg-primary" : "bg-muted"}`} />
            </div>
          </div>

          {step === 1 ? (
            <form onSubmit={submitRegister} className="space-y-4">
              {/* Avatar color preview */}
              <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-2xl bg-canvas border border-line">
                <div
                  className="w-12 h-12 rounded-2xl text-white font-extrabold text-base flex items-center justify-center shadow-md transition-colors shrink-0"
                  style={{ backgroundColor: avatarColor }}
                >
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-extrabold text-ink">{t("auth.avatar_color")}</p>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {AVATAR_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatarColor(c)}
                        className={`w-6 h-6 rounded-full transition-transform ${
                          avatarColor === c ? "ring-2 ring-offset-2 ring-primary scale-110 dark:ring-offset-canvas" : "opacity-75 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Avatar color ${c}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">{t("auth.full_name_req")}</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t("auth.full_name_ph")}
                      className="ui-input pl-10"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">Email *</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="ui-input pl-10"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-ink-secondary">{t("auth.phone_req")}</label>
                    {phoneValid && <CheckCircle2 className="w-3.5 h-3.5 text-pine" />}
                  </div>
                  <input
                    required
                    value={phoneDisplay}
                    onChange={(e) => setPhoneDisplay(formatUzPhoneDisplay(e.target.value))}
                    placeholder="+998 90 123-45-67"
                    className="ui-input font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">{t("auth.city")}</label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="ui-input pl-10"
                    >
                      {UZ_CITIES.map((c) => (
                        <option key={c} value={c}>{t(`cities.${c}`, c)}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">{t("auth.default_addr_opt")}</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={t("auth.default_addr_ph")}
                    className="ui-input"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-secondary block mb-1">{t("auth.birth_opt")}</label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="ui-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-ink-secondary block">{t("auth.password_req")}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPw ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t("auth.password_ph")}
                      className="ui-input pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-ink-secondary">{t("auth.repeat_pw_req")}</label>
                    {confirmPassword && confirmPassword === password && (
                      <span className="text-[11px] font-bold text-pine">{t("auth.pw_match")}</span>
                    )}
                    {confirmPassword && confirmPassword !== password && (
                      <span className="text-[11px] font-bold text-crimson">{t("auth.pw_mismatch")}</span>
                    )}
                  </div>
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("auth.repeat_pw_ph")}
                    className="ui-input"
                  />
                </div>
              </div>

              {/* Password strength meter + rules */}
              <div className="rounded-xl bg-canvas border border-line p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink-secondary">{t("auth.pw_strength_label")}</span>
                  <span className="font-extrabold text-ink">{strength.label}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((lvl) => (
                    <span
                      key={lvl}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= lvl ? strength.color : "bg-muted"
                      }`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                  {[
                    { ok: strength.checks.length, label: t("auth.rule_len") },
                    { ok: strength.checks.upper, label: t("auth.rule_upper") },
                    { ok: strength.checks.digit, label: t("auth.rule_digit") },
                    { ok: strength.checks.special, label: t("auth.rule_special") },
                  ].map((r) => (
                    <span key={r.label} className={`inline-flex items-center gap-1 font-semibold ${r.ok ? "text-pine" : "text-ink-secondary"}`}>
                      <CheckCircle2 className={`w-3 h-3 ${r.ok ? "opacity-100" : "opacity-35"}`} />
                      {r.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* Consents */}
              <div className="space-y-2 text-xs">
                <label className="flex items-start gap-2.5 cursor-pointer text-ink">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-primary rounded"
                  />
                  <span>
                    {t("auth.terms_pre")}<span className="font-bold text-primary">{t("auth.terms_link")}</span>{t("auth.terms_post")}
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-primary rounded"
                  />
                  <span>{t("auth.marketing")}</span>
                </label>
              </div>

              {formError && (
                <div className="rounded-xl bg-crimson/10 border border-crimson/25 px-3.5 py-2.5 text-xs font-bold text-crimson">
                  {formError}
                </div>
              )}

              <button type="submit" disabled={loading} className="ui-btn-primary w-full py-3.5">
                <span>{loading ? t("common.loading") : t("auth.submit_reg")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-center text-sm text-ink-secondary">
                {t("auth.have_account")}{" "}
                <Link to="/login" state={{ from }} className="text-primary font-extrabold hover:underline">
                  {t("login")}
                </Link>
              </p>
            </form>
          ) : (
            <form onSubmit={submitOtp} className="space-y-5 text-center py-4">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-ink">{t("auth.verify_title")}</h2>
                <p className="text-sm text-ink-secondary">
                  {t("auth.verify_sent_pre")}
                  <span className="font-bold text-ink">{maskedTarget || email}</span>
                </p>
              </div>

              <div className="rounded-2xl bg-primary/10 border border-primary/25 p-3.5 flex items-start gap-2.5 text-left max-w-md mx-auto text-xs text-ink">
                <Mail className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  {t("auth.verify_gmail_hint", { target: maskedTarget || email })}
                </span>
              </div>

              <OtpInput value={otp} onChange={setOtp} disabled={loading} error={Boolean(otpError)} />
              {otpError && <p className="text-xs font-bold text-crimson">{otpError}</p>}

              <div className="flex flex-col sm:flex-row gap-2.5 max-w-md mx-auto">
                <button type="submit" disabled={loading || otp.length !== 6} className="ui-btn-primary flex-1 py-3.5">
                  {loading ? t("card_ui.checking") : t("auth.verify_btn")}
                </button>
                <button
                  type="button"
                  disabled={resendIn > 0}
                  onClick={requestVerificationCode}
                  className="ui-btn-ghost py-3 text-xs"
                >
                  {resendIn > 0 ? t("auth.resend_wait", { s: resendIn }) : t("auth.resend")}
                </button>
              </div>

              <button
                type="button"
                onClick={() => navigate(from, { replace: true })}
                className="text-xs font-bold text-ink-secondary hover:text-primary hover:underline"
              >
                {t("auth.verify_later")}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
