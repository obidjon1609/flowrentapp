import React, { useCallback, useEffect, useState } from "react";
import {
  Crown,
  Gift,
  KeyRound,
  Moon,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  User,
} from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData, type SerializedOrder } from "./lib/api";
import { StarsView } from "./components/StarsView";
import { PremiumSmmView } from "./components/PremiumSmmView";
import { GiftsView } from "./components/GiftsView";
import { NftRentView } from "./components/NftRentView";
import { NftMarketView } from "./components/NftMarketView";
import { CabinetView } from "./components/CabinetView";
import { AdminView } from "./components/AdminView";
import { CheckoutModal } from "./components/CheckoutModal";

type ActiveTab = "stars" | "premium" | "gifts" | "rent" | "nft" | "orders" | "admin";

const VALID_TABS = new Set<ActiveTab>([
  "stars",
  "premium",
  "gifts",
  "rent",
  "nft",
  "orders",
  "admin",
]);

function getInitialTab(): ActiveTab {
  if (typeof window === "undefined") return "stars";
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get("view") as ActiveTab | null;
  if (viewParam && VALID_TABS.has(viewParam)) return viewParam;
  const hashParam = window.location.hash.replace(/^#/, "") as ActiveTab;
  if (hashParam && VALID_TABS.has(hashParam)) return hashParam;
  return "stars";
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    const saved = window.localStorage.getItem("fstars_theme");
    if (saved === "dark" || saved === "light") return saved;
    return "light";
  });

  const [checkoutOrder, setCheckoutOrder] = useState<SerializedOrder | null>(null);
  const [checkoutPayment, setCheckoutPayment] = useState<Record<string, any> | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const applyThemeClass = useCallback((next: "light" | "dark") => {
    const root = document.documentElement;
    if (next === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, []);

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme, applyThemeClass]);

  const loadBootstrap = useCallback(async () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tashkent";
      const data = await apiRequest<BootstrapData>(
        `/api/bootstrap?tz=${encodeURIComponent(tz)}`
      );
      setBootstrap(data);
      const savedTheme = window.localStorage.getItem("fstars_theme");
      if (!savedTheme && data.theme?.suggested_scheme) {
        setTheme(data.theme.suggested_scheme);
      }
      setError("");
    } catch (err) {
      setError((err as Error).message || "Ilova ma’lumotlarini yuklab bo‘lmadi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch {
        // ignore outside Telegram
      }
    }
    loadBootstrap();
  }, [loadBootstrap]);

  const navigateTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", tab);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem("fstars_theme", next);
  };

  const handleOpenCheckout = (
    order: SerializedOrder,
    payment: Record<string, any> | null = null
  ) => {
    setCheckoutOrder(order);
    setCheckoutPayment(payment);
    setCheckoutOpen(true);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="text-sm font-medium text-slate-500">FStars yuklanmoqda...</div>
      </div>
    );
  }

  if (error || !bootstrap) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900">
          <h1 className="text-lg font-semibold text-red-700 dark:text-red-300">
            Ulanishda xatolik
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {error || "Server bilan aloqa o‘rnatilmadi."}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadBootstrap();
            }}
            className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Qayta urinish
          </button>
        </div>
      </div>
    );
  }

  const navLinks: Array<{ id: ActiveTab; label: string }> = [
    { id: "stars", label: "Stars" },
    { id: "premium", label: "Premium & SMM" },
    { id: "gifts", label: "Giftlar" },
    { id: "rent", label: "NFT Ijara" },
    { id: "nft", label: "NFT Bozor" },
    { id: "orders", label: "Kabinet" },
  ];

  const effectiveTab: ActiveTab =
    activeTab === "admin" && !bootstrap.user.is_admin ? "stars" : activeTab;

  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 md:pb-10 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTab("stars")}
            className="flex shrink-0 items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              FStars
            </span>
          </button>

          {/* Zone 2: Primary Desktop Nav */}
          <nav
            aria-label="Asosiy menyu"
            className="hidden items-center gap-1 md:flex"
          >
            {navLinks.map((item) => {
              const active = effectiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Right Utility & Primary CTA */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTab("orders")}
              className="hidden whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-slate-700 hover:text-blue-600 sm:inline-block dark:text-slate-300 dark:hover:text-blue-400"
            >
              {fmtUzs(bootstrap.user.balance)}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Mavzuni almashtirish"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {bootstrap.user.is_admin ? (
              <button
                type="button"
                onClick={() =>
                  navigateTab(effectiveTab === "admin" ? "stars" : "admin")
                }
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  effectiveTab === "admin"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "bg-blue-600 text-white hover:bg-blue-700"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTab("orders")}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <User className="h-3.5 w-3.5" />
                <span>Kabinet</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {effectiveTab === "stars" && (
          <StarsView
            bootstrap={bootstrap}
            onOrderCreated={handleOpenCheckout}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
        {effectiveTab === "premium" && (
          <PremiumSmmView
            bootstrap={bootstrap}
            onOrderCreated={handleOpenCheckout}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
        {effectiveTab === "gifts" && (
          <GiftsView
            bootstrap={bootstrap}
            onOrderCreated={handleOpenCheckout}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
        {effectiveTab === "rent" && (
          <NftRentView
            bootstrap={bootstrap}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
        {effectiveTab === "nft" && <NftMarketView bootstrap={bootstrap} />}
        {effectiveTab === "orders" && (
          <CabinetView
            bootstrap={bootstrap}
            onOpenCheckout={handleOpenCheckout}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
        {effectiveTab === "admin" && bootstrap.user.is_admin && (
          <AdminView
            bootstrap={bootstrap}
            onRefreshBootstrap={loadBootstrap}
          />
        )}
      </main>

      {/* Mobile Bottom Nav (< md) */}
      <nav
        aria-label="Mobil menyu"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white md:hidden dark:border-slate-800 dark:bg-slate-900"
      >
        {(
          [
            ["stars", "Stars", Star],
            ["premium", "Premium", Crown],
            ["gifts", "Gift", Gift],
            ["rent", "Ijara", KeyRound],
            ["nft", "Bozor", ShoppingBag],
            ["orders", "Kabinet", User],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = effectiveTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                active
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Unified Checkout Modal */}
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        bootstrap={bootstrap}
        order={checkoutOrder}
        paymentPayload={checkoutPayment}
        onOrderUpdated={async () => {
          await loadBootstrap();
          if (checkoutOrder) {
            try {
              const ordRes = await apiRequest<{ orders: SerializedOrder[] }>("/api/orders");
              const updated = ordRes.orders?.find(
                (o) => o.order_uid === checkoutOrder.order_uid
              );
              if (updated) setCheckoutOrder(updated);
            } catch {
              // ignore
            }
          }
        }}
      />
    </div>
  );
}
