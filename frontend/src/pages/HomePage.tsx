import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Cpu,
  CreditCard,
  Gamepad2,
  Gift,
  Headphones,
  Home,
  Laptop,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { HeroCarousel } from "../components/HeroCarousel";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";
import { pickText } from "../lib/format";
import { useShopStore } from "../stores/useShopStore";
import { Category, Lang, PaginatedProducts, Slide } from "../types";

export function HomePage({ categories: _categories }: { categories: Category[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const pushToast = useShopStore((s) => s.pushToast);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const slidesQ = useQuery({
    queryKey: ["slides"],
    queryFn: async () => (await api.get("/slides")).data as Slide[],
  });

  const dealsQ = useQuery({
    queryKey: ["home-deals"],
    queryFn: async () =>
      (await api.get("/products?featured=true&size=8&sort_by=popular")).data as PaginatedProducts,
  });

  const techQ = useQuery({
    queryKey: ["home-tech"],
    queryFn: async () =>
      (await api.get("/products?product_type=tech&size=8&sort_by=popular")).data as PaginatedProducts,
  });

  const mangaQ = useQuery({
    queryKey: ["home-manga"],
    queryFn: async () =>
      (await api.get("/products?category_slug=jjk-volumes&size=8&sort_by=volume_asc")).data as PaginatedProducts,
  });

  const boxsetsQ = useQuery({
    queryKey: ["home-boxsets"],
    queryFn: async () =>
      (await api.get("/products?category_slug=jjk-boxsets&size=4&sort_by=price_desc")).data as PaginatedProducts,
  });

  const copyPromo = (e: React.MouseEvent, code: string) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1500);
    pushToast({ title: t("home_page.promo_copied", { code }), variant: "success" });
  };

  const quickCats = [
    { slug: "smartphones", label: { ru: "Смартфоны", uz: "Smartfonlar", en: "Smartphones" }, Icon: Smartphone },
    { slug: "laptops", label: { ru: "Ноутбуки", uz: "Noutbuklar", en: "Laptops" }, Icon: Laptop },
    { slug: "gaming", label: { ru: "PS5 и гейминг", uz: "PS5 va geyming", en: "PS5 & Gaming" }, Icon: Gamepad2 },
    { slug: "tv-audio", label: { ru: "Аудио и гаджеты", uz: "Audio va gadjet", en: "Audio & Gear" }, Icon: Headphones },
    { slug: "appliances", label: { ru: "Умный дом", uz: "Aqlli uy", en: "Smart Home" }, Icon: Home },
    { slug: "jjk-volumes", label: { ru: "Манга JJK (0–30)", uz: "Manga JJK (0–30)", en: "JJK Manga (0–30)" }, Icon: BookOpen },
  ];

  const trust = [
    { Icon: Truck, title: t("trust.delivery_title"), desc: t("trust.delivery_desc") },
    { Icon: ShieldCheck, title: t("trust.original_title"), desc: t("trust.original_desc") },
    { Icon: CreditCard, title: t("trust.installment_title"), desc: t("trust.installment_desc") },
    { Icon: Gift, title: t("trust.gift_title"), desc: t("trust.gift_desc") },
  ];

  const brands = ["Apple", "Sony", "Samsung", "ASUS", "Dell", "Huawei", "Lenovo", "Nintendo", "Roborock", "Jujutsu Kaisen"];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-14 sm:space-y-16">
      <h1 className="sr-only">bro.uz — {t("brand_tagline")}</h1>

      {/* Editorial Hero */}
      <HeroCarousel slides={slidesQ.data || []} />

      {/* Restrained Commercial Promo Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            to: "/catalog?product_type=tech",
            code: "NEWYEAR",
            title: t("home_page.promo_tech_title"),
            sub: t("home_page.promo_tech_sub"),
            dot: "bg-primary",
            Icon: Cpu,
          },
          {
            to: "/catalog?category_slug=jjk-volumes&sort_by=volume_asc",
            code: "JUJUTSU10",
            title: t("home_page.promo_manga_title"),
            sub: t("home_page.promo_manga_sub"),
            dot: "bg-crimson",
            Icon: BookOpen,
          },
          {
            to: "/catalog?sort_by=popular",
            code: "ROCKBRO",
            title: t("home_page.promo_rockbro_title"),
            sub: t("home_page.promo_rockbro_sub"),
            dot: "bg-pine",
            Icon: Gift,
          },
        ].map(({ to, code, title, sub, dot, Icon }) => (
          <Link
            key={code}
            to={to}
            className="group relative rounded-2xl bg-surface border border-line hover:border-slate-300 dark:hover:border-slate-600 p-5 sm:p-6 flex items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] transition-all"
          >
            <div className="space-y-2 min-w-0">
              <button
                type="button"
                onClick={(e) => copyPromo(e, code)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted hover:bg-slate-200 dark:hover:bg-slate-700 text-ink text-[11px] font-mono-num font-semibold tracking-wider uppercase transition-colors"
                title={t("home_page.copy_promo")}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                <span>{code}</span>
                {copiedCode === code ? (
                  <Check className="w-3 h-3 text-pine" />
                ) : (
                  <Copy className="w-3 h-3 text-ink-secondary" />
                )}
              </button>
              <div className="text-[17px] font-bold text-ink tracking-tight leading-snug">{title}</div>
              <div className="text-xs text-ink-secondary">{sub}</div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-muted text-ink-secondary group-hover:text-ink group-hover:bg-slate-200/80 dark:group-hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0">
              <Icon className="w-5 h-5" />
            </div>
          </Link>
        ))}
      </div>

      {/* Minimalist Categories Grid */}
      <section>
        <div className="flex items-end justify-between mb-6">
          <div>
            <p className="text-xs font-semibold text-ink-secondary mb-1">{t("home_page.eyebrow_nav")}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">{t("sections.categories")}</h2>
          </div>
          <Link
            to="/catalog"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-secondary hover:text-ink transition-colors"
          >
            {t("sections.all_products")} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickCats.map(({ slug, label, Icon }) => (
            <Link
              key={slug}
              to={`/catalog?category_slug=${slug}`}
              className="group flex flex-col items-center gap-3 p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-slate-300 dark:hover:border-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_10px_24px_-16px_rgba(15,23,42,0.16)] transition-all text-center"
            >
              <div className="w-11 h-11 rounded-xl bg-muted text-ink-secondary group-hover:bg-slate-900 group-hover:text-white dark:group-hover:bg-white dark:group-hover:text-slate-950 flex items-center justify-center transition-colors">
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-xs sm:text-[13px] font-semibold text-ink leading-tight">
                {pickText(label, lang)}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Deals */}
      <section>
        <div className="flex items-end justify-between mb-6">
          <div>
            <p className="text-xs font-semibold text-ink-secondary mb-1">{t("home_page.eyebrow_best")}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">{t("sections.deals")}</h2>
          </div>
          <Link
            to="/catalog?sort_by=popular"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-secondary hover:text-ink transition-colors"
          >
            {t("sections.all_products")} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        {dealsQ.isError ? (
          <div className="ui-card p-8 text-center">
            <p className="text-sm text-ink-secondary mb-3">{t("common.error")}</p>
            <button onClick={() => dealsQ.refetch()} className="ui-btn-primary">
              {t("common.retry")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {dealsQ.isLoading
              ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" />)
              : dealsQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" />)}
          </div>
        )}
      </section>

      {/* Flagship Tech */}
      <section>
        <div className="flex items-end justify-between mb-6">
          <div>
            <p className="text-xs font-semibold text-ink-secondary mb-1">{t("home_page.eyebrow_tech")}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">{t("sections.tech")}</h2>
          </div>
          <Link
            to="/catalog?product_type=tech"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-secondary hover:text-ink transition-colors"
          >
            {t("sections.all_products")} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {techQ.isLoading
            ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" />)
            : techQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" />)}
        </div>
      </section>

      {/* Jujutsu Kaisen Collector Showcase (cohesive dark cards inside dark surface) */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0B0F17] p-6 sm:p-8 lg:p-10 border border-white/10">
        <div className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-blue-600/12 blur-3xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 text-slate-200 border border-white/15 px-3 py-1 text-[11px] font-semibold mb-3">
              <Sparkles className="w-3 h-3 text-slate-300" />
              <span>{t("home_page.jjk_badge", "Коллекционное издание")}</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">{t("sections.manga")}</h2>
            <p className="text-sm text-slate-400 mt-1.5 max-w-xl">
              {t("home_page.jjk_desc")}
            </p>
          </div>
          <Link
            to="/catalog?category_slug=jjk-volumes&sort_by=volume_asc"
            className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-950 font-semibold text-sm px-5 py-3 hover:bg-slate-200 transition-colors shrink-0 self-start sm:self-auto"
          >
            <span>{t("home_page.jjk_all_vols")}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="relative z-10 mb-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-300">
              <Gift className="w-4 h-4 text-slate-400" />
              <span>{t("home_page.jjk_boxsets_title")}</span>
            </h3>
            <Link to="/catalog?category_slug=jjk-boxsets" className="text-xs font-semibold text-slate-400 hover:text-white transition-colors">
              {t("home_page.jjk_all_sets")}
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
            {boxsetsQ.isLoading
              ? Array.from({ length: 4 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" variant="dark" />)
              : boxsetsQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" variant="dark" />)}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {mangaQ.isLoading
            ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="portrait" variant="dark" />)
            : mangaQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="portrait" variant="dark" />)}
        </div>
      </section>

      {/* Value Proposition Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {trust.map(({ Icon, title, desc }) => (
          <div key={title} className="ui-card flex items-start gap-3.5 p-5">
            <div className="w-10 h-10 rounded-xl bg-muted text-ink flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">{title}</h3>
              <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Brands */}
      <section>
        <h2 className="text-lg font-bold text-ink tracking-tight mb-4">{t("sections.brands")}</h2>
        <div className="flex flex-wrap gap-2">
          {brands.map((brand) => (
            <Link
              key={brand}
              to={`/catalog?brand=${encodeURIComponent(brand)}`}
              className="px-4 py-2 rounded-xl bg-surface border border-line hover:border-slate-400 dark:hover:border-slate-500 text-xs sm:text-sm font-semibold text-ink transition-colors"
            >
              {brand}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
