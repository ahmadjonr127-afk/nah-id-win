import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";
import { useShopStore } from "../stores/useShopStore";
import { PaginatedProducts } from "../types";

export function FavoritesPage() {
  const { t } = useTranslation();
  const favoriteIds = useShopStore((s) => s.favoriteIds);

  const productsQ = useQuery({
    queryKey: ["all-for-favs"],
    enabled: favoriteIds.length > 0,
    queryFn: async () => (await api.get("/products?size=100")).data as PaginatedProducts,
  });

  if (favoriteIds.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Heart className="w-12 h-12 mx-auto text-crimson/70" />
        <h1 className="text-2xl font-extrabold text-ink">{t("favorites")}</h1>
        <p className="text-sm text-ink-secondary">{t("favorites_page.empty_desc")}</p>
        <Link to="/catalog" className="inline-flex px-5 py-2.5 rounded-md bg-primary text-white font-bold text-sm">
          {t("cart_page.go_catalog")}
        </Link>
      </div>
    );
  }

  const items = (productsQ.data?.items || []).filter((p) => favoriteIds.includes(p.id));

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 space-y-5">
      <h1 className="text-2xl font-extrabold text-ink">{t("favorites")} ({favoriteIds.length})</h1>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {productsQ.isLoading
          ? Array.from({ length: 4 }).map((_, i) => <ProductCardSkeleton key={i} />)
          : items.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </div>
  );
}
