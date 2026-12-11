import React, { useState } from "react";
import { CheckCircle2, Copy, CreditCard, ExternalLink, Upload, Wallet, X } from "lucide-react";
import { apiRequest, fmtUzs, type BootstrapData, type SerializedOrder } from "../lib/api";

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  bootstrap: BootstrapData;
  order: SerializedOrder | null;
  paymentPayload: Record<string, any> | null;
  onOrderUpdated: () => Promise<void>;
}

export function CheckoutModal({
  open,
  onClose,
  bootstrap,
  order,
  paymentPayload,
  onOrderUpdated,
}: CheckoutModalProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  if (!open || !order) return null;

  const canPayBalance =
    order.status === "pending" &&
    order.order_type !== "topup" &&
    !order.has_receipt &&
    bootstrap.user.balance >= order.amount_uzs;

  const cardNumber =
    paymentPayload?.card_number ||
    bootstrap.payment_methods.p2p_card.card_number;
  const cardHolder =
    paymentPayload?.card_holder ||
    bootstrap.payment_methods.p2p_card.card_holder;

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Nusxalab bo‘lmadi.");
    }
  };

  const handlePayBalance = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/orders/${order.order_uid}/pay-balance`, {
        method: "POST",
      });
      setMessage("Balansdan muvaffaqiyatli to‘landi!");
      await onOrderUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTon = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await apiRequest<{ verified: boolean; message?: string }>(
        `/api/orders/${order.order_uid}/verify-ton`,
        { method: "POST" }
      );
      if (res.verified) {
        setMessage("TON to‘lovi tasdiqlandi!");
        await onOrderUpdated();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleStarsInvoice = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await apiRequest<{ payment: { invoice_link?: string } }>(
        `/api/orders/${order.order_uid}/stars-invoice`,
        { method: "POST" }
      );
      const tg = (window as any).Telegram?.WebApp;
      if (res.payment?.invoice_link && tg?.openInvoice) {
        tg.openInvoice(res.payment.invoice_link, async (status: string) => {
          if (status === "paid") {
            setMessage("Telegram Stars orqali to‘lov qabul qilindi!");
            await onOrderUpdated();
          }
        });
      } else if (res.payment?.invoice_link) {
        setMessage(`Invoice havola yaratildi: ${res.payment.invoice_link}`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptFile) {
      setError("Iltimos, to‘lov chekini tanlang.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const fd = new FormData();
      fd.append("receipt", receiptFile);
      await apiRequest(`/api/orders/${order.order_uid}/receipt`, {
        method: "POST",
        body: fd,
      });
      setMessage("Chek qabul qilindi va moderatorlarga yuborildi!");
      setReceiptFile(null);
      await onOrderUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2
              id="checkout-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Buyurtma to‘lovi
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
              {order.order_uid} · {order.status_label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950/50">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Xizmat</div>
              <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {order.item_title}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Summa</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtUzs(order.amount_uzs)}
              </div>
            </div>
            <div className="col-span-2 border-t border-slate-200 pt-2 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Manzil: </span>
              <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                {order.target}
              </span>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {message && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {order.status === "pending" && !order.has_receipt && (
            <div className="space-y-3">
              {canPayBalance && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePayBalance}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Wallet className="h-4 w-4" />
                  <span>Balansdan to‘lash ({fmtUzs(bootstrap.user.balance)})</span>
                </button>
              )}

              {bootstrap.payment_methods.telegram_stars.enabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStarsInvoice}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
                >
                  <span>Telegram Stars orqali to‘lash ({order.stars_amount} ⭐)</span>
                </button>
              )}

              {bootstrap.payment_methods.ton.enabled && order.ton_url && (
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>TON (Tonkeeper)</span>
                    <span className="font-mono font-medium tabular-nums">
                      {order.ton_amount} TON
                    </span>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <a
                      href={order.ton_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>Tonkeeper’da ochish</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleVerifyTon}
                      className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                    >
                      Tekshirish
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <CreditCard className="h-4 w-4 text-slate-500" />
                    <span>P2P Karta orqali to‘lov</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(cardNumber)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copied ? "Nusxalandi" : "Nusxalash"}</span>
                  </button>
                </div>
                <div className="mt-2 font-mono text-base font-semibold tracking-wide text-slate-900 dark:text-slate-100">
                  {cardNumber}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Karta egasi: {cardHolder}
                </div>

                <form onSubmit={handleUploadReceipt} className="mt-3 space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    To‘lov chekini yuklang (JPG, PNG, WEBP yoki PDF)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
                    />
                    <button
                      type="submit"
                      disabled={busy || !receiptFile}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Yuborish</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {order.has_receipt && order.status === "pending" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              Chek yuborilgan. Administrator tekshiruvini kuting.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
