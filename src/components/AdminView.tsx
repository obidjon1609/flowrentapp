import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  DatabaseBackup,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
} from "lucide-react";
import { apiRequest, fmtNum, fmtUzs, getTelegramInitData, type BootstrapData } from "../lib/api";

interface AdminViewProps {
  bootstrap: BootstrapData;
  onRefreshBootstrap: () => Promise<void>;
}

type AdminSection = "overview" | "orders" | "products" | "rentals" | "cms" | "settings";

export function AdminView({ bootstrap, onRefreshBootstrap }: AdminViewProps) {
  const [section, setSection] = useState<AdminSection>("overview");
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [orders, setOrders] = useState<Array<Record<string, any>>>([]);
  const [orderFilter, setOrderFilter] = useState<string>("");
  const [products, setProducts] = useState<Array<Record<string, any>>>([]);
  const [productCatFilter, setProductCatFilter] = useState<string>("all");
  const [rentals, setRentals] = useState<Array<Record<string, any>>>([]);
  const [nfts, setNfts] = useState<Array<Record<string, any>>>([]);
  const [texts, setTexts] = useState<Array<Record<string, any>>>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, any>>>([]);

  const [newProd, setNewProd] = useState({
    category: "smm",
    title: "",
    price_uzs: "15000",
    api_code: "",
  });
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const [newNft, setNewNft] = useState({
    title: "",
    nft_address: "",
    daily_price_ton: "0.5",
  });
  const [nftPriceDrafts, setNftPriceDrafts] = useState<Record<number, string>>({});

  const [cmsDrafts, setCmsDrafts] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const loadSectionData = async (targetSection: AdminSection, statusFilter = orderFilter) => {
    setError("");
    try {
      if (targetSection === "overview") {
        const res = await apiRequest<{ overview: Record<string, any> }>("/api/admin/overview");
        setOverview(res.overview);
      } else if (targetSection === "orders") {
        const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
        const res = await apiRequest<{ orders: any[] }>(`/api/admin/orders${qs}`);
        setOrders(res.orders || []);
      } else if (targetSection === "products") {
        const res = await apiRequest<{ products: any[] }>("/api/admin/products");
        const list = res.products || [];
        setProducts(list);
        const drafts: Record<number, string> = {};
        for (const p of list) drafts[p.id] = String(p.price_uzs);
        setPriceDrafts(drafts);
      } else if (targetSection === "rentals") {
        const [rRes, nRes] = await Promise.all([
          apiRequest<{ rentals: any[] }>("/api/admin/rentals"),
          apiRequest<{ nfts: any[] }>("/api/admin/nfts"),
        ]);
        setRentals(rRes.rentals || []);
        const nftList = nRes.nfts || [];
        setNfts(nftList);
        const drafts: Record<number, string> = {};
        for (const n of nftList) drafts[n.id] = String(n.daily_price_ton);
        setNftPriceDrafts(drafts);
      } else if (targetSection === "cms") {
        const res = await apiRequest<{ texts: any[] }>("/api/admin/texts");
        const list = res.texts || [];
        setTexts(list);
        const drafts: Record<string, string> = {};
        for (const t of list) drafts[t.key] = String(t.value || "");
        setCmsDrafts(drafts);
      } else if (targetSection === "settings") {
        const [sRes, aRes] = await Promise.all([
          apiRequest<{ settings: Record<string, string> }>("/api/admin/settings"),
          apiRequest<{ logs: any[] }>("/api/admin/audit?limit=30"),
        ]);
        setSettings(sRes.settings || {});
        setAuditLogs(aRes.logs || []);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    loadSectionData(section);
  }, [section]);

  const handleSyncBot = async () => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/v2/bot/sync", { method: "POST" });
      await onRefreshBootstrap();
      setMsg("Telegram bot buyruqlari va menyu tugmasi sinxronlandi.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    setError("");
    try {
      const initData = getTelegramInitData();
      const resp = await fetch("/api/admin/backup", {
        headers: initData ? { "X-Telegram-Init-Data": initData } : {},
      });
      if (!resp.ok) throw new Error("Zaxira faylini yuklab bo‘lmadi.");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fstars_backup_${new Date().toISOString().slice(0, 10)}.db`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg("SQLite zaxira nusxasi yuklab olindi.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleOrderAction = async (uid: string, action: "approve" | "reject" | "complete") => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/admin/orders/${uid}/${action}`, { method: "POST" });
      setMsg(`Buyurtma ${uid} yangilandi.`);
      await loadSectionData("orders");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/admin/products", {
        method: "POST",
        body: JSON.stringify({
          category: newProd.category,
          title: newProd.title.trim(),
          price_uzs: Number(newProd.price_uzs),
          api_code: newProd.api_code.trim() || null,
        }),
      });
      setNewProd({ ...newProd, title: "", api_code: "" });
      setMsg("Yangi mahsulot qo‘shildi.");
      await loadSectionData("products");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProduct = async (id: number) => {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/admin/products/${id}/toggle`, { method: "POST" });
      await loadSectionData("products");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProductPrice = async (id: number) => {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/admin/products/${id}/price`, {
        method: "POST",
        body: JSON.stringify({ price_uzs: Number(priceDrafts[id]) }),
      });
      setMsg("Mahsulot narxi yangilandi.");
      await loadSectionData("products");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddNft = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/admin/nfts", {
        method: "POST",
        body: JSON.stringify(newNft),
      });
      setNewNft({ title: "", nft_address: "", daily_price_ton: "0.5" });
      setMsg("NFT inventarga qo‘shildi.");
      await loadSectionData("rentals");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRentalAction = async (id: number, action: "approve" | "activate" | "remove_done") => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/admin/rentals/${id}/${action}`, { method: "POST" });
      setMsg("Ijara holati yangilandi.");
      await loadSectionData("rentals");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCms = async (key: string) => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/admin/texts/${encodeURIComponent(key)}`, {
        method: "POST",
        body: JSON.stringify({ value: cmsDrafts[key] }),
      });
      setMsg(`CMS matni (${key}) saqlandi.`);
      await loadSectionData("cms");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetCms = async (key: string) => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/admin/texts/${encodeURIComponent(key)}/reset`, {
        method: "POST",
      });
      setMsg(`CMS matni (${key}) asl holatiga qaytarildi.`);
      await loadSectionData("cms");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/admin/settings", {
        method: "POST",
        body: JSON.stringify({ values: settings }),
      });
      setMsg("Barcha tizim sozlamalari saqlandi.");
      await onRefreshBootstrap();
      await loadSectionData("settings");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const filteredProducts =
    productCatFilter === "all"
      ? products
      : products.filter((p) => p.category === productCatFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Shield className="h-3.5 w-3.5" />
            <span>Administrator Boshqaruv Paneli</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Yagona Bot va Market Konsoli
          </h1>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ["overview", "Umumiy"],
              ["orders", "Buyurtmalar"],
              ["products", "Mahsulotlar"],
              ["rentals", "NFT Ijara"],
              ["cms", "Bot Matnlari"],
              ["settings", "Sozlamalar"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                section === id
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {section === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">Jami tushum</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtUzs(overview?.total_revenue || 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Bugun: {fmtUzs(overview?.today_revenue || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">Jami buyurtmalar</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtNum(overview?.total_orders || 0)} ta
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Bugun: {fmtNum(overview?.today_orders || 0)} ta
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">Foydalanuvchilar</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtNum(overview?.users_count || 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Faol mahsulot: {overview?.products_active || 0} / {overview?.products_total || 0}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">NFT Ijara navbati</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtNum(overview?.pending_rentals || 0)} ta
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Inventar: {overview?.nfts_total || 0} ta NFT
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Telegram Bot va Sinxronizatsiya
              </h2>
              <div className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-500">Bot holati</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {bootstrap.bot.connected
                      ? `Ulangan (@${bootstrap.bot.bot_username})`
                      : bootstrap.bot.configured
                        ? `Xato (${bootstrap.bot.last_error || bootstrap.bot.mode})`
                        : "BOT_TOKEN kiritilmagan"}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-500">Rejim</span>
                  <span className="font-mono text-xs">{bootstrap.bot.mode}</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-500">Gifter API (Post Stars)</span>
                  <span className="font-medium">
                    {bootstrap.integrations.gifter_configured ? "Sozlangan" : "Sozlanmagan"}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-500">Apilarim API v2</span>
                  <span className="font-medium">
                    {bootstrap.integrations.apilarim_configured ? "Sozlangan" : "Sozlanmagan"}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncBot}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Telegram Botni Sinxronlash</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <DatabaseBackup className="h-3.5 w-3.5" />
                  <span>SQLite Zaxira (.db)</span>
                </button>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Buyurtmalar Holati Bo‘yicha
              </h2>
              <div className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
                {Object.entries(overview?.status_counts || {}).map(([st, cnt]) => (
                  <div key={st} className="flex justify-between py-2">
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      {st}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {String(cnt)}
                    </span>
                  </div>
                ))}
                {Object.keys(overview?.status_counts || {}).length === 0 && (
                  <p className="py-4 text-sm text-slate-500">Hozircha buyurtmalar yo‘q.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === "orders" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Buyurtmalar Boshqaruvi ({orders.length})
            </h2>
            <div className="flex items-center gap-2">
              <select
                aria-label="Buyurtma holati filtri"
                value={orderFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setOrderFilter(val);
                  loadSectionData("orders", val);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Barcha holatlar</option>
                <option value="pending">Kutilmoqda (pending)</option>
                <option value="processing">Jarayonda (processing)</option>
                <option value="completed">Bajarildi (completed)</option>
                <option value="rejected">Rad etildi (rejected)</option>
                <option value="api_failed">API xatolik (api_failed)</option>
              </select>
              <button
                type="button"
                onClick={() => loadSectionData("orders")}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                Yangilash
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <th className="pb-2 font-medium">Buyurtma / Mijoz</th>
                  <th className="pb-2 font-medium">Xizmat / Manzil</th>
                  <th className="pb-2 text-right font-medium">Summa</th>
                  <th className="pb-2 text-right font-medium">Holat / Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {orders.map((o) => (
                  <tr key={o.order_uid}>
                    <td className="py-3 pr-3">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {o.order_uid}
                      </div>
                      <div className="text-xs text-slate-500">
                        {o.full_name || o.user_id} {o.username ? `(@${o.username})` : ""}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {o.item_title}
                      </div>
                      <div className="font-mono text-xs text-slate-500">{o.target}</div>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-xs font-semibold tabular-nums">
                      {fmtUzs(o.amount_uzs)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {o.status_label}
                      </div>
                      <div className="mt-1.5 flex justify-end gap-2">
                        {o.status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleOrderAction(o.order_uid, "approve")}
                              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Tasdiqlash
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleOrderAction(o.order_uid, "reject")}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                            >
                              Rad etish
                            </button>
                          </>
                        )}
                        {o.status === "processing" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleOrderAction(o.order_uid, "complete")}
                            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                          >
                            Yakunlash
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-sm text-slate-500">
                      Tanlangan filtr bo‘yicha buyurtmalar topilmadi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === "products" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Katalog Mahsulotlari ({filteredProducts.length})
              </h2>
              <select
                aria-label="Kategoriya filtri"
                value={productCatFilter}
                onChange={(e) => setProductCatFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">Barcha kategoriyalar</option>
                <option value="gift">Giftlar</option>
                <option value="premium">Telegram Premium</option>
                <option value="stars">Stars Paketlar</option>
                <option value="smm">SMM va Kanal</option>
              </select>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {p.title}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {p.category} · ID #{p.id}
                      {p.api_code ? ` · ${p.api_code}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      aria-label={`${p.title} narxi`}
                      value={priceDrafts[p.id] ?? String(p.price_uzs)}
                      onChange={(e) =>
                        setPriceDrafts({ ...priceDrafts, [p.id]: e.target.value })
                      }
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveProductPrice(p.id)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Saqlash
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleProduct(p.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        p.is_active
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {p.is_active ? "Faol" : "O‘chiq"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleAddProduct}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Plus className="h-4 w-4 text-blue-600" />
              <span>Yangi mahsulot qo‘shish</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Kategoriya
              </label>
              <select
                value={newProd.category}
                onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="smm">SMM va Kanal</option>
                <option value="gift">Gift</option>
                <option value="premium">Telegram Premium</option>
                <option value="stars">Stars Paketi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nomi
              </label>
              <input
                type="text"
                required
                placeholder="Masalan: 1 000 ta Jonli Obunachi"
                value={newProd.title}
                onChange={(e) => setNewProd({ ...newProd, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Narxi (so‘m)
              </label>
              <input
                type="number"
                required
                min={100}
                value={newProd.price_uzs}
                onChange={(e) => setNewProd({ ...newProd, price_uzs: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                API Kodi (ixtiyoriy, masalan: stars:500)
              </label>
              <input
                type="text"
                placeholder="smm:views_1k"
                value={newProd.api_code}
                onChange={(e) => setNewProd({ ...newProd, api_code: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Katalogga qo‘shish
            </button>
          </form>
        </div>
      )}

      {section === "rentals" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Jarayondagi NFT Ijaralari ({rentals.length})
            </h2>
            {rentals.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Hozircha moderatsiya kutayotgan ijaralar yo‘q.</p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {rentals.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="text-sm font-semibold">
                        {r.nft_title} ({r.duration_days} kun · {r.amount_ton} TON)
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {r.rental_uid} · {r.status_label}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {r.status === "awaiting_review" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRentalAction(r.id, "approve")}
                          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          TX Tasdiqlash
                        </button>
                      )}
                      {r.status === "install_pending" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRentalAction(r.id, "activate")}
                          className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          Faollashtirish
                        </button>
                      )}
                      {r.status === "removal_pending" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRentalAction(r.id, "remove_done")}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
                        >
                          Yakunlash
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                NFT Inventar ({nfts.length})
              </h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {nfts.map((n) => (
                  <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <div className="text-sm font-medium">{n.title}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {n.nft_address.slice(0, 12)}...{n.nft_address.slice(-6)} · {n.busy ? "Band" : "Bo‘sh"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={nftPriceDrafts[n.id] ?? n.daily_price_ton}
                        onChange={(e) =>
                          setNftPriceDrafts({ ...nftPriceDrafts, [n.id]: e.target.value })
                        }
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/nfts/${n.id}/price`, {
                            method: "POST",
                            body: JSON.stringify({ daily_price_ton: nftPriceDrafts[n.id] }),
                          });
                          setMsg("NFT narxi saqlandi.");
                          await loadSectionData("rentals");
                        }}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
                      >
                        Saqlash
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/nfts/${n.id}/toggle`, { method: "POST" });
                          await loadSectionData("rentals");
                        }}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                          n.is_active
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800"
                        }`}
                      >
                        {n.is_active ? "Faol" : "O‘chiq"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAddNft}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Yangi NFT qo‘shish
              </h2>
              <input
                type="text"
                required
                placeholder="NFT nomi (masalan: Plush Pepe #104)"
                value={newNft.title}
                onChange={(e) => setNewNft({ ...newNft, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                placeholder="TON NFT manzili (EQ... yoki UQ...)"
                value={newNft.nft_address}
                onChange={(e) => setNewNft({ ...newNft, nft_address: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                placeholder="Kunlik narxi TON’da (0.5)"
                value={newNft.daily_price_ton}
                onChange={(e) => setNewNft({ ...newNft, daily_price_ton: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                Inventarga qo‘shish
              </button>
            </form>
          </div>
        </div>
      )}

      {section === "cms" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bot Matnlari va Tugmalari (CMS)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Telegram bot xabarlari va menyu tugmalarini kodga tegmasdan shu yerdan tahrirlashingiz mumkin.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {texts.map((t) => (
              <div
                key={t.key}
                className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t.label}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {t.category} · {t.key}
                  </span>
                </div>
                {t.category === "message" ? (
                  <textarea
                    rows={4}
                    value={cmsDrafts[t.key] ?? ""}
                    onChange={(e) =>
                      setCmsDrafts({ ...cmsDrafts, [t.key]: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                ) : (
                  <input
                    type="text"
                    value={cmsDrafts[t.key] ?? ""}
                    onChange={(e) =>
                      setCmsDrafts({ ...cmsDrafts, [t.key]: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResetCms(t.key)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Asliga qaytarish</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveCms(t.key)}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white"
                  >
                    <Save className="h-3 w-3" />
                    <span>Saqlash</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "settings" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tizim, Tarif va Integratsiya Sozlamalari
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                ["card_number", "P2P Karta raqami"],
                ["card_holder", "Karta egasi"],
                ["ton_wallet", "Asosiy TON hamyon"],
                ["rent_ton_wallet", "NFT Ijara TON hamyon"],
                ["support_username", "Qo‘llab-quvvatlash (@username)"],
                ["post_star_price_uzs", "1 Post Star narxi (so‘m)"],
                ["min_post_stars", "Minimal Post Stars"],
                ["stars_uzs_rate", "1 XTR Star kursi (so‘m)"],
                ["ton_uzs_rate", "1 TON kursi (so‘m)"],
                ["price_markup_percent", "Avto ustama (%)"],
                ["ref_bonus_amount", "Referal bonusi (% yoki so‘m)"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={settings[key] ?? ""}
                    onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ))}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Referal bonus turi
                </label>
                <select
                  value={settings.ref_bonus_type || "purchase"}
                  onChange={(e) => setSettings({ ...settings, ref_bonus_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="purchase">Xariddan foiz (%)</option>
                  <option value="register">Ro‘yxatdan o‘tish bonusi (so‘m)</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
              {[
                ["ref_enabled", "Referal tizimi faol"],
                ["auto_price_enabled", "Gifter 5 daqiqalik narx sinxroni"],
                ["ton_auto_verify", "TON avtomatik tekshirish"],
                ["apilarim_auto_fulfill", "Stars/Premium’ni Apilarim v2 orqali avto yuborish"],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings[key] === "1"}
                    onChange={(e) =>
                      setSettings({ ...settings, [key]: e.target.checked ? "1" : "0" })
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>Sozlamalarni saqlash</span>
            </button>
          </form>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Admin Audit Jurnali
            </h2>
            <div className="max-h-[480px] divide-y divide-slate-200 overflow-y-auto text-xs dark:divide-slate-800">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5">
                  <div className="flex justify-between font-mono text-slate-900 dark:text-slate-100">
                    <span>{log.action}</span>
                    <span className="text-slate-500">{log.created_at}</span>
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                    Admin #{log.admin_id} · {log.details}
                  </div>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="py-4 text-slate-500">Hozircha audit yozuvlari yo‘q.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
