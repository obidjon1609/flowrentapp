import React, { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Gift } from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData, type SerializedOrder } from "../lib/api";

interface GiftsViewProps {
  bootstrap: BootstrapData;
  onOrderCreated: (order: SerializedOrder, payment: Record<string, any>) => void;
  onRefreshBootstrap: () => Promise<void>;
}

export function GiftsView({
  bootstrap,
  onOrderCreated,
  onRefreshBootstrap,
}: GiftsViewProps) {
  const catalogGifts = bootstrap.products.filter((p) => p.category === "gift");
  const [selectedId, setSelectedId] = useState<number | null>(
    catalogGifts[0]?.id ?? null
  );
  const [target, setTarget] = useState(
    bootstrap.user.username ? `@${bootstrap.user.username}` : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<"balance" | "p2p_card">("balance");
  const [v2Gifts, setV2Gifts] = useState<Array<Record<string, any>>>([]);
  const [v2Loading, setV2Loading] = useState(false);
  const [selectedV2Id, setSelectedV2Id] = useState<string>("");
  const [giftComment, setGiftComment] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (!bootstrap.integrations.apilarim_configured) return;
    setV2Loading(true);
    apiRequest<{ result?: { gifts?: any[]; items?: any[] } }>("/api/v2/gifts")
      .then((res) => {
        const items = res.result?.gifts || res.result?.items || [];
        if (Array.isArray(items)) setV2Gifts(items);
      })
      .catch(() => {})
      .finally(() => setV2Loading(false));
  }, [bootstrap.integrations.apilarim_configured]);

  const activeCatalog =
    catalogGifts.find((g) => g.id === selectedId) || catalogGifts[0] || null;

  const handleCatalogBuy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCatalog) return;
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
          order_type: "gift",
          product_id: activeCatalog.id,
          target: target.trim() || "self",
          payment_method: paymentMethod,
        }),
      });
      await onRefreshBootstrap();
      if (res.payment?.paid) {
        setSuccessMsg(`Gift buyurtmasi ${res.order.order_uid} yaratildi (${res.order.status_label}).`);
      } else {
        onOrderCreated(res.order, res.payment);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleV2GiftBuy = async () => {
    if (!selectedV2Id) return;
    setBusy(true);
    setError("");
    setSuccessMsg("");
    try {
      await apiRequest("/api/v2/gift/buy", {
        method: "POST",
        body: JSON.stringify({
          username: target.trim(),
          gift_id: selectedV2Id,
          comment: giftComment.trim(),
          anonymous,
        }),
      });
      setSuccessMsg("Telegram Gift Apilarim v2 orqali muvaffaqiyatli yuborildi!");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Telegram Giftlar Katalogi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Do‘stlaringizga yoki o‘z profilingizga bayramona va kolleksion sovg‘alar yuboring.
        </p>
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
          {catalogGifts.map((gift) => {
            const active = activeCatalog?.id === gift.id;
            return (
              <button
                key={gift.id}
                type="button"
                onClick={() => setSelectedId(gift.id)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40"
                    : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/80"
                }`}
              >
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {gift.title}
                </div>
                <div className="mt-3 font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {fmtUzs(gift.price_uzs)}
                </div>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleCatalogBuy}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Gift className="h-4 w-4 text-blue-600" />
            <span>Sovg‘a yuborish</span>
          </div>

          {activeCatalog && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/50">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {activeCatalog.title}
              </div>
              <div className="mt-1 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                {fmtUzs(activeCatalog.price_uzs)}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="gift-target-input"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Qabul qiluvchi @username
            </label>
            <input
              id="gift-target-input"
              type="text"
              required
              placeholder="@username"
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
            disabled={busy || !activeCatalog}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <span>Sovg‘ani rasmiylashtirish</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>

      {bootstrap.integrations.apilarim_configured && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Apilarim v2 Jonli Giftlar
            </h2>
            {v2Loading && <span className="text-xs text-slate-500">Yuklanmoqda...</span>}
          </div>
          {v2Gifts.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {v2Gifts.map((g: any) => {
                  const gid = String(g.id || g.gift_id);
                  return (
                    <button
                      key={gid}
                      type="button"
                      onClick={() => setSelectedV2Id(gid)}
                      className={`rounded-lg border p-3 text-left text-xs ${
                        selectedV2Id === gid
                          ? "border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/40"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {g.emoji || "🎁"} {g.title || gid}
                      </div>
                      <div className="mt-1 font-mono text-slate-500 dark:text-slate-400">
                        {g.stars ? `${g.stars} ⭐` : fmtUzs(g.price_uzs || 0)}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Tabrik matni (ixtiyoriy)"
                  value={giftComment}
                  onChange={(e) => setGiftComment(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Anonim yuborish</span>
                </label>
                <button
                  type="button"
                  disabled={busy || !selectedV2Id}
                  onClick={handleV2GiftBuy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
                >
                  API v2 orqali yuborish
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Jonli giftlar ro‘yxati hozir bo‘sh.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
