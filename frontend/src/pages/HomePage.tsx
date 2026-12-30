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
    { slug: "smartphones", label: { ru: "Смартфоны", uz: "Smartfonlar", en: "Smartphones" }, Icon: Smartphone, tone: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
    { slug: "laptops", label: { ru: "Ноутбуки", uz: "Noutbuklar", en: "Laptops" }, Icon: Laptop, tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
    { slug: "gaming", label: { ru: "PS5 и гейминг", uz: "PS5 va geyming", en: "PS5 & Gaming" }, Icon: Gamepad2, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
    { slug: "tv-audio", label: { ru: "Аудио и гаджеты", uz: "Audio va gadjet", en: "Audio & Gear" }, Icon: Headphones, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
    { slug: "appliances", label: { ru: "Умный дом", uz: "Aqlli uy", en: "Smart Home" }, Icon: Home, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    { slug: "jjk-volumes", label: { ru: "Манга JJK (0–30)", uz: "Manga JJK (0–30)", en: "JJK Manga (0–30)" }, Icon: BookOpen, tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  ];

  const trust = [
    { Icon: Truck, title: t("trust.delivery_title"), desc: t("trust.delivery_desc"), tone: "bg-blue-500/10 text-primary" },
    { Icon: ShieldCheck, title: t("trust.original_title"), desc: t("trust.original_desc"), tone: "bg-emerald-500/10 text-pine" },
    { Icon: CreditCard, title: t("trust.installment_title"), desc: t("trust.installment_desc"), tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
    { Icon: Gift, title: t("trust.gift_title"), desc: t("trust.gift_desc"), tone: "bg-rose-500/10 text-crimson" },
  ];

  const brands = ["Apple", "Sony", "Samsung", "ASUS", "Dell", "Huawei", "Lenovo", "Nintendo", "Roborock", "Jujutsu Kaisen"];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-5 sm:py-7 space-y-12 sm:space-y-14">
      {/* Editorial Hero */}
      <HeroCarousel slides={slidesQ.data || []} />

      {/* Clean Bento Promo Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            to: "/catalog?product_type=tech",
            code: "NEWYEAR",
            title: t("home_page.promo_tech_title"),
            sub: t("home_page.promo_tech_sub"),
            accent: "from-[#0062FF] via-[#0B46B5] to-[#0A2566]",
            Icon: Cpu,
          },
          {
            to: "/catalog?category_slug=jjk-volumes&sort_by=volume_asc",
            code: "JUJUTSU10",
            title: t("home_page.promo_manga_title"),
            sub: t("home_page.promo_manga_sub"),
            accent: "from-[#E11D48] via-[#B41139] to-[#630820]",
            Icon: BookOpen,
          },
          {
            to: "/catalog?sort_by=popular",
            code: "ROCKBRO",
            title: t("home_page.promo_rockbro_title"),
            sub: t("home_page.promo_rockbro_sub"),
            accent: "from-[#059669] via-[#047857] to-[#064E3B]",
            Icon: Gift,
          },
        ].map(({ to, code, title, sub, accent, Icon }) => (
          <Link
            key={code}
            to={to}
            className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${accent} p-5 sm:p-6 text-white flex items-center justify-between shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all`}
          >
            <div className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-white/10 blur-2xl" />
            <div className="relative z-10 space-y-1.5">
              <button
                type="button"
                onClick={(e) => copyPromo(e, code)}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/16 hover:bg-white/26 border border-white/20 text-[11px] font-mono-num font-bold tracking-wider uppercase transition-colors"
                title={t("home_page.copy_promo")}
              >
                <span>{code}</span>
                {copiedCode === code ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
              </button>
              <div className="text-lg font-extrabold tracking-tight leading-snug">{title}</div>
              <div className="text-xs text-white/80 font-medium">{sub}</div>
            </div>
            <div className="relative z-10 w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center group-hover:scale-110 transition-transform shrink-0">
              <Icon className="w-6 h-6 text-white" />
            </div>
          </Link>
        ))}
      </div>

      {/* Minimalist Categories Grid */}
      <section>
        <div className="flex items-end justify-between mb-5">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-primary mb-1">{t("home_page.eyebrow_nav")}</p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">{t("sections.categories")}</h2>
          </div>
          <Link
            to="/catalog"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-line hover:border-primary/40 text-xs sm:text-sm font-bold text-ink hover:text-primary transition-colors shadow-sm"
          >
            {t("sections.all_products")} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickCats.map(({ slug, label, Icon, tone }) => (
            <Link
              key={slug}
              to={`/catalog?category_slug=${slug}`}
              className="group flex flex-col items-center gap-3 p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-primary/40 shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all text-center"
            >
              <div className={`w-12 h-12 rounded-2xl ${tone} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                <Icon className="w-6 h-6" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-ink leading-tight">
                {pickText(label, lang)}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Deals */}
      <section>
        <div className="flex items-end justify-between mb-5">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-gold mb-1 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> {t("home_page.eyebrow_best")}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">{t("sections.deals")}</h2>
          </div>
          <Link
            to="/catalog?sort_by=popular"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-line hover:border-primary/40 text-xs sm:text-sm font-bold text-ink hover:text-primary transition-colors shadow-sm"
          >
            {t("sections.all_products")} <ArrowRight className="w-3.5 h-3.5" />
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
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4.5">
            {dealsQ.isLoading
              ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" />)
              : dealsQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" />)}
          </div>
        )}
      </section>

      {/* Flagship Tech */}
      <section>
        <div className="flex items-end justify-between mb-5">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-primary mb-1">{t("home_page.eyebrow_tech")}</p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">{t("sections.tech")}</h2>
          </div>
          <Link
            to="/catalog?product_type=tech"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-line hover:border-primary/40 text-xs sm:text-sm font-bold text-ink hover:text-primary transition-colors shadow-sm"
          >
            {t("sections.all_products")} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4.5">
          {techQ.isLoading
            ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" />)
            : techQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" />)}
        </div>
      </section>

      {/* Jujutsu Kaisen Collector Showcase */}
      <section className="relative overflow-hidden rounded-3xl bg-[#070B18] p-6 sm:p-8 lg:p-9 border border-indigo-400/20 shadow-[0_24px_64px_-20px_rgba(7,11,24,0.6)]">
        <div className="pointer-events-none absolute -top-28 -left-24 w-80 h-80 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -right-24 w-96 h-96 rounded-full bg-rose-600/22 blur-3xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/30 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider mb-3">
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>100% Original • Collector Edition</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">{t("sections.manga")}</h2>
            <p className="text-sm text-slate-300 mt-1.5 max-w-xl">
              {t("home_page.jjk_desc")}
            </p>
          </div>
          <Link
            to="/catalog?category_slug=jjk-volumes&sort_by=volume_asc"
            className="inline-flex items-center gap-2 rounded-2xl bg-white text-slate-950 font-extrabold text-sm px-5 py-3 hover:bg-amber-300 transition-colors shadow-lg shrink-0 self-start sm:self-auto"
          >
            <span>{t("home_page.jjk_all_vols")}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="relative z-10 mb-8">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-amber-300 uppercase tracking-widest">
              <Gift className="w-4 h-4" />
              <span>{t("home_page.jjk_boxsets_title")}</span>
            </h3>
            <Link to="/catalog?category_slug=jjk-boxsets" className="text-xs font-bold text-slate-300 hover:text-amber-300 transition-colors">
              {t("home_page.jjk_all_sets")}
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
            {boxsetsQ.isLoading
              ? Array.from({ length: 4 }).map((_, i) => <ProductCardSkeleton key={i} aspect="square" />)
              : boxsetsQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="square" />)}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {mangaQ.isLoading
            ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} aspect="portrait" />)
            : mangaQ.data?.items.map((p) => <ProductCard key={p.id} product={p} aspect="portrait" />)}
        </div>
      </section>

      {/* Value Proposition Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {trust.map(({ Icon, title, desc, tone }) => (
          <div key={title} className="ui-card flex items-start gap-3.5 p-5 hover:shadow-card-hover transition-shadow">
            <div className={`w-11 h-11 rounded-2xl ${tone} flex items-center justify-center shrink-0`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-ink">{title}</h3>
              <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Brands */}
      <section>
        <h2 className="text-lg font-extrabold text-ink tracking-tight mb-4">{t("sections.brands")}</h2>
        <div className="flex flex-wrap gap-2">
          {brands.map((brand) => (
            <Link
              key={brand}
              to={`/catalog?brand=${encodeURIComponent(brand)}`}
              className="px-4 py-2 rounded-xl bg-surface border border-line hover:border-primary/50 hover:text-primary text-xs sm:text-sm font-bold text-ink shadow-sm transition-all"
            >
              {brand}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
