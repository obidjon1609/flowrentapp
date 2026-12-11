import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck, XCircle } from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData, type SerializedRental } from "../lib/api";

interface NftRentViewProps {
  bootstrap: BootstrapData;
  onRefreshBootstrap: () => Promise<void>;
}

export function NftRentView({ bootstrap, onRefreshBootstrap }: NftRentViewProps) {
  const [tab, setTab] = useState<"manual" | "auto">("manual");
  const [selectedNftId, setSelectedNftId] = useState<number | null>(
    bootstrap.rent_nfts[0]?.id ?? null
  );
  const [days, setDays] = useState<number>(3);
  const [txRef, setTxRef] = useState("");
  const [tcLink, setTcLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // Apilarim v2 automated rent state
  const [v2Gifts, setV2Gifts] = useState<Array<Record<string, any>>>([]);
  const [v2Loading, setV2Loading] = useState(false);
  const [tgConnected, setTgConnected] = useState(false);

  const pendingRental: SerializedRental | null = bootstrap.pending_rental;
  const selectedNft =
    bootstrap.rent_nfts.find((n) => n.id === selectedNftId) ||
    bootstrap.rent_nfts[0] ||
    null;

  useEffect(() => {
    if (tab !== "auto" || !bootstrap.integrations.apilarim_configured) return;
    setV2Loading(true);
    Promise.all([
      apiRequest<{ result?: { items?: any[] } }>("/api/v2/rent/gifts?limit=18").catch(() => null),
      apiRequest<{ result?: { connected?: boolean } }>("/api/v2/rent/tg/status").catch(() => null),
    ])
      .then(([gRes, tgRes]) => {
        if (gRes?.result?.items) setV2Gifts(gRes.result.items);
        if (tgRes?.result?.connected) setTgConnected(true);
      })
      .finally(() => setV2Loading(false));
  }, [tab, bootstrap.integrations.apilarim_configured]);

  const handleCreateRental = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNft) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/rentals", {
        method: "POST",
        body: JSON.stringify({ nft_id: selectedNft.id, duration_days: days }),
      });
      setMsg("NFT ijara buyurtmasi yaratildi! TON to‘lovni amalga oshiring.");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRental) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/rentals/${pendingRental.id}/submit-tx`, {
        method: "POST",
        body: JSON.stringify({ payment_tx: txRef.trim() }),
      });
      setTxRef("");
      setMsg("Tranzaksiya adminga yuborildi!");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTonRental = async () => {
    if (!pendingRental) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await apiRequest<{ verified?: boolean; error?: { message: string } }>(
        `/api/rentals/${pendingRental.id}/verify-ton`,
        { method: "POST" }
      );
      if (res.verified) {
        setMsg("TON to‘lovi topildi va adminga yuborildi!");
        await onRefreshBootstrap();
      } else if (res.error?.message) {
        setError(res.error.message);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTcLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRental) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest(`/api/rentals/${pendingRental.id}/account-link`, {
        method: "POST",
        body: JSON.stringify({ account_link: tcLink.trim() }),
      });
      setTcLink("");
      setMsg("tc:// havolasi adminga yuborildi! Fragment’da o‘rnatilgach faollashadi.");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRental = async () => {
    if (!pendingRental) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/rentals/${pendingRental.id}/cancel`, { method: "POST" });
      setMsg("Ijara bekor qilindi.");
      await onRefreshBootstrap();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAutoRent = async (nftAddress: string) => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/api/v2/rent/buy", {
        method: "POST",
        body: JSON.stringify({ nft_address: nftAddress, days }),
      });
      setMsg("Avtomatik NFT ijarasi muvaffaqiyatli faollashtirildi!");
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
            NFT Gift Ijarasi
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Shaxsiy Fragment inventaridan TON orqali ijara yoki Apilarim v2 avtomatik NFT ijarasi.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab("manual")}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium ${
              tab === "manual"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            Do‘kon Inventari (TON)
          </button>
          <button
            type="button"
            onClick={() => setTab("auto")}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium ${
              tab === "auto"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            Apilarim v2 Market
          </button>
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

      {tab === "manual" ? (
        <div className="space-y-6">
          {pendingRental && (
            <div className="rounded-xl border border-blue-200 bg-white p-6 dark:border-blue-900/60 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Jarayondagi ijara: {pendingRental.nft_title}
                  </h2>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {pendingRental.rental_uid} · {pendingRental.status_label}
                  </p>
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {pendingRental.amount_ton} TON · {pendingRental.duration_days} kun
                </div>
              </div>

              {pendingRental.status === "awaiting_payment" && (
                <div className="mt-4 space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <div>
                      Hamyon:{" "}
                      <span className="font-mono text-slate-900 dark:text-slate-100">
                        {pendingRental.wallet_address}
                      </span>
                    </div>
                    <div className="mt-1">
                      Izoh (Memo):{" "}
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {pendingRental.rental_uid}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={pendingRental.ton_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <span>Tonkeeper’da to‘lash</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleVerifyTonRental}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Avto tekshirish</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCancelRental}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Bekor qilish</span>
                    </button>
                  </div>
                  <form onSubmit={handleSubmitTx} className="flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder="TX hash yoki tonviewer.com havolasi"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
                    >
                      TX yuborish
                    </button>
                  </form>
                </div>
              )}

              {pendingRental.status === "awaiting_account_link" && (
                <form onSubmit={handleSubmitTcLink} className="mt-4 space-y-3">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Fragment ulash uchun <span className="font-mono">tc://</span> havolasini kiriting
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder="tc://?v=2&..."
                      value={tcLink}
                      onChange={(e) => setTcLink(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Yuborish</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              {bootstrap.rent_nfts.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Hozircha bo‘sh NFT’lar mavjud emas (barchasi band yoki o‘chirilgan).
                </div>
              ) : (
                bootstrap.rent_nfts.map((nft) => (
                  <button
                    key={nft.id}
                    type="button"
                    onClick={() => setSelectedNftId(nft.id)}
                    className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition-colors ${
                      selectedNft?.id === nft.id
                        ? "border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40"
                        : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {nft.title}
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {nft.nft_address.slice(0, 14)}...{nft.nft_address.slice(-8)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {nft.daily_price_ton} TON / kun
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                        ≈ {fmtUzs(nft.daily_price_uzs)}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <form
              onSubmit={handleCreateRental}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ijara buyurtmasi
              </h2>
              <div>
                <label
                  htmlFor="rent-days-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Muddat (1–365 kun)
                </label>
                <input
                  id="rent-days-input"
                  type="number"
                  min={1}
                  max={365}
                  value={days}
                  onChange={(e) => setDays(Math.max(1, Number(e.target.value)))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              {selectedNft && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Tanlangan NFT</span>
                    <span className="font-medium">{selectedNft.title}</span>
                  </div>
                  <div className="mt-2 flex justify-between font-semibold">
                    <span>Jami TON</span>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {(Number(selectedNft.daily_price_ton) * days).toFixed(4).replace(/\.?0+$/, "")} TON
                    </span>
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={busy || !selectedNft || Boolean(pendingRental)}
                className="w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {pendingRental ? "Avval joriy ijarani yakunlang" : "Ijaraga olish"}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          {!bootstrap.integrations.apilarim_configured ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Apilarim v2 avtomatik NFT ijara bozori uchun serverda <span className="font-mono">APILARIM_API_KEY</span> sozlanishi kerak. Hozircha «Do‘kon Inventari (TON)» bo‘limidan foydalanishingiz mumkin.
            </p>
          ) : v2Loading ? (
            <p className="text-sm text-slate-500">NFT katalogi yuklanmoqda...</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  Telegram akkaunt holati:{" "}
                  <span className="font-medium">
                    {tgConnected ? "Ulangan" : "Ulanmagan"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest<{ result?: { url?: string } }>(
                      "/api/v2/rent/tg/connect",
                      { method: "POST" }
                    );
                    if (res.result?.url) {
                      setMsg(`Telegram ulash havolasi: ${res.result.url}`);
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  Telegram’ni ulash
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {v2Gifts.map((item: any) => (
                  <div
                    key={item.nft_address || item.id}
                    className="flex flex-col justify-between rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div>
                      <div className="text-sm font-semibold">{item.name || item.nft_name}</div>
                      <div className="mt-1 font-mono text-xs text-slate-500">
                        {item.price_per_day_ton ? `${item.price_per_day_ton} TON/kun` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAutoRent(item.nft_address)}
                      className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      {days} kunga ijaraga olish
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
