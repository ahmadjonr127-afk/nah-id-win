import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Gift,
  Image as ImageIcon,
  MapPin,
  Package,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { assetUrl, extractErrorMessage, formatPrice, pickText } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import {
  Category,
  Lang,
  Order,
  PaginatedProducts,
  Product,
  PromoCode,
  PublicSettings,
  Slide,
  User,
} from "../types";

type Tab = "dashboard" | "orders" | "products" | "slides" | "promos" | "users" | "settings";

const STATUS_BADGE: Record<string, string> = {
  new: "bg-primary/15 text-primary",
  confirmed: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  in_progress: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  completed: "bg-pine/15 text-pine",
  cancelled: "bg-crimson/15 text-crimson",
  pending: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  paid: "bg-pine/15 text-pine",
  failed: "bg-crimson/15 text-crimson",
  refunded: "bg-slate-500/20 text-ink-secondary",
};

const PRESET_IMAGES = [
  "/images/tech/iphone-13-pro.webp",
  "/images/tech/macbook-pro.webp",
  "/images/tech/ps5-studio.jpg",
  "/images/tech/nintendo-switch.jpg",
  "/images/tech/airpods-max.webp",
  "/images/tech/samsung-s10.webp",
  "/images/tech/asus-zenbook.webp",
  "/images/tech/dell-xps.webp",
  "/images/tech/ipad-mini.webp",
  "/images/tech-vacuum.jpg",
  "/images/manga/jjk-0.jpg",
  "/images/manga/jjk-1.jpg",
  "/images/manga/jjk-box-1-10.jpg",
];

