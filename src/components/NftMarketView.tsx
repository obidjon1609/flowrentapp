import React, { useEffect, useState } from "react";
import { ExternalLink, Search, ShoppingBag } from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData } from "../lib/api";

interface NftMarketViewProps {
  bootstrap: BootstrapData;
}

export function NftMarketView({ bootstrap }: NftMarketViewProps) {
  const [category, setCategory] = useState<"all" | "gifts" | "usernames" | "numbers">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"default" | "price_asc" | "price_desc">("default");
  const [items, setItems] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(false);
  const [buyTarget, setBuyTarget] = useState(
    bootstrap.user.username ? `@${bootstrap.user.username}` : ""
  );
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadItems = async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams({
        category,
        search,
        sort,
        limit: "24",
      });
      const res = await apiRequest<{ items?: any[] }>(`/api/fragment?${qs.toString()}`);
      setItems(res.items || []);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [category, sort]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Fragment va NFT Gift Bozor
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sotuvdagi Telegram NFT Giftlar, @username va +888 raqamlar katalogi.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ["all", "Hammasi"],
              ["gifts", "Giftlar"],
              ["usernames", "Username"],
              ["numbers", "+888 Raqamlar"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                category === id
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadItems();
          }}
          className="flex flex-1 items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="NFT nomi, @username yoki +888 qidirish..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Qidirish
          </button>
        </form>

        <select
          aria-label="Saralash"
          value={sort}
          onChange={(e) => setSort(e.target.value as any)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="default">Standart tartib</option>
          <option value="price_asc">Arzondan qimmatga</option>
          <option value="price_desc">Qimmatdan arzonga</option>
        </select>

        {bootstrap.integrations.apilarim_configured && (
          <input
            type="text"
            placeholder="Qabul qiluvchi @username"
            value={buyTarget}
            onChange={(e) => setBuyTarget(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        )}
      </div>

      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {msg}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Hozircha bu filtr bo‘yicha Fragment elementlari topilmadi.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item: any) => {
            const uzsEst = Math.round(
              Number(item.price_ton || 0) * bootstrap.rates.ton_uzs_rate
            );
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <ShoppingBag className="h-4 w-4 shrink-0 text-slate-400" />
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {item.subtitle}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {item.price_label}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      ≈ {fmtUzs(uzsEst)}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>Fragment</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
