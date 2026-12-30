import { Heart, Home, LayoutGrid, ShoppingCart, User } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";

export function MobileBottomBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const { guestCart, serverCart, favoriteIds } = useShopStore();
  const cartCount = (user ? serverCart : guestCart).reduce((sum, i) => sum + i.quantity, 0);

  const items = [
    { to: "/", label: t("home"), Icon: Home, badge: 0 },
    { to: "/catalog", label: t("catalog"), Icon: LayoutGrid, badge: 0 },
    { to: "/cart", label: t("cart"), Icon: ShoppingCart, badge: cartCount },
    { to: "/favorites", label: t("favorites"), Icon: Heart, badge: favoriteIds.length },
    { to: user ? "/profile" : "/login", label: t("profile"), Icon: User, badge: 0 },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface/95 backdrop-blur-md border-t border-line h-16 px-2 flex items-center justify-around">
      {items.map(({ to, label, Icon, badge }) => {
        const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
        return (
          <Link
            key={to}
            to={to}
            className={`relative flex flex-col items-center justify-center flex-1 py-1.5 text-[10px] font-bold transition-colors ${
              active ? "text-primary" : "text-ink-secondary"
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="mt-0.5 truncate max-w-[64px]">{label}</span>
            {badge > 0 && (
              <span className="absolute top-0.5 right-3 min-w-[16px] h-[16px] rounded-full bg-crimson text-white text-[9px] font-extrabold flex items-center justify-center px-1">
                {badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
