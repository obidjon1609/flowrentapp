import type { OrderRecord } from "../shared/types.ts";
import { cleanTelegramUsername } from "../shared/validators.ts";
import type { ApilarimService, GifterService } from "./services.ts";
import type { SqliteStore } from "./sqliteStore.ts";

export interface BotNotifier {
  awardReferralBonus(userId: number, amountUzs: number): Promise<number>;
  notifyUserOrder(userId: number, title: string, summary: string): Promise<void>;
  notifyUserText(userId: number, htmlText: string, view?: string): Promise<void>;
  notifyAdminsManualOrder(order: OrderRecord): Promise<void>;
}

function parseTargetUsername(target: string, fallbackUsername?: string | null): string | null {
  const t = String(target || "").trim();
  if (t.startsWith("@")) return t.slice(1);
  if (/^[A-Za-z0-9_]{4,32}$/.test(t)) return t;
  if (fallbackUsername) return fallbackUsername.replace(/^@+/, "");
  return null;
}

export class OrderFulfillmentService {
  private store: SqliteStore;
  private gifter: GifterService;
  private apilarim: ApilarimService;
  private notifier: BotNotifier | null = null;
  private activePolls = new Set<string>();

  constructor(
    store: SqliteStore,
    gifter: GifterService,
    apilarim: ApilarimService
  ) {
    this.store = store;
    this.gifter = gifter;
    this.apilarim = apilarim;
  }

  setNotifier(notifier: BotNotifier): void {
    this.notifier = notifier;
  }

  async syncPostStarPrice(): Promise<boolean> {
    if (this.store.getSetting("auto_price_enabled", "1") !== "1") return false;
    const info = await this.gifter.getPriceInfo();
    const rawCost = Number(info.result?.price_per_star || 0);
    if (!info.ok || !Number.isFinite(rawCost) || rawCost <= 0) return false;
    const markup = this.store.getIntSetting("price_markup_percent", 20);
    const sellPrice = Math.max(100, Math.ceil(rawCost * (1 + markup / 100)));
    this.store.setSetting("post_star_price_uzs", String(sellPrice));
    return true;
  }

  private _spawnPostStarsPoll(order: OrderRecord, externalId: string): void {
    if (!externalId || this.activePolls.has(order.order_uid)) return;
    this.activePolls.add(order.order_uid);
    const run = async () => {
      try {
        for (let i = 0; i < 24; i++) {
          await new Promise((r) => setTimeout(r, 5000));
          const cur = this.store.getOrderByUid(order.order_uid);
          if (!cur || cur.status !== "processing") return;
          const st = await this.gifter.getOrderStatus(externalId);
          const apiStatus = String(st.result?.status || "");
          if (apiStatus === "done") {
            this.store.updateOrderStatus(order.order_uid, "completed", null, externalId);
            if (this.notifier) {
              await this.notifier.awardReferralBonus(order.user_id, order.amount_uzs);
              await this.notifier.notifyUserOrder(
                order.user_id,
                "Post Stars yuborildi",
                `${order.quantity} ⭐ (${order.order_uid}) muvaffaqiyatli yuborildi.`
              );
            }
            return;
          }
          if (apiStatus === "failed" || apiStatus === "error") {
            this.store.updateOrderStatus(order.order_uid, "api_failed", null, externalId);
            this.store.creditBalance(order.user_id, order.amount_uzs);
            this.store.addTotalSpent(order.user_id, -order.amount_uzs);
            if (this.notifier) {
              await this.notifier.notifyUserText(
                order.user_id,
                `❌ <b>Post Stars buyurtmasi bajarilmadi</b>\n\n` +
                  `🆔 Buyurtma: <code>${order.order_uid}</code>\n` +
                  `💰 Summa (${Number(order.amount_uzs).toLocaleString("en-US")} so‘m) balansingizga qaytarildi.`
              );
            }
            return;
          }
        }
      } finally {
        this.activePolls.delete(order.order_uid);
      }
    };
    run().catch(() => {});
  }

  resumePendingPolls(): void {
    const pending = this.store.getProcessingPostStarsOrders();
    for (const order of pending) {
      if (order.external_order_id) {
        this._spawnPostStarsPoll(order, order.external_order_id);
      }
    }
  }

