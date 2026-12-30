import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Gamepad2,
  Headphones,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  Moon,
  Package,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Snowflake,
  Sun,
  Tag,
  User as UserIcon,
  X,
  BookOpen,
  Laptop,
  CheckCircle2,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { assetUrl, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Category, Lang, PublicSettings } from "../types";
import { Logo } from "./Logo";
import { Garland } from "./Garland";
import { NewYearCountdown } from "./NewYearCountdown";
import { CartDrawer } from "./CartDrawer";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu,
  Smartphone,
  Laptop,
  Gamepad2,
  Headphones,
  Home,
  BookOpen,
  Package,
};

interface HeaderProps {
  categories: Category[];
  publicSettings?: PublicSettings;
}

export function Header({ categories, publicSettings }: HeaderProps) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);

  const {
    guestCart,
    serverCart,
    compareIds,
    favoriteIds,
    darkMode,
    snowEnabled,
    toggleDarkMode,
    toggleSnow,
    clearGuestCart,
    setServerCart,
    pushToast,
    savedPromoCode,
    setPromoModalOpen,
  } = useShopStore();

  const cartItems = user ? serverCart : guestCart;
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [hoveredRootId, setHoveredRootId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQ(searchTerm.trim()), 260);
    return () => clearTimeout(id);
  }, [searchTerm]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const { data: suggestionsData } = useQuery({
    queryKey: ["suggestions", debouncedQ],
    enabled: debouncedQ.length >= 2,
    queryFn: async () => {
      const res = await api.get(`/products/suggestions?q=${encodeURIComponent(debouncedQ)}`);
      return res.data.items as Array<{
        id: number;
        slug: string;
        name: Record<Lang, string>;
        brand: string;
        min_price: number;
        image_url: string | null;
      }>;
    },
  });
  const suggestions = suggestionsData || [];

  const switchLang = async (next: Lang) => {
    i18n.changeLanguage(next);
    localStorage.setItem("kori_lang", next);
    if (user) {
      try {
        await api.patch("/auth/me", { language: next });
      } catch {
        // ignore
      }
    }
  };

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // ignore
    }
    clearSession();
    setServerCart([]);
    clearGuestCart();
    pushToast({ title: t("logout"), variant: "info" });
    navigate("/");
  };

  const submitSearch = (query: string) => {
    const clean = query.trim();
    setSuggestOpen(false);
    setActiveIdx(-1);
    if (clean) navigate(`/catalog?search=${encodeURIComponent(clean)}`);
    else navigate("/catalog");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!suggestOpen || suggestions.length === 0) {
      if (e.key === "Enter") submitSearch(searchTerm);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setSuggestOpen(false);
      setActiveIdx(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0 && suggestions[activeIdx]) {
        setSuggestOpen(false);
        navigate(`/products/${suggestions[activeIdx].id}`);
      } else {
        submitSearch(searchTerm);
      }
    }
  };

  const activeRoot =
    categories.find((c) => c.id === hoveredRootId) || categories[0] || null;
  const seasonalOn = publicSettings?.seasonal_decor_enabled ?? true;
  const garlandOn = seasonalOn && (publicSettings?.garland_enabled ?? true);

  const initials = (user?.full_name || "U")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-50 bg-surface/92 backdrop-blur-xl border-b border-line">
        {/* Clean thin top utility bar */}
        <div className="hidden md:block border-b border-line/70 bg-canvas/70">
          <div className="max-w-7xl mx-auto px-4 h-8 flex items-center justify-between gap-4 text-[11px]">
            <div className="flex items-center gap-4 text-ink-secondary font-medium">
              <span className="inline-flex items-center gap-1.5 text-ink font-semibold">
                <i className="fa-solid fa-location-dot text-ink-secondary text-[10px]" aria-hidden="true" />
                <span>{t(`cities.${user?.city || "Ташкент"}`, user?.city || "Ташкент")}</span>
              </span>
              <span className="text-line">·</span>
              <Link to="/catalog?sort_by=popular" className="text-ink font-semibold hover:text-primary transition-colors">
                {t("nav_deals")}
              </Link>
              <Link to="/catalog?product_type=tech" className="hover:text-ink transition-colors">
                {t("nav_tech")}
              </Link>
              <Link to="/catalog?product_type=manga" className="hover:text-ink transition-colors">
                {t("nav_manga")}
              </Link>
              <Link to="/catalog?category_slug=jjk-boxsets" className="hover:text-ink transition-colors">
                {t("nav_boxsets")}
              </Link>
            </div>

            <div className="flex items-center gap-2">
              {seasonalOn && <NewYearCountdown targetIso={publicSettings?.target_new_year} />}

              <div className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5 font-semibold">
                {(["ru", "uz", "en"] as Lang[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => switchLang(l)}
                    className={`px-2 py-0.5 rounded-md uppercase text-[10.5px] transition-all ${
                      lang === l
                        ? "bg-slate-900 dark:bg-white text-white dark:text-slate-950"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              {seasonalOn && (
                <button
                  type="button"
                  onClick={toggleSnow}
                  title={t("snow")}
                  aria-label={t("snow")}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    snowEnabled
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-line bg-surface text-ink-secondary hover:text-ink"
                  }`}
                >
                  <Snowflake className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={t("theme")}
                className="p-1.5 rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink transition-colors"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Main navigation bar */}
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-[62px] flex items-center gap-2.5 sm:gap-3.5">
          <Link to="/" onClick={() => setCatalogOpen(false)} className="shrink-0">
            <Logo />
          </Link>

          <button
            type="button"
            onClick={() => setCatalogOpen((v) => !v)}
            className={`hidden md:inline-flex items-center gap-2 rounded-xl font-semibold text-sm px-4 py-2 transition-all shrink-0 ${
              catalogOpen
                ? "bg-primary text-white"
                : "bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950"
            }`}
          >
            {catalogOpen ? <X className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
            <span>{t("catalog")}</span>
          </button>

          {/* Clean commercial search bar */}
          <div ref={searchRef} className="relative flex-1 min-w-0">
            <div className="flex items-center rounded-xl border border-line bg-canvas hover:border-ink-secondary/40 focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/15 overflow-hidden transition-all">
              <Search className="w-4 h-4 text-ink-secondary ml-3.5 shrink-0 hidden sm:block" />
              <input
                type="text"
                name="site-search"
                value={searchTerm}
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setSuggestOpen(true);
                  setActiveIdx(-1);
                }}
                onKeyDown={handleKeyDown}
                placeholder={t("search_placeholder")}
                className="w-full px-3 py-2 text-sm bg-transparent text-ink placeholder:text-ink-secondary focus:outline-none focus:shadow-none focus:ring-0 border-0"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSuggestOpen(false);
                    setActiveIdx(-1);
                    if (window.location.pathname === "/catalog" && window.location.search.includes("search=")) {
                      const sp = new URLSearchParams(window.location.search);
                      sp.delete("search");
                      const qs = sp.toString();
                      navigate(qs ? `/catalog?${qs}` : "/catalog");
                    }
                  }}
                  className="p-1.5 text-ink-secondary hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => submitSearch(searchTerm)}
                aria-label="Search"
                className="px-3.5 py-2 border-l border-line/70 hover:bg-muted text-ink font-semibold text-xs transition-colors self-stretch flex items-center gap-1.5"
              >
                <Search className="w-4 h-4 sm:hidden text-ink-secondary" />
                <span className="hidden sm:inline">{t("header.search_btn")}</span>
              </button>
            </div>

            {suggestOpen && debouncedQ.length >= 2 && (
              <div className="absolute left-0 right-0 top-full mt-2 rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden z-[60]">
                {suggestions.length === 0 ? (
                  <div className="p-5 text-sm text-ink-secondary text-center">
                    {t("filters.found", { count: 0 })}
                  </div>
                ) : (
                  <ul>
                    {suggestions.map((s, idx) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSuggestOpen(false);
                            navigate(`/products/${s.id}`);
                          }}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                            idx === activeIdx ? "bg-primary/10" : "hover:bg-muted/70"
                          }`}
                        >
                          <img
                            src={assetUrl(s.image_url)}
                            alt=""
                            className="w-10 h-10 object-contain rounded-lg bg-white dark:bg-[#192438] border border-line/60 p-1 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold text-ink truncate">
                              {pickText(s.name, lang)}
                            </div>
                            <div className="text-[11px] font-semibold text-ink-secondary">{s.brand}</div>
                          </div>
                          <div className="text-sm font-extrabold text-primary tabular-nums shrink-0">
                            {formatPrice(s.min_price, lang)}
                          </div>
                        </button>
                      </li>
                    ))}
                    <li className="border-t border-line bg-canvas/50">
                      <button
                        type="button"
                        onClick={() => submitSearch(searchTerm)}
                        className="w-full py-2.5 text-xs font-extrabold text-primary hover:bg-primary/5"
                      >
                        {t("all_results")} →
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Mobile compact controls */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPromoModalOpen(true)}
              aria-label={t("promo_menu.title")}
              className="relative p-2 rounded-lg border border-line bg-surface text-primary"
            >
              <Tag className="w-4 h-4" />
              {savedPromoCode && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-surface" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                const order: Lang[] = ["ru", "uz", "en"];
                switchLang(order[(order.indexOf(lang) + 1) % 3]);
              }}
              className="px-2 py-1.5 rounded-lg border border-line bg-surface text-[11px] font-extrabold uppercase text-ink"
            >
              {lang}
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={t("theme")}
              className="p-2 rounded-lg border border-line bg-surface text-ink-secondary"
            >
              {darkMode ? <Sun className="w-4 h-4 text-gold" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Desktop actions */}
          <div className="hidden md:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPromoModalOpen(true)}
              title={t("promo_menu.title")}
              className="relative w-10 h-10 rounded-xl hover:bg-muted text-ink-secondary hover:text-primary flex items-center justify-center transition-colors"
            >
              <Tag className="w-[18px] h-[18px]" />
              {savedPromoCode && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-surface" />
              )}
            </button>

            <Link
              to="/compare"
              title={t("compare")}
              className="relative w-10 h-10 rounded-xl hover:bg-muted text-ink-secondary hover:text-primary flex items-center justify-center transition-colors"
            >
              <Scale className="w-[19px] h-[19px]" />
              {compareIds.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-gold text-slate-950 text-[10px] font-extrabold flex items-center justify-center px-1 shadow-sm">
                  {compareIds.length}
                </span>
              )}
            </Link>

            <Link
              to="/favorites"
              title={t("favorites")}
              className="relative w-10 h-10 rounded-xl hover:bg-muted text-ink-secondary hover:text-crimson flex items-center justify-center transition-colors"
            >
              <Heart className="w-[19px] h-[19px]" />
              {favoriteIds.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-crimson text-white text-[10px] font-extrabold flex items-center justify-center px-1 shadow-sm">
                  {favoriteIds.length}
                </span>
              )}
            </Link>

            {/* Slide-over Cart trigger */}
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              className="relative inline-flex items-center gap-2 h-10 px-3 rounded-xl bg-muted/80 hover:bg-primary/10 text-ink hover:text-primary font-bold text-xs transition-colors"
            >
              <ShoppingBag className="w-[18px] h-[18px]" />
              <span className="hidden lg:inline">{t("cart")}</span>
              {cartCount > 0 && (
                <span className="min-w-[20px] h-[20px] rounded-full bg-primary text-white text-[10px] font-extrabold flex items-center justify-center px-1.5 shadow-sm">
                  {cartCount}
                </span>
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-line">
                {(user.role === "admin" || user.role === "manager") && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-primary/20 text-white dark:text-primary border border-transparent dark:border-primary/35 px-3 py-2 text-xs font-bold hover:opacity-90 transition-opacity"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span className="hidden xl:inline">{user.role === "admin" ? t("header.role_admin") : t("header.role_manager")}</span>
                  </Link>
                )}
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl hover:bg-muted transition-colors"
                >
                  <span
                    className="w-8 h-8 rounded-lg text-white text-xs font-extrabold flex items-center justify-center shadow-sm"
                    style={{ backgroundColor: user.avatar_color || "#0062FF" }}
                  >
                    {initials}
                  </span>
                  <span className="hidden lg:flex flex-col leading-tight text-left">
                    <span className="text-xs font-extrabold text-ink max-w-[92px] truncate flex items-center gap-1">
                      {user.full_name.split(" ")[0]}
                      {user.is_verified && <CheckCircle2 className="w-3 h-3 text-pine shrink-0" />}
                    </span>
                    <span className="text-[10px] font-semibold text-ink-secondary capitalize">{user.role}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title={t("logout")}
                  className="w-9 h-9 rounded-xl hover:bg-crimson/10 text-ink-secondary hover:text-crimson flex items-center justify-center transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-line">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-xl hover:bg-muted text-ink font-semibold text-xs px-3 py-2 transition-colors"
                >
                  <UserIcon className="w-4 h-4 text-ink-secondary" />
                  <span>{t("login")}</span>
                </Link>
                <Link
                  to="/register"
                  className="hidden xl:inline-flex items-center rounded-xl border border-line bg-surface hover:border-slate-400 dark:hover:border-slate-500 text-ink font-semibold text-xs px-3.5 py-2 transition-colors"
                >
                  {t("register")}
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Mega-menu dropdown */}
        {catalogOpen && (
          <div className="absolute left-0 right-0 top-full bg-surface border-b border-line shadow-2xl z-50">
            <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-12 gap-6">
              <div className="col-span-4 space-y-1 border-r border-line pr-5">
                {categories.map((cat) => {
                  const Icon = (cat.icon && ICON_MAP[cat.icon]) || LayoutGrid;
                  const isSelected = activeRoot?.id === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onMouseEnter={() => setHoveredRootId(cat.id)}
                      onClick={() => {
                        setCatalogOpen(false);
                        navigate(`/catalog?category_slug=${cat.slug}`);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-colors ${
                        isSelected ? "bg-primary/10 text-primary" : "text-ink hover:bg-muted"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{pickText(cat.name, lang)}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 opacity-60" />
                    </button>
                  );
                })}
              </div>
              <div className="col-span-8">
                {activeRoot && (
                  <div>
                    <h3 className="text-lg font-extrabold text-ink mb-4">
                      {pickText(activeRoot.name, lang)}
                    </h3>
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                      {activeRoot.children.map((sub) => {
                        const SubIcon = (sub.icon && ICON_MAP[sub.icon]) || Package;
                        return (
                          <Link
                            key={sub.id}
                            to={`/catalog?category_slug=${sub.slug}`}
                            onClick={() => setCatalogOpen(false)}
                            className="flex items-center gap-3 p-3.5 rounded-2xl border border-line bg-canvas/50 hover:border-primary/45 hover:bg-primary/5 transition-all"
                          >
                            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                              <SubIcon className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-bold text-ink">
                              {pickText(sub.name, lang)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Delicate holiday lights line */}
        {garlandOn && <Garland />}
      </header>

      <CartDrawer
        open={cartDrawerOpen}
        onClose={() => setCartDrawerOpen(false)}
        publicSettings={publicSettings}
      />
    </>
  );
}
