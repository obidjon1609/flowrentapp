import React, { useState } from "react";
import { ArrowRight, CheckCircle2, Search, Star } from "lucide-react";
import { apiRequest, fmtNum, fmtUzs, type BootstrapData, type SerializedOrder } from "../lib/api";

interface StarsViewProps {
  bootstrap: BootstrapData;
  onOrderCreated: (order: SerializedOrder, payment: Record<string, any>) => void;
  onRefreshBootstrap: () => Promise<void>;
}

const POST_PRESETS = [50, 100, 250, 500, 1000];

export function StarsView({
  bootstrap,
  onOrderCreated,
  onRefreshBootstrap,
}: StarsViewProps) {
  const [mode, setMode] = useState<"post" | "account">("post");
  const [postLink, setPostLink] = useState("");
  const [postQty, setPostQty] = useState<number>(100);

  const [selectedProductId, setSelectedProductId] = useState<number | null>(() => {
    const first = bootstrap.products.find((p) => p.category === "stars");
    return first ? first.id : null;
  });
  const [targetUser, setTargetUser] = useState(
    bootstrap.user.username ? `@${bootstrap.user.username}` : ""
  );
  const [userPreview, setUserPreview] = useState<{
    name?: string;
    username?: string;
  } | null>(null);
  const [customStarsQty, setCustomStarsQty] = useState<number>(100);
  const [paymentMethod, setPaymentMethod] = useState<"balance" | "p2p_card">("balance");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const starsProducts = bootstrap.products.filter((p) => p.category === "stars");
  const starUnitPrice = bootstrap.rates.post_star_price_uzs;
  const totalPostUzs = Math.max(0, Number(postQty || 0)) * starUnitPrice;

  const handleCheckRecipient = async () => {
    if (!targetUser.trim()) return;
    setError("");
    setUserPreview(null);
    try {
      const res = await apiRequest<{ ok: boolean; result?: any }>("/api/v2/getInfo", {
        method: "POST",
        body: JSON.stringify({ username: targetUser.trim() }),
      });
      if (res.result) {
        setUserPreview({
          name: res.result.name || res.result.full_name || targetUser,
          username: res.result.username || targetUser.replace(/^@/, ""),
        });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handlePostStarsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
          order_type: "post_stars",
          link: postLink.trim(),
          quantity: postQty,
          payment_method: paymentMethod,
        }),
      });
      await onRefreshBootstrap();
      if (res.payment?.paid) {
        setSuccessMsg(`Buyurtma ${res.order.order_uid} yaratildi va to‘landi (${res.order.status_label}).`);
      } else {
        onOrderCreated(res.order, res.payment);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAccountStarsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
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
          order_type: "stars",
          product_id: selectedProductId,
          target: targetUser.trim() || "self",
          payment_method: paymentMethod,
        }),
      });
      await onRefreshBootstrap();
      if (res.payment?.paid) {
        setSuccessMsg(`Buyurtma ${res.order.order_uid} muvaffaqiyatli bajarilmoqda.`);
      } else {
        onOrderCreated(res.order, res.payment);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDirectApilarimStars = async () => {
    setBusy(true);
    setError("");
    setSuccessMsg("");
    try {
      await apiRequest("/api/v2/stars/buy", {
        method: "POST",
        body: JSON.stringify({
          username: targetUser.trim(),
          amount: customStarsQty,
        }),
      });
      setSuccessMsg(`${customStarsQty} ⭐ to‘g‘ridan-to‘g‘ri @${targetUser.replace(/^@/, "")} hisobiga yuborildi!`);
      await onRefreshBootstrap();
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
            Telegram Stars Market
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ommaviy postlarga Gifter orqali tezkor Stars yoki shaxsiy hisobga Stars paketlari.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              setMode("post");
              setError("");
              setSuccessMsg("");
            }}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === "post"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            Postga Stars (Gifter)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("account");
              setError("");
              setSuccessMsg("");
            }}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === "account"
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            Hisobga Stars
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

      {mode === "post" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handlePostStarsSubmit}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label
                htmlFor="post-link-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Ommaviy post havolasi
              </label>
              <input
                id="post-link-input"
                type="url"
                required
                placeholder="https://t.me/kanal_nomi/123"
                value={postLink}
                onChange={(e) => setPostLink(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="post-qty-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Stars miqdori
                </label>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  1 ⭐ = {fmtUzs(starUnitPrice)}
                </span>
              </div>
              <input
                id="post-qty-input"
                type="number"
                min={bootstrap.rates.min_post_stars}
                max={1000000}
                required
                value={postQty}
                onChange={(e) => setPostQty(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {POST_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPostQty(preset)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors ${
                      postQty === preset
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {fmtNum(preset)} ⭐
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                To‘lov usuli
              </span>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("balance")}
                  className={`rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                    paymentMethod === "balance"
                      ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <div>Ichki balans</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {fmtUzs(bootstrap.user.balance)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("p2p_card")}
                  className={`rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                    paymentMethod === "p2p_card"
                      ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <div>Karta / TON / XTR</div>
                  <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Chek yoki onlayn
                  </div>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <span>Postga Stars buyurtma qilish</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <Star className="h-4 w-4 text-amber-500" />
              <span>Hisob-kitob tafsiloti</span>
            </div>
            <div className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <div className="flex justify-between py-3">
                <span className="text-slate-500 dark:text-slate-400">Tanlangan miqdor</span>
                <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {fmtNum(postQty)} ⭐
                </span>
              </div>
              <div className="flex justify-between py-3">
                <span className="text-slate-500 dark:text-slate-400">1 ⭐ narxi</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {fmtUzs(starUnitPrice)}
                </span>
              </div>
              <div className="flex justify-between py-3">
                <span className="text-slate-500 dark:text-slate-400">Minimal buyurtma</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {bootstrap.rates.min_post_stars} ⭐
                </span>
              </div>
              <div className="flex justify-between pt-4 text-base font-semibold">
                <span className="text-slate-900 dark:text-slate-100">Jami to‘lov</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {fmtUzs(totalPostUzs)}
                </span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Buyurtma tasdiqlangach Gifter API orqali postga avtomatik yuboriladi. Agar API xatolik bersa, mablag‘ avtomatik balansingizga qaytariladi.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAccountStarsSubmit}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label
                htmlFor="stars-target-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Qabul qiluvchi Telegram @username
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="stars-target-input"
                  type="text"
                  required
                  placeholder="@username"
                  value={targetUser}
                  onChange={(e) => setTargetUser(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {bootstrap.integrations.apilarim_configured && (
                  <button
                    type="button"
                    onClick={handleCheckRecipient}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Tekshirish</span>
                  </button>
                )}
                {bootstrap.user.username && (
                  <button
                    type="button"
                    onClick={() => setTargetUser(`@${bootstrap.user.username}`)}
                    className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    O‘zimga
                  </button>
                )}
              </div>
              {userPreview && (
                <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  Tasdiqlandi: {userPreview.name} (@{userPreview.username})
                </p>
              )}
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Hisobga Stars paketlari
              </span>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {starsProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProductId(p.id)}
                    className={`rounded-lg border p-3.5 text-left transition-colors ${
                      selectedProductId === p.id
                        ? "border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/50"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {p.title}
                    </div>
                    <div className="mt-1 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {fmtUzs(p.price_uzs)}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod("balance")}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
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
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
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
              disabled={busy || !selectedProductId}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <span>Stars paketini xarid qilish</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Apilarim v2 Tezkor yuborish
            </h2>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Apilarim API kaliti ulangan bo‘lsa, istalgan miqdordagi (50+ ⭐) Stars’ni avtomatik API balansi hisobidan darhol yuborish mumkin.
            </p>
            <div>
              <label
                htmlFor="v2-custom-stars"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Miqdor (50 – 1 000 000 ⭐)
              </label>
              <input
                id="v2-custom-stars"
                type="number"
                min={50}
                max={1000000}
                value={customStarsQty}
                onChange={(e) => setCustomStarsQty(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={busy || !bootstrap.integrations.apilarim_configured}
              onClick={handleDirectApilarimStars}
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {bootstrap.integrations.apilarim_configured
                ? "Apilarim v2 orqali darhol yuborish"
                : "APILARIM_API_KEY sozlanmagan (katalogdan foydalaning)"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
