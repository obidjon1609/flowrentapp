import React, { useState } from "react";
import { ArrowRight, CheckCircle2, Crown, TrendingUp } from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData, type SerializedOrder } from "../lib/api";

interface PremiumSmmViewProps {
  bootstrap: BootstrapData;
  onOrderCreated: (order: SerializedOrder, payment: Record<string, any>) => void;
  onRefreshBootstrap: () => Promise<void>;
}

export function PremiumSmmView({
  bootstrap,
  onOrderCreated,
  onRefreshBootstrap,
}: PremiumSmmViewProps) {
  const [section, setSection] = useState<"premium" | "smm">("premium");
  const premiumProducts = bootstrap.products.filter((p) => p.category === "premium");
  const smmProducts = bootstrap.products.filter((p) => p.category === "smm");

  const [selectedId, setSelectedId] = useState<number | null>(
    premiumProducts[0]?.id ?? null
  );
  const [target, setTarget] = useState(
    bootstrap.user.username ? `@${bootstrap.user.username}` : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<"balance" | "p2p_card">("balance");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const activeList = section === "premium" ? premiumProducts : smmProducts;
  const activeProduct =
    activeList.find((p) => p.id === selectedId) || activeList[0] || null;

  const switchSection = (next: "premium" | "smm") => {
    setSection(next);
    setError("");
    setSuccessMsg("");
    const list = next === "premium" ? premiumProducts : smmProducts;
    setSelectedId(list[0]?.id ?? null);
    if (next === "smm" && target.startsWith("@") && target === `@${bootstrap.user.username}`) {
      setTarget("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    setBusy(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await apiRequest<{
        order: SerializedOrder;
        payment: Record<string, any>;
      }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          order_type: section,
          product_id: activeProduct.id,
          target: target.trim(),
          payment_method: paymentMethod,
        }),
      });
      await onRefreshBootstrap();
      if (res.payment?.paid) {
        setSuccessMsg(
          `Buyurtma ${res.order.order_uid} yaratildi (${res.order.status_label}).`
        );
      } else {
        onOrderCreated(res.order, res.payment);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Telegram Premium va SMM Xizmatlar
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Premium obunalari (avtomatik yoki tezkor bajarish) hamda kanal/postlar uchun SMM paketlari.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => switchSection("premium")}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              section === "premium"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            Telegram Premium
          </button>
          <button
            type="button"
            onClick={() => switchSection("smm")}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              section === "smm"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            SMM va Kanal
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
          {activeList.map((item) => {
            const active = activeProduct?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40"
                    : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </span>
                  {section === "premium" ? (
                    <Crown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                </div>
                <div className="mt-4 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {fmtUzs(item.price_uzs)}
                </div>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Buyurtmani rasmiylashtirish
          </h2>
          {activeProduct && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/50">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {activeProduct.title}
              </div>
              <div className="mt-1 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                {fmtUzs(activeProduct.price_uzs)}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="prem-smm-target"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {section === "premium"
                ? "Telegram @username"
                : "Kanal @username yoki post havolasi"}
            </label>
            <input
              id="prem-smm-target"
              type="text"
              required
              placeholder={
                section === "premium"
                  ? "@username"
                  : "@kanal_nomi yoki https://t.me/kanal/12"
              }
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPaymentMethod("balance")}
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                paymentMethod === "balance"
                  ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                  : "border-slate-200 text-slate-700 dark:border-slate-800 dark:text-slate-300"
              }`}
            >
              Balans ({fmtUzs(bootstrap.user.balance)})
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod("p2p_card")}
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                paymentMethod === "p2p_card"
                  ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                  : "border-slate-200 text-slate-700 dark:border-slate-800 dark:text-slate-300"
              }`}
            >
              Karta / TON / XTR
            </button>
          </div>

          <button
            type="submit"
            disabled={busy || !activeProduct}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <span>Xarid qilish</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
