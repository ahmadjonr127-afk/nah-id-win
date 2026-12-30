import { useQuery } from "@tanstack/react-query";
import { Scale, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, formatPrice, pickText } from "../lib/format";
import { useShopStore } from "../stores/useShopStore";
import { Lang, Product } from "../types";

export function ComparePage() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const { compareIds, removeCompare, clearCompare } = useShopStore();

  const compareQ = useQuery({
    queryKey: ["compare", compareIds.join(",")],
    enabled: compareIds.length > 0,
    queryFn: async () =>
      (await api.get(`/compare?ids=${compareIds.join(",")}`)).data as Product[],
  });

  if (compareIds.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Scale className="w-12 h-12 mx-auto text-primary/70" />
        <h1 className="text-2xl font-extrabold text-ink">{t("compare")}</h1>
        <p className="text-sm text-ink-secondary">{t("compare_page.empty_desc")}</p>
        <Link to="/catalog" className="inline-flex px-5 py-2.5 rounded-md bg-primary text-white font-bold text-sm">
          {t("cart_page.go_catalog")}
        </Link>
      </div>
    );
  }

  const products = compareQ.data || [];
  const allAttrKeys = Array.from(
    new Set(products.flatMap((p) => Object.keys(p.attributes || {})))
  );

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-ink">{t("compare")} ({products.length}/4)</h1>
        <button onClick={clearCompare} className="inline-flex items-center gap-1.5 text-xs font-bold text-crimson hover:underline">
          <Trash2 className="w-3.5 h-3.5" />
          {t("compare_page.clear")}
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="p-4 text-left text-xs font-bold uppercase text-ink-secondary w-48">{t("compare_page.param")}</th>
              {products.map((p) => (
                <th key={p.id} className="p-4 align-top text-left relative">
                  <button
                    onClick={() => removeCompare(p.id)}
                    className="absolute top-2 right-2 p-1 rounded hover:bg-muted text-ink-secondary hover:text-crimson"
                    aria-label="Remove"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <img
                    src={assetUrl(p.images[0]?.url)}
                    alt=""
                    className="w-24 h-24 object-contain bg-[#F4F7FA] rounded-md p-2 mb-2"
                  />
                  <Link to={`/products/${p.id}`} className="font-bold text-ink hover:text-primary line-clamp-2">
                    {pickText(p.name, lang)}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="p-3.5 font-bold text-ink-secondary">{t("compare_page.price")}</td>
              {products.map((p) => (
                <td key={p.id} className="p-3.5 font-extrabold text-primary">
                  {formatPrice(p.min_price, lang)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-3.5 font-bold text-ink-secondary">{t("compare_page.brand")}</td>
              {products.map((p) => (
                <td key={p.id} className="p-3.5 font-semibold text-ink">{p.brand}</td>
              ))}
            </tr>
            {allAttrKeys.map((key) => {
              const vals = products.map((p) => String(p.attributes?.[key] ?? "—"));
              const differs = new Set(vals).size > 1;
              return (
                <tr key={key} className={differs ? "bg-amber-500/10" : ""}>
                  <td className="p-3.5 font-bold text-ink-secondary capitalize">
                    {key.replace(/_/g, " ")}
                    {differs && <span className="ml-1.5 text-[10px] text-gold font-extrabold">•</span>}
                  </td>
                  {vals.map((val, idx) => (
                    <td key={products[idx].id} className="p-3.5 font-semibold text-ink">
                      {val}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