  private async _tryApilarimCatalogFulfill(
    order: OrderRecord
  ): Promise<{ handled: boolean; success: boolean; externalId?: string }> {
    const autoEnabled = this.store.getSetting("apilarim_auto_fulfill", "1") === "1";
    if (!autoEnabled || !this.apilarim.isConfigured()) {
      return { handled: false, success: false };
    }
    if (!["stars", "premium", "gift"].includes(order.order_type)) {
      return { handled: false, success: false };
    }

    const user = this.store.getUserById(order.user_id);
    const rawUsername = parseTargetUsername(order.target, user?.username);
    if (!rawUsername) {
      return { handled: false, success: false };
    }

    let username: string;
    try {
      username = cleanTelegramUsername(rawUsername);
    } catch {
      return { handled: false, success: false };
    }

    const title = String(order.item_title || "");
    if (order.order_type === "stars") {
      const m = title.match(/(\d+)/);
      const starsQty = m ? Number(m[1]) : Number(order.quantity || 50);
      if (starsQty < 50) return { handled: false, success: false };
      const resp = await this.apilarim.buyStars({
        username,
        amount: starsQty,
        salePriceUzs: order.amount_uzs,
        idempotencyKey: order.order_uid,
      });
      if (resp.ok) {
        return {
          handled: true,
          success: true,
          externalId: String((resp.result as Record<string, unknown>)?.id || resp.order_id || order.order_uid),
        };
      }
      return { handled: true, success: false };
    }

    if (order.order_type === "premium") {
      const m = title.match(/(3|6|12)/);
      if (!m) return { handled: false, success: false };
      const duration = Number(m[1]);
      const resp = await this.apilarim.buyPremium({
        username,
        duration,
        salePriceUzs: order.amount_uzs,
        idempotencyKey: order.order_uid,
      });
      if (resp.ok) {
        return {
          handled: true,
          success: true,
          externalId: String((resp.result as Record<string, unknown>)?.id || resp.order_id || order.order_uid),
        };
      }
      return { handled: true, success: false };
    }

    return { handled: false, success: false };
  }

  async fulfillPaidOrder(
    order: OrderRecord,
    { alreadyCountedSpent = false } = {}
  ): Promise<OrderRecord> {
    const { order_uid, order_type, user_id, amount_uzs } = order;

    if (order_type === "topup") {
      this.store.creditBalance(user_id, amount_uzs);
      this.store.updateOrderStatus(order_uid, "completed");
      if (this.notifier) {
        await this.notifier.awardReferralBonus(user_id, amount_uzs);
        await this.notifier.notifyUserOrder(
          user_id,
          "Hisobingiz to‘ldirildi",
          `Buyurtma ${order_uid}: +${Number(amount_uzs).toLocaleString("en-US")} so‘m balansingizga qo‘shildi.`
        );
      }
      return this.store.getOrderByUid(order_uid) || order;
    }

    if (!alreadyCountedSpent) {
      this.store.addTotalSpent(user_id, amount_uzs);
    }

    if (order_type === "post_stars") {
      const resp = await this.gifter.createPostStarsOrder(
        order.target,
        order.quantity,
        order_uid
      );
      if (!resp.ok) {
        this.store.updateOrderStatus(order_uid, "api_failed");
        this.store.creditBalance(user_id, amount_uzs);
        this.store.addTotalSpent(user_id, -amount_uzs);
        if (this.notifier) {
          await this.notifier.notifyUserText(
            user_id,
            `❌ <b>Post Stars buyurtmasi bajarilmadi</b>\n\n` +
              `🆔 Buyurtma: <code>${order_uid}</code>\n` +
              `💰 Summa (${Number(amount_uzs).toLocaleString("en-US")} so‘m) balansingizga qaytarildi.`
          );
        }
      } else {
        const apiStatus = String(resp.result?.status || "done");
        const extId = String(resp.result?.id || "");
        const nextStatus = apiStatus === "done" ? "completed" : "processing";
        this.store.updateOrderStatus(order_uid, nextStatus, null, extId);
        if (nextStatus === "completed") {
          if (this.notifier) {
            await this.notifier.awardReferralBonus(user_id, amount_uzs);
            await this.notifier.notifyUserOrder(
              user_id,
              "Post Stars yuborildi",
              `${order.quantity} ⭐ (${order_uid}) muvaffaqiyatli yuborildi.`
            );
          }
        } else {
          this._spawnPostStarsPoll(order, extId);
        }
      }
      return this.store.getOrderByUid(order_uid) || order;
    }

    const v2Auto = await this._tryApilarimCatalogFulfill(order);
    if (v2Auto.handled && v2Auto.success) {
      this.store.updateOrderStatus(
        order_uid,
        "completed",
        null,
        v2Auto.externalId || null
      );
      if (this.notifier) {
        await this.notifier.awardReferralBonus(user_id, amount_uzs);
        await this.notifier.notifyUserOrder(
          user_id,
          "Buyurtma avtomatik bajarildi",
          `Buyurtma ${order_uid} (${order.item_title || order_type}) muvaffaqiyatli yakunlandi.`
        );
      }
      return this.store.getOrderByUid(order_uid) || order;
    }

    this.store.updateOrderStatus(order_uid, "processing");
    const updated = this.store.getOrderByUid(order_uid) || order;
    if (this.notifier) {
      await this.notifier.notifyUserOrder(
        user_id,
        "To‘lov tasdiqlandi",
        `Buyurtma ${order_uid} (${updated.item_title || order_type}) bajarilish uchun adminlarga yuborildi.`
      );
      await this.notifier.notifyAdminsManualOrder(updated);
    }
    return updated;
  }
}