function slugify(input: string): string {
  const map: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z",
    и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
    ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };
  return input
    .toLowerCase()
    .split("")
    .map((ch) => map[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function AdminPage({ categories }: { categories: Category[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<Tab>("orders");

  if (!user || (user.role !== "admin" && user.role !== "manager")) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="text-6xl font-extrabold text-crimson">403</div>
        <h1 className="text-2xl font-extrabold text-ink">{t("admin.forbidden_title")}</h1>
        <p className="text-sm text-ink-secondary">
          {t("admin.forbidden_desc")}
        </p>
        <Link to="/" className="ui-btn-primary">{t("notfound.go_home")}</Link>
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  const tabs: Array<{ id: Tab; label: string; Icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: "dashboard", label: t("admin.tab_dashboard"), Icon: BarChart3 },
    { id: "orders", label: t("admin.tab_orders"), Icon: ShoppingBag },
    { id: "products", label: t("admin.tab_products"), Icon: Package },
    { id: "slides", label: t("admin.tab_slides"), Icon: ImageIcon, adminOnly: true },
    { id: "promos", label: t("admin.tab_promos"), Icon: Tag, adminOnly: true },
    { id: "users", label: t("admin.tab_users"), Icon: Users, adminOnly: true },
    { id: "settings", label: t("admin.tab_settings"), Icon: Settings, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((x) => !x.adminOnly || isAdmin);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-primary">
            <ShieldCheck className="w-3.5 h-3.5" />
            {isAdmin ? "Admin Control Center" : "Manager Workspace"}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            {isAdmin ? t("admin_panel") : t("manager_panel")}
          </h1>
        </div>
        <Link to="/" className="ui-btn-ghost text-xs px-4 py-2">
          {t("admin.to_store")}
        </Link>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {visibleTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              tab === id
                ? "bg-primary text-white shadow-sm shadow-blue-600/20"
                : "bg-surface border border-line text-ink hover:border-primary/40"
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === "dashboard" && <DashboardTab lang={lang} onJumpOrders={() => setTab("orders")} />}
      {tab === "orders" && <OrdersTab lang={lang} />}
      {tab === "products" && <ProductsTab categories={categories} lang={lang} />}
      {tab === "slides" && isAdmin && <SlidesTab lang={lang} />}
      {tab === "promos" && isAdmin && <PromosTab lang={lang} />}
      {tab === "users" && isAdmin && <UsersTab currentUser={user} />}
      {tab === "settings" && isAdmin && <SettingsTab />}
    </div>
  );
}

/* ================= DASHBOARD ================= */
function DashboardTab({ lang, onJumpOrders }: { lang: Lang; onJumpOrders: () => void }) {
  const [days, setDays] = useState<7 | 30>(30);
  const { t } = useTranslation();
  const dashQ = useQuery({
    queryKey: ["admin-dashboard", days],
    queryFn: async () => (await api.get(`/admin/dashboard?days=${days}`)).data,
  });

  if (dashQ.isLoading) return <div className="h-96 rounded-2xl bg-surface border border-line animate-pulse" />;
  const data = dashQ.data;
  if (!data) return null;

  const kpi = data.kpi;
  const techPct = Math.round((kpi.tech_revenue / Math.max(1, kpi.total_revenue)) * 100);
  const mangaPct = Math.max(0, 100 - techPct);

  const cards = [
    { label: t("admin.kpi_revenue"), value: formatPrice(kpi.total_revenue, lang), sub: t("admin.kpi_paid", { amount: formatPrice(kpi.paid_revenue, lang) }), tone: "text-primary" },
    { label: t("admin.kpi_orders"), value: String(kpi.total_orders), sub: t("admin.kpi_orders_sub", { new: kpi.new_orders, self: kpi.self_orders ?? 0 }), tone: "text-pine" },
    { label: t("admin.kpi_verified"), value: String(kpi.verified_paid_orders ?? 0), sub: t("admin.kpi_completed", { n: kpi.completed_orders }), tone: "text-indigo-500" },
    { label: t("admin.kpi_products_users"), value: `${kpi.products_count} / ${kpi.users_count}`, sub: t("admin.kpi_active_records"), tone: "text-crimson" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="ui-card p-5 space-y-1">
            <p className="text-xs font-bold text-ink-secondary">{c.label}</p>
            <p className={`text-2xl font-extrabold tracking-tight tabular-nums ${c.tone}`}>{c.value}</p>
            <p className="text-[11px] text-ink-secondary">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 ui-card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-extrabold text-ink">{t("admin.revenue_chart", { days })}</h2>
            <div className="flex gap-1.5">
              {([7, 30] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    days === d ? "bg-primary text-white" : "bg-canvas border border-line text-ink"
                  }`}
                >
                  {t("admin.days_short", { d })}
                </button>
              ))}
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.chart}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0062FF" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0062FF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000000)}M`} />
                <Tooltip formatter={(val: number) => formatPrice(val, lang)} />
                <Area type="monotone" dataKey="revenue" stroke="#0062FF" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 ui-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h2 className="text-base font-extrabold text-ink">{t("admin.revenue_share")}</h2>
            <div className="h-4 rounded-full overflow-hidden flex bg-muted">
              <div className="bg-primary h-full transition-all" style={{ width: `${techPct}%` }} />
              <div className="bg-crimson h-full transition-all" style={{ width: `${mangaPct}%` }} />
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line">
                <span className="flex items-center gap-2 font-bold text-ink">
                  <span className="w-3 h-3 rounded-full bg-primary" /> {t("admin.tech_pct", { pct: techPct })}
                </span>
                <span className="font-extrabold tabular-nums">{formatPrice(kpi.tech_revenue, lang)}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line">
                <span className="flex items-center gap-2 font-bold text-ink">
                  <span className="w-3 h-3 rounded-full bg-crimson" /> {t("admin.manga_pct", { pct: mangaPct })}
                </span>
                <span className="font-extrabold tabular-nums">{formatPrice(kpi.manga_revenue, lang)}</span>
              </div>
            </div>
          </div>
          <button onClick={onJumpOrders} className="ui-btn-primary w-full py-3">
            {t("admin.all_orders_link")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 ui-card p-5">
          <h3 className="text-base font-extrabold text-ink mb-3">{t("admin.recent_orders")}</h3>
          <div className="divide-y divide-line text-sm">
            {(data.recent_orders as Order[]).map((o) => (
              <Link
                key={o.id}
                to={`/orders/${o.id}`}
                className="flex items-center justify-between gap-2 py-3 hover:bg-muted/40 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num font-extrabold text-xs text-primary">#{o.order_number}</span>
                    {o.is_self_order && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[9.5px] font-extrabold uppercase">
                        {t("admin.you_badge")}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-secondary truncate">
                    {o.contact_name} {o.customer_email ? `• ${o.customer_email}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE[o.status]}`}>
                    {t(`statuses.${o.status}`)}
                  </span>
                  <span className="font-extrabold text-xs tabular-nums">{formatPrice(o.total, lang)}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 ui-card p-5">
          <h3 className="text-base font-extrabold text-ink mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-gold" /> {t("admin.low_stock")}
          </h3>
          <div className="space-y-2 text-xs">
            {data.low_stock.map((item: { variant_id: number; sku: string; label: string; stock: number; product_name: Record<Lang, string> }) => (
              <div key={item.variant_id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line">
                <div className="min-w-0">
                  <div className="font-bold text-ink truncate">{pickText(item.product_name, lang)}</div>
                  <div className="text-ink-secondary font-mono-num">{item.sku} • {item.label}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-lg font-extrabold shrink-0 ${item.stock <= 2 ? "bg-crimson/15 text-crimson" : "bg-amber-500/20 text-amber-700 dark:text-amber-300"}`}>
                  {t("admin.pcs_short", { n: item.stock })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= ORDERS (FULL CUSTOMER & SELF-ORDER VISIBILITY) ================= */
function OrdersTab({ lang }: { lang: Lang }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);

  const [scope, setScope] = useState<"all" | "mine" | "others">("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [page, setPage] = useState(1);
  const [imeiDrafts, setImeiDrafts] = useState<Record<number, string>>({});

  const ordersQ = useQuery({
    queryKey: ["admin-orders", scope, search, statusFilter, paymentFilter, page],
    queryFn: async () => {
      const sp = new URLSearchParams();
      sp.set("scope", scope);
      sp.set("page", String(page));
      sp.set("size", "15");
      if (statusFilter) sp.set("status", statusFilter);
      if (paymentFilter) sp.set("payment_status", paymentFilter);
      if (search.trim()) sp.set("search", search.trim());
      return (await api.get(`/orders?${sp.toString()}`)).data as {
        items: Order[];
        total: number;
        page: number;
        pages: number;
      };
    },
  });

  const changeStatus = async (orderId: number, status: string) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      pushToast({ title: t("admin.status_updated", { status: t(`statuses.${status}`) }), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const markCashPaid = async (orderId: number) => {
    try {
      await api.patch(`/orders/${orderId}/mark-paid`, { note: "Оплата получена администратором" });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      pushToast({ title: t("admin.marked_paid"), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const saveImei = async (orderId: number, itemId: number) => {
    const val = (imeiDrafts[itemId] || "").trim();
    if (!val) return;
    try {
      await api.patch(`/orders/${orderId}/items/${itemId}/imei`, { imei: val });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      pushToast({ title: t("admin.imei_saved"), variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const nextTransitions: Record<string, string[]> = {
    new: ["confirmed", "cancelled"],
    confirmed: ["in_progress", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };

  const orders = ordersQ.data?.items || [];

  return (
    <div className="space-y-5">
      {/* Scope segmented pills + filters */}
      <div className="ui-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-line bg-canvas p-1 text-xs font-bold">
            {[
              { id: "all" as const, label: t("admin.filter_all_orders") },
              { id: "mine" as const, label: t("admin.filter_mine") },
              { id: "others" as const, label: t("admin.filter_others") },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => { setScope(s.id); setPage(1); }}
                className={`px-3.5 py-2 rounded-lg transition-all ${
                  scope === s.id ? "bg-surface text-primary shadow-sm" : "text-ink-secondary hover:text-ink"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-bold text-ink-secondary">
            {t("admin.orders_found")} <span className="text-ink">{ordersQ.data?.total ?? 0}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={t("admin.orders_search")}
            className="ui-input sm:col-span-6"
          />
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="ui-input sm:col-span-3 font-bold"
          >
            <option value="">{t("admin.any_status")}</option>
            {["new", "confirmed", "in_progress", "completed", "cancelled"].map((s) => (
              <option key={s} value={s}>{t(`statuses.${s}`)}</option>
            ))}
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => { setPaymentFilter(e.target.value); setPage(1); }}
            className="ui-input sm:col-span-3 font-bold"
          >
            <option value="">{t("admin.any_payment")}</option>
            {["pending", "paid", "failed", "refunded"].map((s) => (
              <option key={s} value={s}>{t(`statuses.${s}`)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Orders List */}
      {ordersQ.isLoading ? (
        <div className="h-64 rounded-2xl bg-surface border border-line animate-pulse" />
      ) : orders.length === 0 ? (
        <div className="ui-card p-12 text-center text-sm text-ink-secondary">
          {t("admin.no_orders_found")}
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div
              key={o.id}
              className={`ui-card p-5 space-y-4 transition-colors ${
                o.is_self_order ? "border-indigo-400/50 bg-indigo-500/[0.02]" : ""
              }`}
            >
              {/* Header row */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/orders/${o.id}`} className="font-mono-num font-extrabold text-base text-primary hover:underline">
                      #{o.order_number}
                    </Link>
                    {o.is_self_order && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-extrabold uppercase tracking-wider shadow-sm">
                        <UserIcon className="w-3 h-3" /> {t("admin.self_order_badge")}
                      </span>
                    )}
                    {o.gift_wrap_requested && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-crimson/15 text-crimson text-[10px] font-bold">
                        <Gift className="w-3 h-3" /> {t("admin.gift_badge")}
                      </span>
                    )}
                    {o.promo_code_snapshot && (
                      <span className="px-2 py-0.5 rounded-full bg-pine/15 text-pine text-[10px] font-mono-num font-bold">
                        {o.promo_code_snapshot} (−{formatPrice(o.discount_amount, lang)})
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-secondary">{new Date(o.created_at).toLocaleString()}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${STATUS_BADGE[o.status]}`}>
                    {t(`statuses.${o.status}`)}
                  </span>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${STATUS_BADGE[o.payment_status]}`}>
                    {t(`statuses.${o.payment_status}`)}
                  </span>
                  <span className="text-lg font-extrabold text-ink tabular-nums ml-1">
                    {formatPrice(o.total, lang)}
                  </span>
                </div>
              </div>

              {/* Who ordered & Delivery & Payment Verification row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-canvas border border-line space-y-0.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-secondary">{t("admin.buyer")}</div>
                  <div className="font-bold text-ink">{o.contact_name}</div>
                  <div className="font-mono-num text-ink-secondary">{o.contact_phone}</div>
                  {o.customer_email && (
                    <div className="text-ink-secondary truncate">
                      {o.customer_email} {o.customer_role ? `(${o.customer_role})` : ""}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-canvas border border-line space-y-0.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-secondary flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {t("admin.delivery")}
                  </div>
                  <div className="font-bold text-ink">
                    {o.delivery_method === "delivery" ? t("admin.courier") : t("admin.pickup")}
                  </div>
                  <div className="text-ink-secondary">{o.address || t("admin.showroom")}</div>
                  {o.comment && <div className="italic text-ink-secondary">«{o.comment}»</div>}
                </div>

                <div className="p-3 rounded-xl bg-canvas border border-line space-y-0.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-secondary">{t("admin.pay_check")}</div>
                  <div className="font-bold text-ink capitalize">{t("admin.method", { m: o.payment_method })}</div>
                  {o.latest_payment ? (
                    <>
                      <div className={`font-bold flex items-center gap-1 ${o.latest_payment.verified ? "text-pine" : o.latest_payment.failure_reason ? "text-crimson" : "text-amber-600 dark:text-amber-300"}`}>
                        {o.latest_payment.verified && <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>
                          {o.latest_payment.verified
                            ? t("admin.hmac_verified")
                            : o.latest_payment.failure_reason || o.latest_payment.status}
                        </span>
                      </div>
                      <div className="font-mono-num text-[10.5px] text-ink-secondary truncate">
                        {o.latest_payment.masked_card ? `${(o.latest_payment.card_brand || "").toUpperCase()} ${o.latest_payment.masked_card}` : o.latest_payment.transaction_ref}
                      </div>
                    </>
                  ) : (
                    <div className="text-ink-secondary">{t("admin.no_card_attempts")}</div>
                  )}
                </div>
              </div>

              {/* Order Items with Thumbnails & IMEI */}
              <div className="space-y-2 text-xs">
                {o.items.map((it) => (
                  <div key={it.id} className="flex flex-wrap items-center justify-between gap-3 bg-canvas/70 border border-line/70 rounded-xl p-2.5">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={assetUrl(it.image_snapshot)}
                        alt=""
                        className="w-11 h-11 rounded-lg bg-white dark:bg-[#192438] object-contain p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-ink truncate">
                          {it.quantity} × {pickText(it.title_snapshot, lang)}
                        </div>
                        <div className="text-ink-secondary">
                          {it.variant_label_snapshot} • {formatPrice(it.line_total, lang)}
                        </div>
                      </div>
                    </div>
                    {it.product_type_snapshot === "tech" && (
                      <div className="flex items-center gap-1.5">
                        <input
                          placeholder="IMEI"
                          defaultValue={it.imei || ""}
                          onChange={(e) => setImeiDrafts({ ...imeiDrafts, [it.id]: e.target.value })}
                          className="px-2.5 py-1.5 rounded-lg border border-line bg-surface font-mono-num text-[11px] w-36"
                        />
                        <button
                          onClick={() => saveImei(o.id, it.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-primary text-white text-[10.5px] font-bold"
                        >
                          OK
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  {nextTransitions[o.status]?.map((st) => (
                    <button
                      key={st}
                      onClick={() => changeStatus(o.id, st)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold text-white transition-opacity hover:opacity-90 ${
                        st === "cancelled" ? "bg-crimson" : st === "completed" ? "bg-pine" : "bg-primary"
                      }`}
                    >
                      → {t(`statuses.${st}`)}
                    </button>
                  ))}
                  {o.status !== "cancelled" && o.payment_status !== "paid" && o.payment_method === "cash" && (
                    <button
                      onClick={() => markCashPaid(o.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:opacity-90"
                    >
                      <Banknote className="w-3.5 h-3.5" /> {t("admin.confirm_cash")}
                    </button>
                  )}
                </div>
                <Link to={`/orders/${o.id}`} className="text-xs font-bold text-primary hover:underline">
                  {t("admin.receipt_history")}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {ordersQ.data && ordersQ.data.pages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="p-2 rounded-xl border border-line bg-surface disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-ink px-2">
            {t("admin.page_of", { page, pages: ordersQ.data.pages })}
          </span>
          <button
            disabled={page >= ordersQ.data.pages}
            onClick={() => setPage((p) => p + 1)}
            className="p-2 rounded-xl border border-line bg-surface disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ================= PRODUCTS CRUD (UPLOAD + VARIANTS + 3 LANGS) ================= */
interface VariantDraft {
  sku: string;
  label: string;
  price: number;
  old_price: string;
  stock: number;
}

function ProductsTab({ categories, lang }: { categories: Category[]; lang: Lang }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | "tech" | "manga">("");
  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [langTab, setLangTab] = useState<Lang>("ru");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const flatCats = categories.flatMap((c) =>
    c.children.length > 0
      ? c.children.map((ch) => ({ ...ch, group: c.name.ru }))
      : [{ ...c, group: c.name.ru }]
  );

  const [categoryId, setCategoryId] = useState<number>(flatCats[0]?.id || 1);
  const [slug, setSlug] = useState("");
  const [brand, setBrand] = useState("Apple");
  const [productType, setProductType] = useState<"tech" | "manga">("tech");
  const [names, setNames] = useState({ ru: "", uz: "", en: "" });
  const [descs, setDescs] = useState({ ru: "", uz: "", en: "" });
  const [warranty, setWarranty] = useState<number>(12);
  const [isFeatured, setIsFeatured] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [badges, setBadges] = useState<string[]>(["original", "new_year_sale"]);
  const [images, setImages] = useState<string[]>(["/images/tech/iphone-13-pro.webp"]);
  const [newImgUrl, setNewImgUrl] = useState("");
  const [variants, setVariants] = useState<VariantDraft[]>([
    { sku: "", label: "Standard", price: 1500000, old_price: "", stock: 10 },
  ]);

  const productsQ = useQuery({
    queryKey: ["admin-products", search, typeFilter],
    queryFn: async () => {
      const sp = new URLSearchParams();
      sp.set("size", "100");
      sp.set("include_inactive", "true");
      if (search.trim()) sp.set("search", search.trim());
      if (typeFilter) sp.set("product_type", typeFilter);
      return (await api.get(`/products?${sp.toString()}`)).data as PaginatedProducts;
    },
  });

  const openNew = () => {
    setEditId(null);
    setFormErr(null);
    setLangTab("ru");
    setCategoryId(flatCats[0]?.id || 1);
    setSlug("");
    setBrand("Apple");
    setProductType("tech");
    setNames({ ru: "", uz: "", en: "" });
    setDescs({ ru: "", uz: "", en: "" });
    setWarranty(12);
    setIsFeatured(false);
    setIsActive(true);
    setBadges(["original"]);
    setImages(["/images/tech/iphone-13-pro.webp"]);
    setVariants([{ sku: `SKU-${Math.floor(10000 + Math.random() * 90000)}`, label: "Standard", price: 1000000, old_price: "", stock: 10 }]);
    setEditing(true);
  };

  const openEdit = (p: Product) => {
    setEditId(p.id);
    setFormErr(null);
    setLangTab("ru");
    setCategoryId(p.category_id);
    setSlug(p.slug);
    setBrand(p.brand);
    setProductType(p.product_type);
    setNames({ ru: p.name.ru || "", uz: p.name.uz || "", en: p.name.en || "" });
    setDescs({ ru: p.description.ru || "", uz: p.description.uz || "", en: p.description.en || "" });
    setWarranty(p.warranty_months ?? 12);
    setIsFeatured(p.is_featured);
    setIsActive(p.is_active);
    setBadges(p.badges || []);
    setImages(p.images.length > 0 ? p.images.map((i) => i.url) : ["/images/tech-laptop-pro.jpg"]);
    setVariants(
      p.variants.map((v) => ({
        sku: v.sku,
        label: v.label,
        price: v.price,
        old_price: v.old_price ? String(v.old_price) : "",
        stock: v.stock,
      }))
    );
    setEditing(true);
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post("/admin/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setImages((prev) => [res.data.url, ...prev]);
      pushToast({ title: "Изображение загружено!", variant: "success" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    } finally {
      setUploading(false);
    }
  };

  const copyRuToOthers = () => {
    setNames((n) => ({ ru: n.ru, uz: n.uz || n.ru, en: n.en || n.ru }));
    setDescs((d) => ({ ru: d.ru, uz: d.uz || d.ru, en: d.en || d.ru }));
    if (!slug.trim() && names.ru.trim()) {
      setSlug(`${slugify(names.ru)}-${Math.floor(100 + Math.random() * 900)}`);
    }
    pushToast({ title: "RU текст скопирован в UZ и EN (можно доправить)", variant: "info" });
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);

    const finalRu = names.ru.trim();
    if (!finalRu) {
      setFormErr("Укажите название товара (RU)");
      return;
    }
    const finalNames = {
      ru: finalRu,
      uz: names.uz.trim() || finalRu,
      en: names.en.trim() || finalRu,
    };
    const finalDescRu = descs.ru.trim() || finalRu;
    const finalDescs = {
      ru: finalDescRu,
      uz: descs.uz.trim() || finalDescRu,
      en: descs.en.trim() || finalDescRu,
    };
    const finalSlug = (slug.trim() || `${slugify(finalRu)}-${Date.now().toString().slice(-4)}`).toLowerCase().replace(/[^a-z0-9-]/g, "-");
    if (variants.length === 0) {
      setFormErr("Добавьте хотя бы один вариант (цену/остаток)");
      return;
    }
    if (images.length === 0) {
      setFormErr("Добавьте хотя бы одно изображение");
      return;
    }

    const payload = {
      category_id: Number(categoryId),
      slug: finalSlug,
      brand: brand.trim() || "Brand",
      product_type: productType,
      name: finalNames,
      description: finalDescs,
      warranty_months: productType === "tech" ? Number(warranty) : null,
      is_featured: isFeatured,
      is_active: isActive,
      badges,
      variants: variants.map((v, i) => ({
        sku: v.sku.trim() || `SKU-${Date.now().toString().slice(-5)}-${i}`,
        label: v.label.trim() || "Standard",
        options: {},
        price: Math.max(1, Number(v.price)),
        old_price: v.old_price.trim() ? Number(v.old_price) : null,
        stock: Math.max(0, Number(v.stock)),
        is_active: true,
      })),
      images: images.map((url, idx) => ({ url, alt: finalNames.ru, position: idx })),
    };

    setSaving(true);
    try {
      if (editId) {
        await api.patch(`/products/${editId}`, payload);
        pushToast({ title: "Товар обновлён!", variant: "success" });
      } else {
        await api.post("/products", payload);
        pushToast({ title: "Новый товар добавлен в каталог!", variant: "success" });
      }
      setEditing(false);
      setEditId(null);
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["home-deals"] });
      qc.invalidateQueries({ queryKey: ["home-tech"] });
      qc.invalidateQueries({ queryKey: ["home-manga"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
    } catch (err) {
      const msg = extractErrorMessage(err).message;
      setFormErr(msg);
      pushToast({ title: msg, variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (id: number) => {
    if (!window.confirm("Скрыть (soft delete) этот товар?")) return;
    await api.delete(`/products/${id}`);
    qc.invalidateQueries({ queryKey: ["admin-products"] });
    qc.invalidateQueries({ queryKey: ["products"] });
    pushToast({ title: "Товар скрыт из каталога", variant: "info" });
  };

  const toggleBadge = (b: string) =>
    setBadges((prev) => (prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("admin.products_search")}
            className="ui-input flex-1 min-w-[200px]"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "" | "tech" | "manga")}
            className="ui-input w-36 font-bold"
          >
            <option value="">{t("admin.all_types")}</option>
            <option value="tech">{t("admin.type_tech")}</option>
            <option value="manga">{t("admin.type_manga")}</option>
          </select>
        </div>
        <button onClick={openNew} className="ui-btn-primary">
          <Plus className="w-4 h-4" /> {t("admin.add_product")}
        </button>
      </div>

      {/* Rich Product Editor */}
      {editing && (
        <form onSubmit={saveProduct} className="ui-card border-2 border-primary/40 p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <div>
              <h3 className="text-lg font-extrabold text-ink">
                {editId ? t("admin.edit_product") : t("admin.create_product")}
              </h3>
              <p className="text-xs text-ink-secondary">
                {t("admin.auto_fill_hint")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={copyRuToOthers} className="ui-btn-ghost py-1.5 px-3 text-xs">
                <Copy className="w-3.5 h-3.5" /> RU → UZ/EN + Slug
              </button>
              <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
                {(["ru", "uz", "en"] as Lang[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLangTab(l)}
                    className={`px-3 py-1 rounded-md text-xs font-bold uppercase ${
                      langTab === l ? "bg-primary text-white" : "text-ink-secondary"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setEditing(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">
                Название ({langTab.toUpperCase()}) {langTab === "ru" && "*"}
              </label>
              <input
                value={names[langTab]}
                onChange={(e) => {
                  const val = e.target.value;
                  setNames((prev) => ({ ...prev, [langTab]: val }));
                  if (langTab === "ru" && !editId && !slug) setSlug(slugify(val));
                }}
                placeholder="Например: iPhone 16 Pro Max 256 GB"
                className="ui-input"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">URL Slug (латиница)</label>
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="iphone-16-pro-max-256"
                className="ui-input font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-ink-secondary block mb-1">
              Описание ({langTab.toUpperCase()})
            </label>
            <textarea
              rows={2}
              value={descs[langTab]}
              onChange={(e) => setDescs((prev) => ({ ...prev, [langTab]: e.target.value }))}
              placeholder="Краткое описание, комплектация, особенности..."
              className="ui-input"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">Категория</label>
              <select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))} className="ui-input">
                {flatCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.group !== c.name.ru ? `${c.group} → ${c.name.ru}` : c.name.ru}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">Тип товара</label>
              <select value={productType} onChange={(e) => setProductType(e.target.value as "tech" | "manga")} className="ui-input">
                <option value="tech">Техника (tech)</option>
                <option value="manga">Манга (manga)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">Бренд</label>
              <input value={brand} onChange={(e) => setBrand(e.target.value)} className="ui-input" />
            </div>
            <div>
              <label className="text-xs font-bold text-ink-secondary block mb-1">Гарантия (мес.)</label>
              <input
                type="number"
                min={0}
                disabled={productType === "manga"}
                value={warranty}
                onChange={(e) => setWarranty(Number(e.target.value))}
                className="ui-input disabled:opacity-50"
              />
            </div>
          </div>

          {/* Toggles & Badges */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 accent-primary" />
              <span>Активен на сайте</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="w-4 h-4 accent-primary" />
              <span className="inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 text-gold" /> В хитах на главной</span>
            </label>
            <div className="flex flex-wrap gap-1.5 ml-auto">
              {[
                { id: "hit", label: "Хит" },
                { id: "original", label: "Оригинал" },
                { id: "new_year_sale", label: "Акция" },
                { id: "installment_0", label: "Рассрочка 0%" },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggleBadge(b.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                    badges.includes(b.id) ? "bg-primary text-white border-primary" : "bg-canvas border-line text-ink-secondary"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-variant Builder */}
          <div className="rounded-2xl bg-canvas border border-line p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-ink uppercase tracking-wider">
                Варианты / Цены / Остатки ({variants.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    { sku: `SKU-${Math.floor(10000 + Math.random() * 90000)}`, label: `Вариант ${prev.length + 1}`, price: 1000000, old_price: "", stock: 5 },
                  ])
                }
                className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Добавить вариант
              </button>
            </div>
            {variants.map((v, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-3">
                  <label className="text-[10px] font-bold text-ink-secondary">Название (напр. 256 GB)</label>
                  <input
                    value={v.label}
                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                    className="ui-input py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="text-[10px] font-bold text-ink-secondary">SKU</label>
                  <input
                    value={v.sku}
                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
                    className="ui-input py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold text-ink-secondary">Цена (UZS)</label>
                  <input
                    type="number"
                    min={1}
                    value={v.price}
                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) } : x)))}
                    className="ui-input py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold text-ink-secondary">Старая цена</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="опц."
                    value={v.old_price}
                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, old_price: e.target.value } : x)))}
                    className="ui-input py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] font-bold text-ink-secondary">Шт</label>
                  <input
                    type="number"
                    min={0}
                    value={v.stock}
                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, stock: Number(e.target.value) } : x)))}
                    className="ui-input py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  {variants.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 rounded-lg text-crimson hover:bg-crimson/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Image Upload + Gallery Picker */}
          <div className="rounded-2xl bg-canvas border border-line p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-ink uppercase tracking-wider">Фотографии ({images.length})</span>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUpload(f);
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold hover:opacity-90"
                >
                  <Upload className="w-3.5 h-3.5" /> {uploading ? "Загрузка..." : "Загрузить файл"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {images.map((url, idx) => (
                <div key={`${url}-${idx}`} className="relative group w-20 h-20 rounded-xl bg-white dark:bg-[#192438] border border-line p-1 flex items-center justify-center">
                  <img src={assetUrl(url)} alt="" className="w-full h-full object-contain rounded-lg" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-crimson text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={newImgUrl}
                onChange={(e) => setNewImgUrl(e.target.value)}
                placeholder="Или вставьте URL картинки..."
                className="ui-input py-2 text-xs font-mono-num flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  if (newImgUrl.trim()) {
                    setImages((prev) => [...prev, newImgUrl.trim()]);
                    setNewImgUrl("");
                  }
                }}
                className="ui-btn-ghost py-2 text-xs"
              >
                Добавить URL
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-[10.5px] font-bold text-ink-secondary">Или выберите из готовой галереи:</p>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {PRESET_IMAGES.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setImages([u, ...images.filter((x) => x !== u)])}
                    className="w-12 h-12 rounded-lg bg-white border border-line hover:border-primary p-0.5 shrink-0"
                  >
                    <img src={u} alt="" className="w-full h-full object-contain rounded" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {formErr && (
            <div className="rounded-xl bg-crimson/10 border border-crimson/25 p-3 text-xs font-bold text-crimson">
              {formErr}
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button type="submit" disabled={saving} className="ui-btn-primary px-6 py-3">
              {saving ? "Сохранение..." : editId ? "Сохранить изменения" : "Опубликовать товар"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="ui-btn-ghost px-5 py-3">
              Отмена
            </button>
          </div>
        </form>
      )}

      {/* Products Table */}
      <div className="ui-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-canvas text-[11px] font-extrabold uppercase tracking-wider text-ink-secondary">
              <tr>
                <th className="p-3.5 text-left">{t("admin.th_product")}</th>
                <th className="p-3.5 text-left">{t("admin.th_type_brand")}</th>
                <th className="p-3.5 text-left">{t("admin.th_price")}</th>
                <th className="p-3.5 text-left">{t("admin.th_stock")}</th>
                <th className="p-3.5 text-left">{t("admin.th_status")}</th>
                <th className="p-3.5 text-right">{t("admin.th_actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(productsQ.data?.items || []).map((p) => (
                <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                  <td className="p-3.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={assetUrl(p.images[0]?.url)}
                        alt=""
                        className="w-11 h-11 rounded-xl bg-white dark:bg-[#192438] border border-line/60 object-contain p-1 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-ink truncate max-w-[260px]">{pickText(p.name, lang)}</div>
                        <div className="text-[11px] font-mono-num text-ink-secondary truncate">{p.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5 text-xs">
                    <span className={`px-2 py-0.5 rounded-md font-extrabold uppercase ${p.product_type === "manga" ? "bg-crimson/15 text-crimson" : "bg-primary/15 text-primary"}`}>
                      {p.product_type}
                    </span>
                    <div className="font-semibold text-ink-secondary mt-1">{p.brand}</div>
                  </td>
                  <td className="p-3.5 font-extrabold tabular-nums text-ink">
                    {formatPrice(p.min_price, lang)}
                    {p.max_old_price && (
                      <div className="text-[11px] font-normal text-ink-secondary line-through">{formatPrice(p.max_old_price, lang)}</div>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold ${p.total_stock <= 5 ? "bg-crimson/15 text-crimson" : "bg-pine/15 text-pine"}`}>
                      {t("admin.pcs_short", { n: p.total_stock })}
                    </span>
                  </td>
                  <td className="p-3.5 text-xs font-bold">
                    {p.is_active ? <span className="text-pine">{t("admin.active")}</span> : <span className="text-ink-secondary">{t("admin.hidden")}</span>}
                    {p.is_featured && <span className="ml-2 text-gold">{t("admin.hit_badge")}</span>}
                  </td>
                  <td className="p-3.5 text-right space-x-1">
                    <button onClick={() => openEdit(p)} className="p-2 rounded-lg hover:bg-primary/10 text-primary" title={t("common.edit")}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => deleteProduct(p.id)} className="p-2 rounded-lg hover:bg-crimson/10 text-crimson" title={t("admin.hide_title")}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ================= SLIDES CRUD ================= */
function SlidesTab({ lang }: { lang: Lang }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);
  const [langTab, setLangTab] = useState<Lang>("ru");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: { ru: "Новогодний дроп", uz: "Yangi yil taklifi", en: "New Year Drop" },
    subtitle: { ru: "Йо, бро! Новая акция уже здесь!", uz: "Yo, bro! Yangi aksiya tayyor!", en: "Yo bro! Fresh deal is live!" },
    cta_label: { ru: "Смотреть", uz: "Ko‘rish", en: "Explore" },
    cta_link: "/catalog",
    image_url: "/images/rock/rock-01.jpg",
    sort_order: 13,
  });

  const slidesQ = useQuery({
    queryKey: ["admin-slides"],
    queryFn: async () => (await api.get("/admin/slides")).data as Slide[],
  });

  const createSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/admin/slides", { ...form, is_active: true, theme_tag: "promo" });
      qc.invalidateQueries({ queryKey: ["admin-slides"] });
      qc.invalidateQueries({ queryKey: ["slides"] });
      setShowForm(false);
      pushToast({ title: "Слайд добавлен!", variant: "success" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    }
  };

  const deleteSlide = async (id: number) => {
    await api.delete(`/admin/slides/${id}`);
    qc.invalidateQueries({ queryKey: ["admin-slides"] });
    qc.invalidateQueries({ queryKey: ["slides"] });
  };

  return (
    <div className="space-y-4">
      <button onClick={() => setShowForm((v) => !v)} className="ui-btn-primary">
        <Plus className="w-4 h-4" /> {t("admin.add_slide")}
      </button>

      {showForm && (
        <form onSubmit={createSlide} className="ui-card border-primary/40 p-5 space-y-3">
          <div className="flex gap-1.5">
            {(["ru", "uz", "en"] as Lang[]).map((l) => (
              <button key={l} type="button" onClick={() => setLangTab(l)} className={`px-3 py-1 rounded-lg text-xs font-bold uppercase ${langTab === l ? "bg-primary text-white" : "bg-canvas border border-line"}`}>{l}</button>
            ))}
          </div>
          <input required value={form.title[langTab]} onChange={(e) => setForm({ ...form, title: { ...form.title, [langTab]: e.target.value } })} placeholder={`Заголовок (${langTab})`} className="ui-input" />
          <textarea required value={form.subtitle[langTab]} onChange={(e) => setForm({ ...form, subtitle: { ...form.subtitle, [langTab]: e.target.value } })} placeholder={`Подзаголовок (${langTab})`} className="ui-input" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input required value={form.cta_label[langTab]} onChange={(e) => setForm({ ...form, cta_label: { ...form.cta_label, [langTab]: e.target.value } })} placeholder="Кнопка" className="ui-input" />
            <input required value={form.cta_link} onChange={(e) => setForm({ ...form, cta_link: e.target.value })} placeholder="/catalog" className="ui-input font-mono-num" />
            <select value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className="ui-input">
              {Array.from({ length: 12 }, (_, i) => {
                const n = String(i + 1).padStart(2, "0");
                return <option key={n} value={`/images/rock/rock-${n}.jpg`}>Фото #{n}</option>;
              })}
            </select>
          </div>
          <button type="submit" className="ui-btn-primary">{t("admin.create_slide")}</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(slidesQ.data || []).map((s) => (
          <div key={s.id} className="ui-card flex gap-3.5 p-3.5">
            <img src={s.image_url} alt="" className="w-28 h-20 object-cover rounded-xl shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-bold text-primary">#{s.sort_order} • {pickText(s.title, lang)}</div>
              <p className="text-xs font-bold text-ink line-clamp-2 mt-0.5">{pickText(s.subtitle, lang)}</p>
              <button onClick={() => deleteSlide(s.id)} className="mt-2 text-xs text-crimson font-bold hover:underline">{t("common.delete")}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= PROMOS CRUD ================= */
function PromosTab({ lang }: { lang: Lang }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);
  const promosQ = useQuery({
    queryKey: ["admin-promos"],
    queryFn: async () => (await api.get("/admin/promo-codes")).data as PromoCode[],
  });

  const [code, setCode] = useState("");
  const [dtype, setDtype] = useState<"percent" | "fixed">("percent");
  const [val, setVal] = useState(15);
  const [appliesTo, setAppliesTo] = useState<"all" | "tech" | "manga">("all");

  const createPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/admin/promo-codes", {
        code,
        discount_type: dtype,
        discount_value: val,
        applies_to: appliesTo,
        min_order_amount: 0,
        per_user_limit: 2,
        is_active: true,
        description: {
          ru: dtype === "percent" ? `−${val}% скидка` : `−${val} сум`,
          uz: dtype === "percent" ? `−${val}% chegirma` : `−${val} so‘m`,
          en: dtype === "percent" ? `−${val}% off` : `−${val} UZS`,
        },
      });
      setCode("");
      qc.invalidateQueries({ queryKey: ["admin-promos"] });
      pushToast({ title: "Промокод создан!", variant: "success" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    }
  };

  const deletePromo = async (id: number) => {
    await api.delete(`/admin/promo-codes/${id}`);
    qc.invalidateQueries({ queryKey: ["admin-promos"] });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={createPromo} className="ui-card p-4 flex flex-wrap gap-2.5 items-center">
        <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NEWCODE2027" className="ui-input w-44 font-mono-num uppercase font-bold" />
        <select value={dtype} onChange={(e) => setDtype(e.target.value as "percent" | "fixed")} className="ui-input w-32 font-bold">
          <option value="percent">{t("admin.promos_pct")}</option>
          <option value="fixed">{t("admin.promos_fixed")}</option>
        </select>
        <input type="number" min={1} value={val} onChange={(e) => setVal(Number(e.target.value))} className="ui-input w-28 font-mono-num" />
        <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as "all" | "tech" | "manga")} className="ui-input w-32 font-bold">
          <option value="all">{t("admin.promos_all")}</option>
          <option value="tech">{t("admin.type_tech")}</option>
          <option value="manga">{t("admin.type_manga")}</option>
        </select>
        <button type="submit" className="ui-btn-primary">{t("admin.promos_create")}</button>
      </form>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(promosQ.data || []).map((pr) => (
          <div key={pr.id} className="ui-card p-5 space-y-1.5 relative">
            <button onClick={() => deletePromo(pr.id)} className="absolute top-4 right-4 text-ink-secondary hover:text-crimson">
              <Trash2 className="w-4 h-4" />
            </button>
            <div className="font-mono-num font-extrabold text-primary text-lg">{pr.code}</div>
            <div className="text-sm font-bold text-ink">
              {pr.discount_type === "percent" ? `−${pr.discount_value}%` : `−${formatPrice(pr.discount_value, lang)}`} ({pr.applies_to})
            </div>
            <div className="text-xs text-ink-secondary">{t("admin.promos_used", { used: pr.used_count, limit: pr.usage_limit ?? "∞" })}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= USERS RBAC ================= */
function UsersTab({ currentUser }: { currentUser: User }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);
  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => (await api.get("/admin/users")).data as User[],
  });

  const changeRole = async (id: number, role: string) => {
    try {
      await api.patch(`/admin/users/${id}/role`, { role });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      pushToast({ title: "Роль обновлена", variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  const toggleActive = async (id: number) => {
    try {
      await api.patch(`/admin/users/${id}/toggle-active`);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      pushToast({ title: "Статус пользователя изменён", variant: "success" });
    } catch (e) {
      pushToast({ title: extractErrorMessage(e).message, variant: "error" });
    }
  };

  return (
    <div className="ui-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="bg-canvas text-[11px] font-extrabold uppercase text-ink-secondary">
            <tr>
              <th className="p-3.5 text-left">{t("admin.th_user")}</th>
              <th className="p-3.5 text-left">{t("admin.th_email_phone")}</th>
              <th className="p-3.5 text-left">{t("admin.th_verif")}</th>
              <th className="p-3.5 text-left">{t("admin.th_role")}</th>
              <th className="p-3.5 text-right">{t("admin.th_status")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(usersQ.data || []).map((u) => {
              const isSelf = u.id === currentUser.id;
              return (
                <tr key={u.id}>
                  <td className="p-3.5 font-bold text-ink">
                    {u.full_name} {isSelf && <span className="text-[10px] text-primary ml-1">{t("admin.you_inline")}</span>}
                    {u.city && <div className="text-[11px] font-normal text-ink-secondary">{t(`cities.${u.city}`, u.city)}</div>}
                  </td>
                  <td className="p-3.5 text-xs text-ink-secondary">{u.email}<br /><span className="font-mono-num">{u.phone}</span></td>
                  <td className="p-3.5 text-xs font-bold">
                    {u.is_verified ? <span className="text-pine">✓ {t("profile_page.verified")}</span> : <span className="text-amber-600 dark:text-amber-300">{t("admin.unverified")}</span>}
                  </td>
                  <td className="p-3.5">
                    <select
                      disabled={isSelf}
                      value={u.role}
                      onChange={(e) => changeRole(u.id, e.target.value)}
                      className="ui-input py-1.5 w-28 text-xs font-bold disabled:opacity-50"
                    >
                      <option value="user">user</option>
                      <option value="manager">manager</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      disabled={isSelf}
                      onClick={() => toggleActive(u.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold disabled:opacity-40 ${
                        u.is_active ? "bg-pine/15 text-pine" : "bg-crimson/15 text-crimson"
                      }`}
                    >
                      {u.is_active ? t("admin.active") : t("admin.blocked")}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ================= NEW YEAR SETTINGS ================= */
function SettingsTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pushToast = useShopStore((s) => s.pushToast);
  const cfgQ = useQuery({
    queryKey: ["public-settings"],
    queryFn: async () => (await api.get("/settings/public")).data as PublicSettings,
  });

  const [draft, setDraft] = useState<PublicSettings | null>(null);
  const cfg = draft || cfgQ.data;
  if (!cfg) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patch("/admin/settings/new-year", {
        seasonal_decor_enabled: cfg.seasonal_decor_enabled,
        snow_default_enabled: cfg.snow_default_enabled,
        garland_enabled: cfg.garland_enabled,
        season_start: cfg.season_start,
        target_new_year: cfg.target_new_year,
        season_end: cfg.season_end,
        gift_wrap_price: Number(cfg.gift_wrap_price),
        delivery_fee: Number(cfg.delivery_fee),
        free_delivery_threshold: Number(cfg.free_delivery_threshold),
      });
      qc.invalidateQueries({ queryKey: ["public-settings"] });
      setDraft(null);
      pushToast({ title: "Настройки сохранены!", variant: "success" });
    } catch (err) {
      pushToast({ title: extractErrorMessage(err).message, variant: "error" });
    }
  };

  return (
    <form onSubmit={save} className="max-w-2xl ui-card p-6 space-y-4">
      <h2 className="text-lg font-extrabold text-ink">{t("admin.settings_title")}</h2>
      {[
        { key: "seasonal_decor_enabled", label: t("admin.set_decor") },
        { key: "snow_default_enabled", label: t("admin.set_snow") },
        { key: "garland_enabled", label: t("admin.set_garland") },
      ].map(({ key, label }) => (
        <label key={key} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-canvas border border-line cursor-pointer text-sm font-bold">
          <span>{label}</span>
          <input
            type="checkbox"
            checked={Boolean(cfg[key as keyof PublicSettings])}
            onChange={(e) => setDraft({ ...cfg, [key]: e.target.checked })}
            className="w-4 h-4 accent-primary"
          />
        </label>
      ))}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
        <div>
          <label className="text-xs font-bold text-ink-secondary block mb-1">{t("admin.set_ny_date")}</label>
          <input value={cfg.target_new_year} onChange={(e) => setDraft({ ...cfg, target_new_year: e.target.value })} className="ui-input font-mono-num text-xs" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-secondary block mb-1">{t("admin.set_gift_fee")}</label>
          <input type="number" value={cfg.gift_wrap_price} onChange={(e) => setDraft({ ...cfg, gift_wrap_price: Number(e.target.value) })} className="ui-input font-mono-num" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-secondary block mb-1">{t("admin.set_delivery_fee")}</label>
          <input type="number" value={cfg.delivery_fee} onChange={(e) => setDraft({ ...cfg, delivery_fee: Number(e.target.value) })} className="ui-input font-mono-num" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-secondary block mb-1">{t("admin.set_free_from")}</label>
          <input type="number" value={cfg.free_delivery_threshold} onChange={(e) => setDraft({ ...cfg, free_delivery_threshold: Number(e.target.value) })} className="ui-input font-mono-num" />
        </div>
      </div>
      <button type="submit" className="ui-btn-primary px-6 py-3">{t("admin.save_settings")}</button>
    </form>
  );
}
