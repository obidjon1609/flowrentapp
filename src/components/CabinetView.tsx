import React, { useEffect, useState } from "react";
import { Copy, PlusCircle, Trophy, Users } from "lucide-react";
import {
  apiRequest,
  fmtNum,
  fmtUzs,
  type BootstrapData,
  type SerializedOrder,
  type SerializedRental,
} from "../lib/api";

interface CabinetViewProps {
  bootstrap: BootstrapData;
  onOpenCheckout: (order: SerializedOrder, payment?: Record<string, any> | null) => void;
  onRefreshBootstrap: () => Promise<void>;
}

export function CabinetView({
  bootstrap,
  onOpenCheckout,
  onRefreshBootstrap,
}: CabinetViewProps) {
  const [orders, setOrders] = useState<SerializedOrder[]>([]);
  const [rentals, setRentals] = useState<SerializedRental[]>([]);
  const [leaderboard, setLeaderboard] = useState<
    Array<{ rank: number; full_name: string; total_spent: number; is_me: boolean }>
  >([]);
  const [topupAmount, setTopupAmount] = useState("50000");
  const [topupMethod, setTopupMethod] = useState<"p2p_card" | "ton" | "telegram_stars">("p2p_card");
  const [busy, setBusy] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [error, setError] = useState("");

  const loadOrders = async () => {
    const [ordRes, lbRes] = await Promise.all([
      apiRequest<{ orders: SerializedOrder[]; rentals: SerializedRental[] }>("/api/orders"),
      apiRequest<{ items: any[] }>("/api/leaderboard"),
    ]);
    setOrders(ordRes.orders || []);
    setRentals(ordRes.rentals || []);
    setLeaderboard(lbRes.items || []);
  };

  useEffect(() => {
    loadOrders().catch(() => {});
  }, [bootstrap.user.balance, bootstrap.user.pending_orders]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await apiRequest<{
        order: SerializedOrder;
        payment: Record<string, any>;
      }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          order_type: "topup",
          amount_uzs: topupAmount,
          payment_method: topupMethod,
        }),
      });
      await loadOrders();
      await onRefreshBootstrap();
      onOpenCheckout(res.order, res.payment);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (orderUid: string) => {
    try {
      await apiRequest(`/api/orders/${orderUid}/cancel`, { method: "POST" });
      await loadOrders();
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const copyReferral = async () => {
    try {
      await navigator.clipboard.writeText(bootstrap.referral.link);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Shaxsiy Kabinet va Buyurtmalar
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {bootstrap.user.full_name} · ID:{" "}
          <span className="font-mono">{bootstrap.user.user_id}</span>
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Joriy balans</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmtUzs(bootstrap.user.balance)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Jami xaridlar</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmtUzs(bootstrap.user.total_spent)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Taklif qilinganlar</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmtNum(bootstrap.user.referrals_count)} ta
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Faol / kutilmoqda</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {bootstrap.user.pending_orders} / {bootstrap.user.active_rentals}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Top-up & Referral */}
        <div className="space-y-6 lg:col-span-5">
          <form
            onSubmit={handleTopup}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <PlusCircle className="h-4 w-4 text-blue-600" />
              <span>Hisobni to‘ldirish</span>
            </div>
            <div>
              <label
                htmlFor="topup-amount-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Summa (so‘m, min 1 000)
              </label>
              <input
                id="topup-amount-input"
                type="number"
                min={1000}
                required
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTopupMethod("p2p_card")}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                  topupMethod === "p2p_card"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                Karta
              </button>
              <button
                type="button"
                disabled={!bootstrap.payment_methods.ton.enabled}
                onClick={() => setTopupMethod("ton")}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium disabled:opacity-40 ${
                  topupMethod === "ton"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                TON
              </button>
              <button
                type="button"
                disabled={!bootstrap.payment_methods.telegram_stars.enabled}
                onClick={() => setTopupMethod("telegram_stars")}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium disabled:opacity-40 ${
                  topupMethod === "telegram_stars"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                Stars XTR
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              To‘lov oynasini ochish
            </button>
          </form>

          {bootstrap.referral.enabled && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Users className="h-4 w-4 text-emerald-600" />
                <span>Hamkorlik dasturi</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {bootstrap.referral.bonus_type === "purchase"
                  ? `Do‘stingizning har bir xarididan ${bootstrap.referral.bonus_amount}% bonus oling.`
                  : `Har bir taklif qilingan do‘stingiz uchun ${fmtUzs(bootstrap.referral.bonus_amount)} bonus oling.`}
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <span className="flex-1 truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                  {bootstrap.referral.link}
                </span>
                <button
                  type="button"
                  onClick={copyReferral}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedRef ? "Nusxalandi" : "Nusxalash"}</span>
                </button>
              </div>
            </div>
          )}

          {/* Top 10 */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span>Top-10 Xaridorlar</span>
            </div>
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {leaderboard.length === 0 ? (
                <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
                  Hozircha xaridorlar reytingi shakllanmagan.
                </p>
              ) : (
                leaderboard.map((row) => (
                  <div
                    key={row.rank}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 font-mono text-xs font-semibold tabular-nums text-slate-500">
                        #{row.rank}
                      </span>
                      <span
                        className={
                          row.is_me
                            ? "font-semibold text-blue-600 dark:text-blue-400"
                            : "text-slate-800 dark:text-slate-200"
                        }
                      >
                        {row.full_name}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">
                      {fmtUzs(row.total_spent)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Orders & Rentals Table */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Buyurtmalar tarixi ({orders.length})
            </h2>
            {orders.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                Sizda hozircha buyurtmalar mavjud emas.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                      <th className="pb-2 font-medium">Buyurtma</th>
                      <th className="pb-2 font-medium">Xizmat</th>
                      <th className="pb-2 text-right font-medium">Summa</th>
                      <th className="pb-2 text-right font-medium">Holat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {orders.map((ord) => (
                      <tr key={ord.order_uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-2">
                          <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                            {ord.order_uid}
                          </div>
                          <div className="text-xs text-slate-500">{ord.created_at}</div>
                        </td>
                        <td className="py-3 pr-2">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {ord.item_title}
                          </div>
                          <div className="font-mono text-xs text-slate-500">{ord.target}</div>
                        </td>
                        <td className="py-3 pr-2 text-right font-mono text-xs font-semibold tabular-nums">
                          {fmtUzs(ord.amount_uzs)}
                        </td>
                        <td className="py-3 text-right">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {ord.status_label}
                          </div>
                          {ord.status === "pending" && (
                            <div className="mt-1 flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenCheckout(ord)}
                                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                              >
                                To‘lash
                              </button>
                              {!ord.has_receipt && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelOrder(ord.order_uid)}
                                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                                >
                                  Bekor
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {rentals.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                NFT Ijaralar tarixi ({rentals.length})
              </h2>
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {rentals.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {r.nft_title} ({r.duration_days} kun)
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {r.rental_uid} · {r.status_label}
                      </div>
                    </div>
                    <div className="font-mono text-xs font-semibold tabular-nums">
                      {r.amount_ton} TON
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
