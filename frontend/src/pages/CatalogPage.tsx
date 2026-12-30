import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";
import { pickText } from "../lib/format";
import { Category, Lang, PaginatedProducts } from "../types";

export function CatalogPage({ categories }: { categories: Category[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const [params, setParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const search = params.get("search") || "";
  const categorySlug = params.get("category_slug") || "";
  const productType = params.get("product_type") || "";
  const brand = params.get("brand") || "";
  const minPrice = params.get("min_price") || "";
  const maxPrice = params.get("max_price") || "";
  const inStock = params.get("in_stock") === "true";
  const mangaLang = params.get("manga_lang") || "";
  const sortBy = params.get("sort_by") || "popular";
  const page = Number(params.get("page") || "1");

  const updateParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    });
    if (!("page" in patch)) next.set("page", "1");
    setParams(next);
  };

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    if (search) sp.set("search", search);
    if (categorySlug) sp.set("category_slug", categorySlug);
    if (productType) sp.set("product_type", productType);
    if (brand) sp.set("brand", brand);
    if (minPrice) sp.set("min_price", minPrice);
    if (maxPrice) sp.set("max_price", maxPrice);
    if (inStock) sp.set("in_stock", "true");
    if (mangaLang) sp.set("manga_lang", mangaLang);
    sp.set("sort_by", sortBy);
    sp.set("page", String(page));
    sp.set("size", "12");
    return sp.toString();
  }, [search, categorySlug, productType, brand, minPrice, maxPrice, inStock, mangaLang, sortBy, page]);

  const productsQ = useQuery({
    queryKey: ["products", queryString],
    queryFn: async () => (await api.get(`/products?${queryString}`)).data as PaginatedProducts,
  });

  const brandsQ = useQuery({
    queryKey: ["brands", productType],
    queryFn: async () =>
      (await api.get(`/products/brands${productType ? `?product_type=${productType}` : ""}`))
        .data as string[],
  });

  const filterPanel = (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-extrabold text-ink">{t("filters.title")}</h3>
        <button
          type="button"
          onClick={() => setParams(new URLSearchParams())}
          className="text-xs font-bold text-primary hover:underline"
        >
          {t("filters.reset")}
        </button>
      </div>

      {/* Type quick toggle */}
      <div>
        <label className="text-xs font-bold text-ink-secondary uppercase tracking-wider block mb-2">
          {t("catalog_page.direction")}
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { v: "", l: t("filters.all") },
            { v: "tech", l: t("nav_tech") },
            { v: "manga", l: t("filters.type_manga", "Манга") },
          ].map((opt) => (
            <button
              key={opt.v}
              type="button"
              onClick={() => updateParam({ product_type: opt.v || null, category_slug: null })}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                productType === opt.v
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white"
                  : "bg-surface border-line text-ink hover:border-slate-400 dark:hover:border-slate-500"
              }`}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      {/* Categories tree */}
      <div>
        <label className="text-xs font-bold text-ink-secondary uppercase tracking-wider block mb-2">
          {t("filters.category")}
        </label>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => updateParam({ category_slug: null })}
            className={`w-full text-left px-2.5 py-1.5 rounded-md text-sm font-semibold ${
              !categorySlug ? "bg-primary/10 text-primary" : "text-ink hover:bg-muted"
            }`}
          >
            {t("filters.all")}
          </button>
          {categories.map((root) => (
            <div key={root.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => updateParam({ category_slug: root.slug, product_type: null })}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-sm font-bold ${
                  categorySlug === root.slug ? "bg-primary/10 text-primary" : "text-ink hover:bg-muted"
                }`}
              >
                {pickText(root.name, lang)}
              </button>
              {root.children.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => updateParam({ category_slug: sub.slug, product_type: null })}
                  className={`w-full text-left pl-6 pr-2 py-1 rounded-md text-xs font-semibold ${
                    categorySlug === sub.slug
                      ? "bg-primary/10 text-primary"
                      : "text-ink-secondary hover:bg-muted hover:text-ink"
                  }`}
                >
                  {pickText(sub.name, lang)}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Price range */}
      <div>
        <label className="text-xs font-bold text-ink-secondary uppercase tracking-wider block mb-2">
          {t("filters.price")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            value={minPrice}
            placeholder={t("filters.min")}
            onChange={(e) => updateParam({ min_price: e.target.value || null })}
            className="px-2.5 py-2 rounded-md border border-line bg-canvas text-sm text-ink focus:border-primary focus:outline-none"
          />
          <input
            type="number"
            min={0}
            value={maxPrice}
            placeholder={t("filters.max")}
            onChange={(e) => updateParam({ max_price: e.target.value || null })}
            className="px-2.5 py-2 rounded-md border border-line bg-canvas text-sm text-ink focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {/* Brand select */}
      <div>
        <label className="text-xs font-bold text-ink-secondary uppercase tracking-wider block mb-2">
          {t("filters.brand")}
        </label>
        <select
          value={brand}
          onChange={(e) => updateParam({ brand: e.target.value || null })}
          className="w-full px-3 py-2 rounded-md border border-line bg-canvas text-sm font-semibold text-ink focus:border-primary focus:outline-none"
        >
          <option value="">{t("filters.all")}</option>
          {(brandsQ.data || []).map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      </div>

      {/* Manga Language */}
      {(productType === "manga" || categorySlug.includes("jjk") || categorySlug === "manga") && (
        <div>
          <label className="text-xs font-bold text-ink-secondary uppercase tracking-wider block mb-2">
            {t("filters.manga_lang")}
          </label>
          <div className="grid grid-cols-4 gap-1">
            {["", "RU", "EN", "JP"].map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => updateParam({ manga_lang: ml || null })}
                className={`py-1.5 rounded-md text-xs font-bold border ${
                  mangaLang === ml
                    ? "bg-primary text-white border-primary"
                    : "bg-surface border-line text-ink hover:border-primary/40"
                }`}
              >
                {ml || t("filters.all")}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* In stock toggle */}
      <label className="flex items-center gap-2.5 cursor-pointer text-sm font-semibold text-ink">
        <input
          type="checkbox"
          checked={inStock}
          onChange={(e) => updateParam({ in_stock: e.target.checked ? "true" : null })}
          className="w-4 h-4 rounded accent-primary"
        />
        <span>{t("filters.in_stock_only")}</span>
      </label>
    </div>
  );

  const isMangaOnlyView =
    productType === "manga" ||
    categorySlug === "manga" ||
    categorySlug === "jjk-volumes" ||
    categorySlug === "jjk-boxsets";
  const cardAspect = isMangaOnlyView ? "portrait" : "square";

  const data = productsQ.data;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">
            {search ? `«${search}»` : t("catalog")}
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            {t("filters.found", { count: data?.total ?? 0 })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-line bg-surface text-sm font-bold text-ink"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{t("filters.title")}</span>
          </button>

          <select
            value={sortBy}
            onChange={(e) => updateParam({ sort_by: e.target.value })}
            aria-label={t("filters.sort")}
            className="px-3 py-2 rounded-md border border-line bg-surface text-sm font-bold text-ink focus:border-primary focus:outline-none"
          >
            <option value="popular">{t("filters.sort_popular")}</option>
            <option value="price_asc">{t("filters.sort_price_asc")}</option>
            <option value="price_desc">{t("filters.sort_price_desc")}</option>
            <option value="newest">{t("filters.sort_newest")}</option>
            <option value="volume_asc">{t("filters.sort_volume_asc")}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="sticky top-28 ui-card p-5">
            {filterPanel}
          </div>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {productsQ.isError ? (
            <div className="rounded-lg bg-surface border border-line p-10 text-center">
              <p className="text-ink font-bold mb-3">{t("common.error")}</p>
              <button
                onClick={() => productsQ.refetch()}
                className="px-5 py-2.5 rounded-md bg-primary text-white text-sm font-bold"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : productsQ.isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
              {Array.from({ length: 9 }).map((_, i) => (
                <ProductCardSkeleton key={i} aspect={cardAspect} />
              ))}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="rounded-lg bg-surface border border-line p-12 text-center">
              <p className="text-lg font-extrabold text-ink mb-2">
                {t("filters.found", { count: 0 })}
              </p>
              <button
                onClick={() => setParams(new URLSearchParams())}
                className="mt-2 px-5 py-2.5 rounded-md bg-primary text-white text-sm font-bold"
              >
                {t("filters.reset")}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
                {data.items.map((p) => (
                  <ProductCard key={p.id} product={p} aspect={cardAspect} />
                ))}
              </div>

              {/* Pagination */}
              {data.pages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParam({ page: String(page - 1) })}
                    className="p-2 rounded-md border border-line bg-surface disabled:opacity-40 hover:border-primary"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  {Array.from({ length: data.pages }, (_, i) => i + 1).map((pNum) => (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => updateParam({ page: String(pNum) })}
                      className={`min-w-[36px] h-9 rounded-md text-sm font-bold border transition-colors ${
                        pNum === page
                          ? "bg-primary text-white border-primary"
                          : "bg-surface border-line text-ink hover:border-primary"
                      }`}
                    >
                      {pNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={page >= data.pages}
                    onClick={() => updateParam({ page: String(page + 1) })}
                    className="p-2 rounded-md border border-line bg-surface disabled:opacity-40 hover:border-primary"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileFiltersOpen(false)} />
          <div className="relative z-10 w-80 max-w-[88vw] bg-surface h-full overflow-y-auto p-5 shadow-2xl">
            <div className="flex justify-end mb-2">
              <button
                onClick={() => setMobileFiltersOpen(false)}
                className="p-1.5 rounded-md border border-line text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {filterPanel}
          </div>
        </div>
      )}
    </div>
  );
}
