import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, refreshAccessToken } from "./api/client";
import { Footer } from "./components/Footer";
import { GlitchEyeEasterEgg } from "./components/GlitchEyeEasterEgg";
import { Header } from "./components/Header";
import { MobileBottomBar } from "./components/MobileBottomBar";
import { PromoMenuModal } from "./components/PromoMenuModal";
import { SnowCanvas } from "./components/SnowCanvas";
import { ToastContainer } from "./components/ToastContainer";
import { useNotificationsSocket } from "./hooks/useWebSocket";
import { AdminPage } from "./pages/AdminPage";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { CartPage } from "./pages/CartPage";
import { CatalogPage } from "./pages/CatalogPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { ComparePage } from "./pages/ComparePage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OrderDetailPage } from "./pages/OrderDetailPage";
import { ProductDetailPage } from "./pages/ProductDetailPage";
import { ProfilePage } from "./pages/ProfilePage";
import { useAuthStore } from "./stores/useAuthStore";
import { useShopStore } from "./stores/useShopStore";
import { Category, PublicSettings } from "./types";

function AppShell() {
  const darkMode = useShopStore((s) => s.darkMode);
  const snowEnabled = useShopStore((s) => s.snowEnabled);
  const setServerCart = useShopStore((s) => s.setServerCart);
  const user = useAuthStore((s) => s.user);

  // Real-time WebSocket notifications (ticket-based auth)
  useNotificationsSocket();

  // Apply persisted dark winter theme class on mount
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  // Silent session restore via httpOnly refresh cookie on initial load
  useEffect(() => {
    refreshAccessToken().then(async (token) => {
      if (token) {
        try {
          const cartRes = await api.get("/cart");
          setServerCart(cartRes.data.items);
        } catch {
          // ignore
        }
      }
    });
  }, []);

  const catsQ = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await api.get("/categories")).data as Category[],
  });

  const settingsQ = useQuery({
    queryKey: ["public-settings"],
    queryFn: async () => (await api.get("/settings/public")).data as PublicSettings,
  });

  const categories = Array.isArray(catsQ.data) ? catsQ.data : [];
  const publicSettings =
    settingsQ.data && typeof settingsQ.data === "object" ? settingsQ.data : undefined;
  const snowActive =
    (publicSettings?.seasonal_decor_enabled ?? true) && snowEnabled;

  // Sync server cart when user changes
  useEffect(() => {
    if (user) {
      api
        .get("/cart")
        .then((res) => setServerCart(res.data.items))
        .catch(() => {});
    }
  }, [user?.id]);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink transition-colors duration-200">
      <SnowCanvas active={snowActive} />
      <Header categories={categories} publicSettings={publicSettings} />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage categories={categories} />} />
          <Route path="/catalog" element={<CatalogPage categories={categories} />} />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/favorites" element={<FavoritesPage />} />
          <Route path="/cart" element={<CartPage publicSettings={publicSettings} />} />
          <Route path="/checkout" element={<CheckoutPage publicSettings={publicSettings} />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin/*" element={<AdminPage categories={categories} />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <Footer />
      <MobileBottomBar />
      <ToastContainer />
      <PromoMenuModal />
      <GlitchEyeEasterEgg />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
