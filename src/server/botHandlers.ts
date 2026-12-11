import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NftRentalRecord, OrderRecord, ProductCategory, ProductRecord, UserRecord } from "../shared/types.ts";
import {
  MAX_NANO_TON,
  MAX_ORDER_UZS,
  buildTonTransferLink,
  formatTon,
  isValidTcLink,
  isValidTonAddress,
  isValidTxReference,
  parsePositiveInt,
  parseTonAmount,
  validateCatalogTarget,
  validatePostStarsInput,
  validateTopupAmount,
  uzsToNanoTon,
  uzsToStars,
} from "../shared/validators.ts";
import type { AppConfig } from "./config.ts";
import {
  EFFECT_CELEBRATION,
  EFFECT_HEART,
  ce,
  ceId,
  productEmojiKey,
} from "./customEmojis.ts";
import type { OrderFulfillmentService } from "./fulfillment.ts";
import type { ApilarimService, FragmentService, GifterService, TonService } from "./services.ts";
import { SqliteStore } from "./sqliteStore.ts";
import type { TelegramBotService } from "./telegramBot.ts";

const VALID_VIEWS = new Set([
  "stars",
  "premium",
  "gifts",
  "rent",
  "nft",
  "orders",
  "design",
  "admin",
]);

const ALLOWED_DOC_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ADMIN_BTN = {
  PRICING: "💰 Tarif va narxlar",
  REFERRAL: "🤝 Referal boshqaruvi",
  SETTINGS: "💳 Karta va sozlamalar",
  STATS: "📊 Statistika",
  BROADCAST: "📢 Rassilka",
  RENT: "🎭 NFT ijara boshqaruvi",
  CMS: "📝 Bot matnlari (CMS)",
  PRODUCTS: "📦 Mahsulotlar",
  BACKUP: "💾 Baza zaxirasi",
  USER_MENU: "🏠 Foydalanuvchi menyusi",
};

interface SessionState {
  state: string | null;
  data: Record<string, any>;
}

function escHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtNum(n: unknown): string {
  return Math.round(Number(n || 0)).toLocaleString("en-US").replaceAll(",", " ");
}

export class BotHandlers {
  private bot: TelegramBotService;
  private store: SqliteStore;
  private config: AppConfig;
  private tonService: TonService;
  private gifterService: GifterService;
  private apilarim: ApilarimService;
  private fulfillment: OrderFulfillmentService;
  private fragmentService?: FragmentService;
  private sessions = new Map<number, SessionState>();

  constructor(
    botService: TelegramBotService,
    deps: {
      store: SqliteStore;
      config: AppConfig;
      tonService: TonService;
      gifterService: GifterService;
      apilarim: ApilarimService;
      fulfillment: OrderFulfillmentService;
      fragmentService?: FragmentService;
    }
  ) {
    this.bot = botService;
    this.store = deps.store;
    this.config = deps.config;
    this.tonService = deps.tonService;
    this.gifterService = deps.gifterService;
    this.apilarim = deps.apilarim;
    this.fulfillment = deps.fulfillment;
    this.fragmentService = deps.fragmentService;
  }

  isAdmin(userId: number): boolean {
    if (!userId) return false;
    return (this.config.adminIds || []).includes(Number(userId));
  }

  getAdminIds(): number[] {
    const ids = Array.isArray(this.config.adminIds) ? this.config.adminIds : [];
    if (ids.length > 0) return ids;
    return this.config.primaryAdminId ? [this.config.primaryAdminId] : [];
  }

  private getSession(userId: number): SessionState {
    if (!this.sessions.has(userId)) {
      this.sessions.set(userId, { state: null, data: {} });
    }
    return this.sessions.get(userId)!;
  }

  private setSession(
    userId: number,
    state: string | null,
    data: Record<string, any> | null = null
  ): void {
    const s = this.getSession(userId);
    s.state = state;
    if (data !== null) s.data = data;
  }

  private clearSession(userId: number): void {
    this.sessions.delete(userId);
  }

  private getTonWallet(): string {
    return (
      this.store.getSetting("ton_wallet") ||
      this.store.getSetting("rent_ton_wallet") ||
      ""
    ).trim();
  }

  private btnLabel(key: string): string {
    return this.store.getButtonLabel(key);
  }

  private btn(
    text: string,
    opts: { style?: string; emojiKey?: string } = {}
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { text };
    if (opts.style) out.style = opts.style;
    const iconId = opts.emojiKey ? ceId(opts.emojiKey) : undefined;
    if (iconId) out.icon_custom_emoji_id = iconId;
    return out;
  }

  private inlineBtn(
    text: string,
    opts: {
      callback_data?: string;
      url?: string;
      web_app?: { url: string };
      copy_text?: { text: string };
      style?: string;
      emojiKey?: string;
      icon_custom_emoji_id?: string;
    } = {}
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { text };
    if (opts.callback_data !== undefined) out.callback_data = opts.callback_data;
    if (opts.url !== undefined) out.url = opts.url;
    if (opts.web_app !== undefined) out.web_app = opts.web_app;
    if (opts.copy_text !== undefined) out.copy_text = opts.copy_text;
    if (opts.style) out.style = opts.style;
    const iconId =
      opts.icon_custom_emoji_id || (opts.emojiKey ? ceId(opts.emojiKey) : undefined);
    if (iconId) out.icon_custom_emoji_id = iconId;
    return out;
  }

  mainMenuKeyboard(): Record<string, unknown> {
    const webappUrl = this.bot.buildViewUrl();
    const rows: Array<Array<Record<string, unknown>>> = [];
    if (webappUrl) {
      rows.push([
        {
          text: "Market (Mini App)",
          web_app: { url: webappUrl },
          style: "primary",
          ...(ceId("rocket") ? { icon_custom_emoji_id: ceId("rocket") } : {}),
        },
      ]);
    }
    rows.push(
      [
        this.btn(this.btnLabel("btn_gift"), { style: "primary", emojiKey: "gift" }),
        this.btn(this.btnLabel("btn_topup"), { style: "primary", emojiKey: "card" }),
      ],
      [
        this.btn(this.btnLabel("btn_post_stars"), { style: "primary", emojiKey: "star" }),
        this.btn(this.btnLabel("btn_stars_account"), { style: "primary", emojiKey: "stars" }),
      ],
      [
        this.btn(this.btnLabel("btn_premium"), { emojiKey: "diamond" }),
        this.btn(this.btnLabel("btn_smm"), { emojiKey: "chart_up" }),
      ],
      [
        this.btn(this.btnLabel("btn_nft_rent"), { style: "primary", emojiKey: "diamond" }),
        this.btn(this.btnLabel("btn_cabinet"), { emojiKey: "user" }),
      ],
      [
        this.btn(this.btnLabel("btn_orders"), { emojiKey: "bag" }),
        this.btn(this.btnLabel("btn_top"), { emojiKey: "trophy" }),
      ]
    );
    if (this.store.getSetting("ref_enabled", "1") === "1") {
      rows.push([this.btn(this.btnLabel("btn_referral"), { emojiKey: "handshake" })]);
    }
    return { keyboard: rows, resize_keyboard: true };
  }

  cancelKeyboard(): Record<string, unknown> {
    return {
      keyboard: [[this.btn(this.btnLabel("btn_cancel"), { style: "danger", emojiKey: "cross" })]],
      resize_keyboard: true,
    };
  }

  targetKeyboard(): Record<string, unknown> {
    return {
      keyboard: [
        [this.btn(this.btnLabel("btn_self"), { style: "primary", emojiKey: "user" })],
        [this.btn(this.btnLabel("btn_cancel"), { style: "danger", emojiKey: "cross" })],
      ],
      resize_keyboard: true,
    };
  }

  adminMenuKeyboard(): Record<string, unknown> {
    return {
      keyboard: [
        [
          this.btn(ADMIN_BTN.CMS, { style: "primary", emojiKey: "memo" }),
          this.btn(ADMIN_BTN.PRICING, { style: "primary", emojiKey: "money" }),
        ],
        [
          this.btn(ADMIN_BTN.PRODUCTS, { emojiKey: "bag" }),
          this.btn(ADMIN_BTN.REFERRAL, { emojiKey: "handshake" }),
        ],
        [
          this.btn(ADMIN_BTN.SETTINGS, { emojiKey: "card" }),
          this.btn(ADMIN_BTN.STATS, { emojiKey: "chart" }),
        ],
        [
          this.btn(ADMIN_BTN.RENT, { style: "primary", emojiKey: "diamond" }),
          this.btn(ADMIN_BTN.BROADCAST, { emojiKey: "megaphone" }),
        ],
        [
          this.btn(ADMIN_BTN.BACKUP, { emojiKey: "inbox" }),
          this.btn(ADMIN_BTN.USER_MENU, { style: "danger", emojiKey: "home" }),
        ],
      ],
      resize_keyboard: true,
    };
  }

  productsKeyboard(products: ProductRecord[]): Record<string, unknown> {
    const rows: Array<Array<Record<string, unknown>>> = [];
    let row: Array<Record<string, unknown>> = [];
    for (const p of products) {
      const emojiKey = productEmojiKey(p.api_code, p.category, p.title);
      row.push(
        this.btn(`${p.title} — ${fmtNum(p.price_uzs)} so‘m`, {
          style: "primary",
          emojiKey,
        })
      );
      if (row.length === 2) {
        rows.push(row);
        row = [];
      }
    }
    if (row.length > 0) rows.push(row);
    rows.push([this.btn(this.btnLabel("btn_cancel"), { style: "danger", emojiKey: "cross" })]);
    return { keyboard: rows, resize_keyboard: true };
  }

  paymentInlineKeyboard(
    orderUid: string,
    cardNumber: string,
    showBalanceBtn: boolean,
    { starsAmount = 0, showTonBtn = false } = {}
  ): Record<string, unknown> {
    const cleanCard = cardNumber.replace(/\s+/g, "");
    const rows: Array<Array<Record<string, unknown>>> = [
      [
        this.inlineBtn("Karta raqamni nusxalash", {
          copy_text: { text: cleanCard },
          style: "primary",
          emojiKey: "card",
        }),
      ],
    ];
    const payRow: Array<Record<string, unknown>> = [];
    if (starsAmount > 0) {
      payRow.push(
        this.inlineBtn(`Stars (${starsAmount} ⭐)`, {
          callback_data: `pay_stars:${orderUid}`,
          style: "primary",
          emojiKey: "star",
        })
      );
    }
    if (showTonBtn) {
      payRow.push(
        this.inlineBtn("TON (Gram)", {
          callback_data: `pay_ton:${orderUid}`,
          style: "primary",
          emojiKey: "diamond",
        })
      );
    }
    if (payRow.length > 0) rows.push(payRow);
    if (showBalanceBtn) {
      rows.push([
        this.inlineBtn("Balansdan to‘lash", {
          callback_data: `pay_balance:${orderUid}`,
          style: "success",
          emojiKey: "money",
        }),
      ]);
    }
    rows.push([
      this.inlineBtn("Bekor qilish", {
        callback_data: `cancel_order:${orderUid}`,
        style: "danger",
        emojiKey: "cross",
      }),
    ]);
    return { inline_keyboard: rows };
  }

  tonPaymentInlineKeyboard(orderUid: string, tonUrl: string): Record<string, unknown> {
    return {
      inline_keyboard: [
        [
          this.inlineBtn("TON Hamyonda to‘lash", {
            url: tonUrl,
            style: "primary",
            emojiKey: "diamond",
          }),
        ],
        [
          this.inlineBtn("To‘lovni avto-tekshirish", {
            callback_data: `verify_ton:${orderUid}`,
            style: "success",
            emojiKey: "refresh",
          }),
        ],
        [
          this.inlineBtn("Orqaga", {
            callback_data: `back_invoice:${orderUid}`,
            emojiKey: "home",
          }),
          this.inlineBtn("Bekor qilish", {
            callback_data: `cancel_order:${orderUid}`,
            style: "danger",
            emojiKey: "cross",
          }),
        ],
      ],
    };
  }

  adminHubInlineKeyboard(): Record<string, unknown> {
    return {
      inline_keyboard: [
        [
          this.inlineBtn("CMS (Matn/Tugma)", {
            callback_data: "adm_nav:cms",
            style: "primary",
            emojiKey: "memo",
          }),
          this.inlineBtn("Tarif & Mahsulotlar", {
            callback_data: "adm_nav:pricing",
            style: "primary",
            emojiKey: "money",
          }),
        ],
        [
          this.inlineBtn("Referal", {
            callback_data: "adm_nav:referral",
            emojiKey: "handshake",
          }),
          this.inlineBtn("To‘lov & Sozlamalar", {
            callback_data: "adm_nav:settings",
            emojiKey: "card",
          }),
        ],
        [
          this.inlineBtn("Statistika & Backup", {
            callback_data: "adm_nav:stats",
            emojiKey: "chart",
          }),
          this.inlineBtn("NFT Ijara Admin", {
            callback_data: "rentadmin_back",
            emojiKey: "diamond",
          }),
        ],
      ],
    };
  }

  fragmentCatalogKeyboard(): Record<string, unknown> {
    return {
      inline_keyboard: [
        [
          this.inlineBtn("Hammasi", { callback_data: "fragment_catalog:all", emojiKey: "sparkle" }),
          this.inlineBtn("Giftlar", { callback_data: "fragment_catalog:gifts", emojiKey: "gift" }),
        ],
        [
          this.inlineBtn("Usernamelar", { callback_data: "fragment_catalog:usernames", emojiKey: "user" }),
          this.inlineBtn("+888 Raqamlar", { callback_data: "fragment_catalog:numbers", emojiKey: "phone" }),
        ],
      ],
    };
  }

  async sendMessage(
    chatId: number | string,
    text: string,
    extra: Record<string, unknown> = {}
  ) {
    return this.bot.safeSendMessage(chatId, text, extra);
  }

  async answerCallback(callbackId: string, text = "", showAlert = false) {
    return this.bot.callApi("answerCallbackQuery", {
      callback_query_id: callbackId,
      ...(text ? { text } : {}),
      ...(showAlert ? { show_alert: true } : {}),
    });
  }

  async editMessageText(
    chatId: number,
    messageId: number,
    text: string,
    replyMarkup: Record<string, unknown> | null = null
  ) {
    return this.bot.safeEditMessageText(chatId, messageId, text, {
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async editReplyMarkup(
    chatId: number,
    messageId: number,
    replyMarkup: Record<string, unknown> | null = null
  ) {
    return this.bot.callApi("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: replyMarkup || { inline_keyboard: [] },
    });
  }

  async handleUpdate(update: Record<string, any>): Promise<void> {
    if (update.pre_checkout_query) {
      await this.handlePreCheckoutQuery(update.pre_checkout_query);
      return;
    }
    if (update.callback_query) {
      await this.handleCallbackQuery(update.callback_query);
      return;
    }
    if (update.message) {
      await this.handleMessage(update.message);
    }
  }

  // ----- Telegram Stars XTR Checkout -----
  async handlePreCheckoutQuery(query: Record<string, any>): Promise<void> {
    const payload = String(query.invoice_payload || "");
    if (!payload.startsWith("order:")) {
      await this.bot.callApi("answerPreCheckoutQuery", {
        pre_checkout_query_id: query.id,
        ok: false,
        error_message: "Noto‘g‘ri to‘lov ma’lumoti.",
      });
      return;
    }
    const orderUid = payload.slice(6);
    const order = this.store.getOrderByUid(orderUid);
    if (!order || order.status !== "pending") {
      await this.bot.callApi("answerPreCheckoutQuery", {
        pre_checkout_query_id: query.id,
        ok: false,
        error_message: "Buyurtma topilmadi yoki allaqachon to‘langan.",
      });
      return;
    }
    await this.bot.callApi("answerPreCheckoutQuery", {
      pre_checkout_query_id: query.id,
      ok: true,
    });
  }

  async handleSuccessfulPayment(message: Record<string, any>): Promise<void> {
    const payment = message.successful_payment;
    const payload = String(payment?.invoice_payload || "");
    if (!payload.startsWith("order:")) return;
    const orderUid = payload.slice(6);
    const order = this.store.getOrderByUid(orderUid);
    if (!order || order.status !== "pending") return;

    const chargeId =
      payment.telegram_payment_charge_id || `xtr_${orderUid}_${Date.now()}`;
    const newStatus = order.order_type === "topup" ? "completed" : "processing";
    const ok = this.store.markOrderPaidExternal(
      orderUid,
      "telegram_stars",
      chargeId,
      newStatus
    );
    if (!ok) return;

    this.clearSession(Number(order.user_id));
    await this.fulfillment.fulfillPaidOrder(order);
  }

  async awardReferralBonus(userId: number, orderAmountUzs: number): Promise<number> {
    if (this.store.getSetting("ref_enabled", "1") !== "1") return 0;
    const user = this.store.getUserById(userId);
    if (!user || !user.referrer_id) return 0;

    let referrerId = Number(user.referrer_id);
    const bonusType = this.store.getSetting("ref_bonus_type", "purchase");
    const bonusAmountSetting = this.store.getIntSetting("ref_bonus_amount", 5);
    if (bonusAmountSetting <= 0) return 0;

    let bonusUzs = 0;
    if (bonusType === "register") {
      const claimedRef = this.store.claimRegisterBonus(userId);
      if (claimedRef !== null) {
        referrerId = claimedRef;
        bonusUzs = bonusAmountSetting;
      }
    } else {
      bonusUzs = Math.round(orderAmountUzs * (bonusAmountSetting / 100));
    }

    if (bonusUzs <= 0) return 0;
    this.store.creditBalance(referrerId, bonusUzs);
    await this.sendMessage(
      referrerId,
      `🎉 <b>Hamkorlik bonusi!</b>\n\n` +
        `Taklif qilgan do‘stingizning buyurtmasi tasdiqlandi.\n` +
        `Hisobingizga <b>${fmtNum(bonusUzs)} so‘m</b> qo‘shildi!`
    ).catch(() => {});
    return bonusUzs;
  }

  async notifyAdminsManualOrder(order: OrderRecord): Promise<void> {
    const text =
      `🎯 <b>Qo‘lda bajarish uchun buyurtma</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(order.order_uid)}</code>\n` +
      `📦 Turi: <b>${escHtml(order.item_title || order.order_type)}</b>\n` +
      `👤 Foydalanuvchi ID: <code>${order.user_id}</code>\n` +
      `🎯 Qabul qiluvchi: <code>${escHtml(order.target)}</code>\n` +
      `⭐ Miqdor: <b>${order.quantity}</b>\n` +
      `💰 Summa: <b>${fmtNum(order.amount_uzs)} so‘m</b>`;
    const kb = {
      inline_keyboard: [
        [{ text: "✅ Bajarildi", callback_data: `mod_complete:${order.order_uid}` }],
      ],
    };
    for (const adminId of this.getAdminIds()) {
      await this.sendMessage(adminId, text, { reply_markup: kb }).catch(() => {});
    }
  }

  async notifyAdminsWebAppReceipt(
    order: OrderRecord,
    fileBuffer: Buffer,
    ext: string,
    isPhoto: boolean,
    uploader: { username?: string | null }
  ): Promise<void> {
    const userLabel = uploader?.username
      ? `@${escHtml(uploader.username)}`
      : `<code>${order.user_id}</code>`;
    const caption =
      `🧾 <b>WebApp’dan yangi to‘lov cheki!</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(order.order_uid)}</code>\n` +
      `👤 Foydalanuvchi: ${userLabel} (<code>${order.user_id}</code>)\n` +
      `📦 Xizmat: <b>${escHtml(order.item_title || order.order_type)}</b>\n` +
      `🎯 Manzil: <code>${escHtml(order.target)}</code>\n` +
      `⭐ Miqdor: <b>${order.quantity}</b>\n` +
      `💰 Summa: <b>${fmtNum(order.amount_uzs)} so‘m</b>`;
    const replyMarkup = {
      inline_keyboard: [
        [
          { text: "✅ Tasdiqlash", callback_data: `mod_approve:${order.order_uid}` },
          { text: "❌ Rad etish", callback_data: `mod_reject:${order.order_uid}` },
        ],
      ],
    };
    const msgMap: Record<string, number> = {};
    for (const adminId of this.getAdminIds()) {
      try {
        const res = await this.bot.sendMediaBuffer(
          adminId,
          fileBuffer,
          `receipt_${order.order_uid}.${ext}`,
          isPhoto,
          caption,
          replyMarkup
        );
        if (res?.ok && res.result?.message_id) {
          msgMap[String(adminId)] = res.result.message_id;
        }
      } catch {
        const res = await this.sendMessage(adminId, caption, {
          reply_markup: replyMarkup,
        }).catch(() => null);
        if (res?.ok && res.result?.message_id) {
          msgMap[String(adminId)] = res.result.message_id;
        }
      }
    }
    this.store.setOrderAdminMessages(order.order_uid, msgMap);
  }

  async notifyAdminsRentalTx(rental: NftRentalRecord): Promise<void> {
    const text =
      `💎 <b>NFT ijara to‘lovi tekshiruvi</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(rental.rental_uid)}</code>\n` +
      `👤 Foydalanuvchi: <code>${rental.user_id}</code>\n` +
      `💎 NFT: <b>${escHtml(rental.nft_title)}</b>\n` +
      `🎯 NFT manzili: <code>${escHtml(rental.nft_address)}</code>\n` +
      `📅 Muddat: <b>${rental.duration_days} kun</b>\n` +
      `🪙 Summa: <b>${formatTon(rental.amount_nano)} TON</b>\n` +
      `🔐 Hamyon: <code>${escHtml(rental.wallet_address)}</code>\n` +
      `📝 Tranzaksiya: <code>${escHtml(rental.payment_tx || "")}</code>`;
    const kb = {
      inline_keyboard: [
        [{ text: "✅ To‘lov tekshirildi", callback_data: `rent_payment_ok:${rental.id}` }],
      ],
    };
    for (const adminId of this.getAdminIds()) {
      await this.sendMessage(adminId, text, { reply_markup: kb }).catch(() => {});
    }
  }

  async notifyAdminsRentalAccountLink(rental: NftRentalRecord): Promise<void> {
    const text =
      `💎 <b>NFT’ni Fragment’da o‘rnatish</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(rental.rental_uid)}</code>\n` +
      `👤 Foydalanuvchi: <code>${rental.user_id}</code>\n` +
      `💎 NFT: <b>${escHtml(rental.nft_title)}</b>\n` +
      `🎯 NFT manzili: <code>${escHtml(rental.nft_address)}</code>\n` +
      `🔑 Account havolasi: <code>${escHtml(rental.account_link || "")}</code>\n` +
      `📅 Muddat: <b>${rental.duration_days} kun</b>`;
    const kb = {
      inline_keyboard: [
        ...(rental.account_link
          ? [
              [
                { text: "📋 tc:// havolasini nusxalash", copy_text: { text: rental.account_link } },
                { text: "🌐 Fragment’ni ochish", url: "https://fragment.com/" },
              ],
            ]
          : []),
        [
          {
            text: "✅ Transferni tekshirdim — ijarani boshlash",
            callback_data: `rent_activate:${rental.id}`,
          },
        ],
      ],
    };
    for (const adminId of this.getAdminIds()) {
      await this.sendMessage(adminId, text, { reply_markup: kb }).catch(() => {});
    }
  }

  async notifyAdminsRentalExpiry(rental: NftRentalRecord): Promise<void> {
    const text =
      `⏰ <b>NFT ijara muddati tugadi!</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(rental.rental_uid)}</code>\n` +
      `👤 Foydalanuvchi: <code>${rental.user_id}</code>\n` +
      `💎 NFT: <b>${escHtml(rental.nft_title)}</b>\n` +
      `🎯 NFT manzili: <code>${escHtml(rental.nft_address)}</code>\n` +
      `Fragment orqali NFT’ni olib tashlab, tugmani bosing:`;
    const kb = {
      inline_keyboard: [
        [{ text: "✅ NFT olib tashlandi", callback_data: `rent_remove_done:${rental.id}` }],
      ],
    };
    for (const adminId of this.getAdminIds()) {
      await this.sendMessage(adminId, text, { reply_markup: kb }).catch(() => {});
    }
    await this.sendMessage(
      Number(rental.user_id),
      `⏰ <b>NFT ijara muddatingiz tugadi</b>\n\n` +
        `💎 NFT: <b>${escHtml(rental.nft_title)}</b>\n` +
        `Admin NFT’ni akkountingizdan yechib olgach ijara yakunlanadi.`
    ).catch(() => {});
  }

  async syncAdminModerationCaptions(order: OrderRecord, footerHtml: string): Promise<void> {
    let msgMap: Record<string, number> = {};
    try {
      if (order.admin_messages_json) {
        msgMap = JSON.parse(order.admin_messages_json);
      }
    } catch {
      msgMap = {};
    }
    const baseText =
      `🧾 <b>Buyurtma #<code>${escHtml(order.order_uid)}</code></b>\n` +
      `📦 Xizmat: <b>${escHtml(order.item_title || order.order_type)}</b>\n` +
      `💰 Summa: <b>${fmtNum(order.amount_uzs)} so‘m</b>\n\n` +
      footerHtml;

    for (const [adminIdStr, messageId] of Object.entries(msgMap)) {
      const adminId = Number(adminIdStr);
      if (!adminId || !messageId) continue;
      await this.bot
        .callApi("editMessageCaption", {
          chat_id: adminId,
          message_id: Number(messageId),
          parse_mode: "HTML",
          caption: baseText,
          reply_markup: { inline_keyboard: [] },
        })
        .catch(() =>
          this.editReplyMarkup(adminId, Number(messageId), { inline_keyboard: [] })
        );
    }
  }

  // ----- Main Message Router -----
  async handleMessage(msg: Record<string, any>): Promise<void> {
    if (!msg.chat || typeof msg.chat.id !== "number") return;
    if (msg.chat.type && msg.chat.type !== "private") return;

    const chatId = msg.chat.id;
    const from = msg.from || {};
    const userId = Number(from.id || chatId);
    const fullName =
      [from.first_name, from.last_name].filter(Boolean).join(" ").trim() ||
      from.username ||
      `User ${userId}`;
    const username = from.username ? String(from.username).replace(/^@+/, "") : null;

    if (msg.successful_payment) {
      await this.handleSuccessfulPayment(msg);
      return;
    }

    const { user } = this.store.getOrCreateUser(
      userId,
      username,
      fullName,
      0,
      null
    );

    if (msg.web_app_data?.data) {
      await this.handleWebAppData(chatId, userId, String(msg.web_app_data.data));
      return;
    }

    const text = String(msg.text || "").trim();
    const parts = text.split(/\s+/);
    const rawCmd = (parts[0] || "").toLowerCase().split("@")[0];
    const startArg = (parts[1] || "").trim();

    if (rawCmd === "/start" && /^ref_\d+$/i.test(startArg)) {
      const referrerId = Number(startArg.slice(4));
      this.store.getOrCreateUser(userId, username, fullName, 0, referrerId);
    }

    if (rawCmd === "/start") {
      this.clearSession(userId);
      await this.sendWelcome(chatId, fullName, startArg);
      return;
    }

    if (rawCmd === "/shop" || rawCmd === "/app") {
      this.clearSession(userId);
      const url = this.bot.buildViewUrl();
      if (!url) {
        await this.sendMessage(
          chatId,
          "⚠️ <code>WEBAPP_URL</code> sozlanmagan. Hozircha bot menyusidan foydalaning:",
          { reply_markup: this.mainMenuKeyboard() }
        );
      } else {
        await this.sendMessage(
          chatId,
          `🛍 <b>FStars Market Mini App</b>\n\nStars, Premium, SMM, Giftlar va NFT ijarasini ilova orqali boshqaring:`,
          {
            reply_markup: {
              inline_keyboard: [[{ text: "🛍 Market’ni ochish", web_app: { url } }]],
            },
          }
        );
      }
      return;
    }

    if (rawCmd === "/stars") {
      await this.startPostStarsFlow(chatId, userId);
      return;
    }
    if (rawCmd === "/premium") {
      await this.startCatalogFlow(chatId, userId, "premium");
      return;
    }
    if (rawCmd === "/gifts") {
      await this.startCatalogFlow(chatId, userId, "gift");
      return;
    }
    if (rawCmd === "/smm") {
      await this.startCatalogFlow(chatId, userId, "smm");
      return;
    }
    if (rawCmd === "/rent") {
      await this.startRentFlow(chatId, userId);
      return;
    }
    if (rawCmd === "/nft") {
      const nftUrl = this.bot.buildViewUrl("nft");
      await this.sendMessage(
        chatId,
        `${ce("cart")} <b>NFT Gift sotuvi</b>\nFragment va Apilarim kolleksiyalarini Market ilovasida ko‘ring:`,
        nftUrl
          ? {
              reply_markup: {
                inline_keyboard: [
                  [
                    this.inlineBtn("NFT Sotuvni ochish", {
                      web_app: { url: nftUrl },
                      style: "primary",
                      emojiKey: "cart",
                    }),
                  ],
                ],
              },
            }
          : { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    if (rawCmd === "/fragment") {
      const fragmentText = await this.renderFragmentCatalogText("all");
      await this.sendMessage(chatId, fragmentText, {
        disable_web_page_preview: true,
        reply_markup: this.fragmentCatalogKeyboard(),
      });
      return;
    }
    if (rawCmd === "/orders") {
      await this.sendOrders(chatId, userId);
      return;
    }
    if (rawCmd === "/top") {
      await this.sendTopSpenders(chatId);
      return;
    }
    if (rawCmd === "/ref") {
      await this.sendReferral(chatId, user);
      return;
    }
    if (rawCmd === "/design") {
      const designUrl = this.bot.buildViewUrl("design");
      await this.sendMessage(
        chatId,
        "🎨 WebApp ko‘rinishini sozlash uchun Kabinet yoki Admin panelidan foydalaning.",
        designUrl
          ? {
              reply_markup: {
                inline_keyboard: [[{ text: "🛍 Market’ni ochish", web_app: { url: designUrl } }]],
              },
            }
          : { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    if (rawCmd === "/help") {
      const support = this.store.getSetting("support_username", "@admin");
      await this.sendMessage(
        chatId,
        `${ce("question")} <b>Yordam va Qo‘llanma</b>\n\n` +
          `• /start — Asosiy menyu\n` +
          `• /shop — Market WebApp ilovasi\n` +
          `• /stars — Post Stars & Hisobga Stars\n` +
          `• /premium — Telegram Premium\n` +
          `• /smm — SMM va Kanal xizmatlari\n` +
          `• /gifts — Giftlar katalogi\n` +
          `• /rent — NFT Gift ijarasi\n` +
          `• /fragment — Fragment NFT katalogi\n` +
          `• /orders — Buyurtmalar tarixi\n\n` +
          `${ce("speech")} Aloqa: ${escHtml(support)}`,
        { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    if (rawCmd === "/ad" && this.isAdmin(userId)) {
      this.clearSession(userId);
      await this.sendMessage(
        chatId,
        `${ce("laptop")} <b>Admin boshqaruv paneli</b>\n\nKerakli bo‘limni tanlang:`,
        { reply_markup: this.adminHubInlineKeyboard() }
      );
      await this.sendMessage(chatId, `${ce("home")} Tezkor admin menyusi:`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (rawCmd === "/backup" && this.isAdmin(userId)) {
      await this.sendDatabaseBackup(chatId, userId);
      return;
    }

    // Cancel handling
    if (text === this.btnLabel("btn_cancel") || text === "❌ Bekor qilish") {
      const cur = this.getSession(userId);
      if (cur.data?.order_uid) {
        this.store.cancelPendingOrder(String(cur.data.order_uid), userId);
      }
      this.clearSession(userId);
      await this.sendMessage(chatId, "❌ Amal bekor qilindi.", {
        reply_markup: this.isAdmin(userId) && cur.state?.startsWith("admin:")
          ? this.adminMenuKeyboard()
          : this.mainMenuKeyboard(),
      });
      return;
    }

    // Top-level User Menu Buttons
    if (text === this.btnLabel("btn_gift")) {
      await this.startCatalogFlow(chatId, userId, "gift");
      return;
    }
    if (text === this.btnLabel("btn_premium")) {
      await this.startCatalogFlow(chatId, userId, "premium");
      return;
    }
    if (text === this.btnLabel("btn_stars_account")) {
      await this.startCatalogFlow(chatId, userId, "stars");
      return;
    }
    if (text === this.btnLabel("btn_smm")) {
      await this.startCatalogFlow(chatId, userId, "smm");
      return;
    }
    if (text === this.btnLabel("btn_post_stars")) {
      await this.startPostStarsFlow(chatId, userId);
      return;
    }
    if (text === this.btnLabel("btn_topup")) {
      this.setSession(userId, "topup:waiting_amount", {});
      await this.sendMessage(chatId, this.store.getText("topup_ask_amount"), {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (text === this.btnLabel("btn_nft_rent")) {
      await this.startRentFlow(chatId, userId);
      return;
    }
    if (text === this.btnLabel("btn_cabinet")) {
      await this.sendCabinet(chatId, user);
      return;
    }
    if (text === this.btnLabel("btn_orders")) {
      await this.sendOrders(chatId, userId);
      return;
    }
    if (text === this.btnLabel("btn_top")) {
      await this.sendTopSpenders(chatId);
      return;
    }
    if (text === this.btnLabel("btn_referral")) {
      await this.sendReferral(chatId, user);
      return;
    }

    // Admin Keyboard Buttons
    if (this.isAdmin(userId)) {
      if (text === ADMIN_BTN.USER_MENU) {
        this.clearSession(userId);
        await this.sendMessage(chatId, "🏠 Foydalanuvchi menyusi:", {
          reply_markup: this.mainMenuKeyboard(),
        });
        return;
      }
      if (text === ADMIN_BTN.STATS) {
        await this.sendAdminStats(chatId);
        return;
      }
      if (text === ADMIN_BTN.PRICING) {
        await this.sendAdminPricing(chatId);
        return;
      }
      if (text === ADMIN_BTN.PRODUCTS) {
        await this.sendAdminProducts(chatId);
        return;
      }
      if (text === ADMIN_BTN.REFERRAL) {
        await this.sendAdminReferral(chatId);
        return;
      }
      if (text === ADMIN_BTN.SETTINGS) {
        await this.sendAdminSettings(chatId);
        return;
      }
      if (text === ADMIN_BTN.CMS) {
        await this.sendAdminCmsList(chatId);
        return;
      }
      if (text === ADMIN_BTN.RENT) {
        await this.sendAdminRentPanel(chatId);
        return;
      }
      if (text === ADMIN_BTN.BROADCAST) {
        this.setSession(userId, "admin:broadcast", {});
        await this.sendMessage(
          chatId,
          "📢 Barcha foydalanuvchilarga yuboriladigan xabarni (HTML) kiriting:",
          { reply_markup: this.cancelKeyboard() }
        );
        return;
      }
      if (text === ADMIN_BTN.BACKUP) {
        await this.sendDatabaseBackup(chatId, userId);
        return;
      }
    }

    // Active FSM Session Flows
    const session = this.getSession(userId);
    if (session.state) {
      if (this.isAdmin(userId) && session.state === "admin:broadcast") {
        await this.executeMediaBroadcast(msg, chatId, userId);
        return;
      }
      await this.handleSessionMessage(msg, chatId, userId, user, text, session);
      return;
    }

    // Idle Receipt Upload (fstars receipt_handlers.py parity)
    if (Array.isArray(msg.photo) || msg.document) {
      const latestPending = this.store.getLatestPendingOrder(userId);
      if (latestPending) {
        await this.handleChatReceipt(msg, chatId, userId, latestPending.order_uid);
        return;
      }
    }

    // Resume pending NFT rental input after server restart (fstars RentalInputFilter parity)
    if (text) {
      const pendingRental = this.store.getUserPendingRental(userId);
      if (pendingRental) {
        if (pendingRental.status === "awaiting_payment" && isValidTxReference(text)) {
          if (this.store.submitRentalPaymentTx(pendingRental.id, userId, text)) {
            const updated = this.store.getRental(pendingRental.id);
            if (updated) await this.notifyAdminsRentalTx(updated);
            await this.sendMessage(
              chatId,
              `${ce("check")} Tranzaksiya yuborildi! Admin tasdiqlaganidan so‘ng <code>tc://</code> havolasini so‘raymiz.`,
              { reply_markup: this.mainMenuKeyboard() }
            );
            return;
          }
        } else if (pendingRental.status === "awaiting_account_link" && isValidTcLink(text)) {
          if (this.store.submitRentalAccountLink(pendingRental.id, userId, text)) {
            const updated = this.store.getRental(pendingRental.id);
            if (updated) await this.notifyAdminsRentalAccountLink(updated);
            await this.sendMessage(
              chatId,
              `${ce("check")} Account havolasi adminga yuborildi! Fragment’da o‘rnatilgach xabar beramiz.`,
              { reply_markup: this.mainMenuKeyboard() }
            );
            return;
          }
        }
      }
    }

    await this.sendMessage(chatId, "👇 Menyudan kerakli bo‘limni tanlang:", {
      reply_markup: this.mainMenuKeyboard(),
    });
  }

  private async handleWebAppData(
    chatId: number,
    userId: number,
    rawData: string
  ): Promise<void> {
    let payload: Record<string, any> | null = null;
    try {
      payload = JSON.parse(rawData);
    } catch {
      payload = null;
    }
    if (payload && payload.action === "rent") {
      const rawId = String(payload.id || "").replace("rent:", "");
      const nftId = Number(rawId);
      const nft = Number.isInteger(nftId) ? this.store.getNft(nftId) : null;
      if (!nft || !nft.is_active) {
        await this.sendMessage(chatId, `${ce("warning")} Bu NFT hozir ijarada mavjud emas.`);
        return;
      }
      if (!this.getTonWallet()) {
        await this.sendMessage(chatId, `${ce("warning")} Ijara to‘lov hamyoni sozlanmagan.`);
        return;
      }
      this.setSession(userId, "rent:waiting_days", { nft_id: nftId });
      await this.sendMessage(
        chatId,
        `${ce("diamond")} <b>${escHtml(nft.title)}</b>\n` +
          `${ce("coin")} Kunlik narx: <b>${formatTon(nft.daily_price_nano)} TON</b>\n\n` +
          `Ijara muddatini kunlarda kiriting (1–365):`,
        { reply_markup: this.cancelKeyboard() }
      );
      return;
    }
    await this.sendMessage(chatId, `${ce("check")} WebApp ma’lumoti qabul qilindi.`, {
      reply_markup: this.mainMenuKeyboard(),
    });
  }

  private async renderFragmentCatalogText(category: string): Promise<string> {
    if (!this.fragmentService) {
      return `${ce("diamond")} <b>Fragment NFT Katalog</b>\nXizmat vaqtincha mavjud emas.`;
    }
    const data = await this.fragmentService.queryItems({
      category,
      limit: 10,
      offset: 0,
    });
    const catTitles: Record<string, string> = {
      all: "Barcha kategoriyalar",
      gifts: "🎁 Collectible Giftlar",
      usernames: "👤 Telegram Usernamelar",
      numbers: "📱 Anonymous +888 Raqamlar",
    };
    const lines = [
      `${ce("diamond")} <b>Fragment Sotuvdagi NFTlar — ${catTitles[category] || escHtml(category)}</b>\n`,
      `${ce("gift")} Giftlar: <b>${data.counts.gifts}</b> | ${ce("user")} Usernamelar: <b>${data.counts.usernames}</b> | ${ce("phone")} +888: <b>${data.counts.numbers}</b>\n`,
    ];
    for (const item of data.items.slice(0, 10)) {
      lines.push(
        `• <a href="${escHtml(item.url)}">${escHtml(item.title)}</a> — <b>${escHtml(item.price_label)}</b>`
      );
    }
    return lines.join("\n");
  }

  private async executeMediaBroadcast(
    msg: Record<string, any>,
    chatId: number,
    userId: number
  ): Promise<void> {
    this.clearSession(userId);
    const userIds = this.store.getAllUserIds();
    const statusRes = await this.sendMessage(
      chatId,
      `${ce("hourglass")} Rassilka boshlandi (${userIds.length} ta foydalanuvchi)...`,
      { reply_markup: this.adminMenuKeyboard() }
    );
    let sent = 0;
    let failed = 0;
    for (const uid of userIds) {
      let ok = false;
      const copyRes = await this.bot
        .callApi("copyMessage", {
          chat_id: uid,
          from_chat_id: chatId,
          message_id: msg.message_id,
        })
        .catch(() => null);
      if (copyRes?.ok) {
        ok = true;
      } else if (
        copyRes &&
        typeof (copyRes as any).parameters?.retry_after === "number"
      ) {
        const waitMs = (Number((copyRes as any).parameters.retry_after) + 0.5) * 1000;
        await new Promise((r) => setTimeout(r, waitMs));
        const retryRes = await this.bot
          .callApi("copyMessage", {
            chat_id: uid,
            from_chat_id: chatId,
            message_id: msg.message_id,
          })
          .catch(() => null);
        ok = Boolean(retryRes?.ok);
      }
      if (ok) sent++;
      else failed++;
      await new Promise((r) => setTimeout(r, 50));
    }
    this.store.logAudit(userId, "broadcast", `sent=${sent},failed=${failed}`);
    const summaryText =
      `${ce("check")} <b>Rassilka yakunlandi!</b>\n\n` +
      `${ce("outbox")} Yuborildi: <b>${sent}</b>\n` +
      `${ce("cross")} Yuborilmadi: <b>${failed}</b>`;
    if (statusRes?.ok && statusRes.result?.message_id) {
      await this.editMessageText(chatId, statusRes.result.message_id, summaryText).catch(() =>
        this.sendMessage(chatId, summaryText, { reply_markup: this.adminMenuKeyboard() })
      );
    } else {
      await this.sendMessage(chatId, summaryText, { reply_markup: this.adminMenuKeyboard() });
    }
  }

  private async sendWelcome(chatId: number, fullName: string, startArg: string): Promise<void> {
    const cleanView = VALID_VIEWS.has(String(startArg || "").toLowerCase())
      ? String(startArg).toLowerCase()
      : "";
    const starPrice = this.store.getIntSetting("post_star_price_uzs", 250);
    const minStars = this.store.getIntSetting("min_post_stars", 1);
    const webappUrl = this.bot.buildViewUrl(cleanView);
    const welcomeText = this.store.getText("welcome_message", {
      full_name: escHtml(fullName),
      star_price: fmtNum(starPrice),
      min_stars: minStars,
    });

    if (webappUrl) {
      await this.sendMessage(chatId, welcomeText, {
        message_effect_id: EFFECT_CELEBRATION,
        reply_markup: {
          inline_keyboard: [
            [
              this.inlineBtn("Market’ni ochish", {
                web_app: { url: webappUrl },
                style: "primary",
                emojiKey: "rocket",
              }),
            ],
            [
              this.inlineBtn("Stars", { web_app: { url: this.bot.buildViewUrl("stars") }, emojiKey: "star" }),
              this.inlineBtn("Premium & SMM", { web_app: { url: this.bot.buildViewUrl("premium") }, emojiKey: "diamond" }),
            ],
            [
              this.inlineBtn("Giftlar", { web_app: { url: this.bot.buildViewUrl("gifts") }, emojiKey: "gift" }),
              this.inlineBtn("NFT Ijara", { web_app: { url: this.bot.buildViewUrl("rent") }, emojiKey: "diamond" }),
            ],
            [
              this.inlineBtn("NFT Sotuv", { web_app: { url: this.bot.buildViewUrl("nft") }, emojiKey: "cart" }),
              this.inlineBtn("Kabinet", { web_app: { url: this.bot.buildViewUrl("orders") }, emojiKey: "user" }),
            ],
            [
              this.inlineBtn("Fragment NFT Katalog", {
                callback_data: "fragment_catalog:all",
                style: "success",
                emojiKey: "diamond",
              }),
            ],
          ],
        },
      });
    } else {
      await this.sendMessage(chatId, welcomeText, {
        message_effect_id: EFFECT_CELEBRATION,
      });
    }

    await this.sendMessage(chatId, `${ce("home")} Menyudan kerakli bo‘limni tanlang:`, {
      reply_markup: this.mainMenuKeyboard(),
    });
  }

  private async sendCabinet(chatId: number, user: UserRecord): Promise<void> {
    const pending = this.store.countUserPendingOrders(user.user_id);
    const activeRentals = this.store.countUserActiveRentals(user.user_id);
    const support = this.store.getSetting("support_username", "@admin");
    const ordersUrl = this.bot.buildViewUrl("orders");
    const text =
      `${ce("user")} <b>Shaxsiy kabinet</b>\n\n` +
      `${ce("card")} ID: <code>${user.user_id}</code>\n` +
      `${ce("money")} Balans: <b>${fmtNum(user.balance)} so‘m</b>\n` +
      `${ce("chart")} Jami xaridlar: <b>${fmtNum(user.total_spent)} so‘m</b>\n` +
      `${ce("users")} Taklif qilinganlar: <b>${user.referrals_count || 0} ta</b>\n` +
      `${ce("hourglass")} Jarayondagi buyurtmalar: <b>${pending} ta</b>\n` +
      `${ce("diamond")} Faol NFT ijaralar: <b>${activeRentals} ta</b>\n` +
      `${ce("speech")} Yordam: ${escHtml(support)}`;
    await this.sendMessage(
      chatId,
      text,
      ordersUrl
        ? {
            reply_markup: {
              inline_keyboard: [
                [
                  this.inlineBtn("Kabinetni Market’da ochish", {
                    web_app: { url: ordersUrl },
                    style: "primary",
                    emojiKey: "user",
                  }),
                ],
              ],
            },
          }
        : { reply_markup: this.mainMenuKeyboard() }
    );
  }

  private async sendOrders(chatId: number, userId: number): Promise<void> {
    const orders = this.store.getUserOrders(userId, 15);
    const ordersUrl = this.bot.buildViewUrl("orders");
    if (!orders.length) {
      await this.sendMessage(
        chatId,
        "📦 Sizda hozircha buyurtmalar mavjud emas.",
        ordersUrl
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🛍 Do‘konni ochish", web_app: { url: this.bot.buildViewUrl() } }],
                ],
              },
            }
          : { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    const statusLabels: Record<string, string> = {
      pending: "⏳ Kutilmoqda",
      processing: "⚡ Jarayonda",
      completed: "✅ Bajarildi",
      partial: "⚠️ Qisman",
      rejected: "❌ Rad etildi",
      api_failed: "❗️ Xatolik",
      review: "🔍 Tekshiruvda",
      cancelled: "🚫 Bekor qilindi",
    };
    const lines = ["📦 <b>Oxirgi buyurtmalaringiz:</b>\n"];
    for (const o of orders) {
      const st = statusLabels[o.status] || escHtml(o.status);
      lines.push(
        `• <code>${escHtml(o.order_uid)}</code> | ${escHtml(o.item_title || o.order_type)} | <b>${fmtNum(o.amount_uzs)} so‘m</b> | ${st}`
      );
    }
    await this.sendMessage(
      chatId,
      lines.join("\n"),
      ordersUrl
        ? {
            reply_markup: {
              inline_keyboard: [
                [{ text: "📱 Market’da ko‘rish", web_app: { url: ordersUrl } }],
              ],
            },
          }
        : { reply_markup: this.mainMenuKeyboard() }
    );
  }

  private async sendTopSpenders(chatId: number): Promise<void> {
    const top = this.store.getTopSpenders(10);
    if (!top.length) {
      await this.sendMessage(chatId, "🏆 Hozircha reyting bo‘sh.", {
        reply_markup: this.mainMenuKeyboard(),
      });
      return;
    }
    const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
    const lines = ["🏆 <b>Eng faol xaridorlar (Top-10):</b>\n"];
    top.forEach((u, idx) => {
      const rank = idx + 1;
      const prefix = medals[rank] || `${rank}.`;
      lines.push(`${prefix} <b>${escHtml(u.full_name || `User ${u.user_id}`)}</b> — ${fmtNum(u.total_spent)} so‘m`);
    });
    await this.sendMessage(chatId, lines.join("\n"), {
      reply_markup: this.mainMenuKeyboard(),
    });
  }

  private async sendReferral(chatId: number, user: UserRecord): Promise<void> {
    if (this.store.getSetting("ref_enabled", "1") !== "1") {
      await this.sendMessage(chatId, "🤝 Hamkorlik dasturi hozircha faol emas.", {
        reply_markup: this.mainMenuKeyboard(),
      });
      return;
    }
    const botUsername = this.bot.botInfo?.username || "";
    const refLink = botUsername
      ? `https://t.me/${botUsername}?start=ref_${user.user_id}`
      : "";
    const bonusType = this.store.getSetting("ref_bonus_type", "purchase");
    const bonusAmount = this.store.getIntSetting("ref_bonus_amount", 5);
    const bonusDesc =
      bonusType === "purchase"
        ? `har bir xariddan <b>${bonusAmount}%</b>`
        : `har bir taklif uchun <b>${fmtNum(bonusAmount)} so‘m</b>`;
    const text =
      `🤝 <b>Hamkorlik (Referal) dasturi</b>\n\n` +
      `Do‘stlaringizni taklif qiling va ${bonusDesc} bonus oling!\n\n` +
      `👥 Taklif qilinganlar: <b>${user.referrals_count || 0} ta</b>\n` +
      (refLink ? `🔗 Sizning havolangiz:\n<code>${escHtml(refLink)}</code>` : "");
    const inlineRows: Array<Array<Record<string, unknown>>> = [];
    if (refLink) {
      inlineRows.push([
        { text: "📋 Havolani nusxalash", copy_text: { text: refLink } },
        {
          text: "📤 Ulashish",
          url: `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${encodeURIComponent("FStars Market — Telegram Stars, Premium, SMM va NFT!")}`,
        },
      ]);
    }
    await this.sendMessage(chatId, text, {
      reply_markup:
        inlineRows.length > 0 ? { inline_keyboard: inlineRows } : this.mainMenuKeyboard(),
    });
  }

  // ----- Flows -----
  async startCatalogFlow(
    chatId: number,
    userId: number,
    category: ProductCategory
  ): Promise<void> {
    const products = this.store
      .getActiveCatalog()
      .filter((p) => p.category === category);
    if (!products.length) {
      await this.sendMessage(
        chatId,
        "⚠️ Hozircha ushbu bo‘limda faol mahsulotlar mavjud emas.",
        { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    const textKeys: Record<ProductCategory, string> = {
      gift: "catalog_choose_gift",
      premium: "catalog_choose_premium",
      stars: "catalog_choose_stars",
      smm: "catalog_choose_smm",
    };
    this.setSession(userId, "catalog:choosing_product", { category });
    await this.sendMessage(chatId, this.store.getText(textKeys[category]), {
      reply_markup: this.productsKeyboard(products),
    });
  }

  async startPostStarsFlow(chatId: number, userId: number): Promise<void> {
    const price = this.store.getIntSetting("post_star_price_uzs", 250);
    const minStars = this.store.getIntSetting("min_post_stars", 1);
    this.setSession(userId, "post_stars:waiting_link", {});
    await this.sendMessage(
      chatId,
      this.store.getText("post_stars_ask_link", {
        price: fmtNum(price),
        min_stars: minStars,
      }),
      { reply_markup: this.cancelKeyboard() }
    );
  }

  async startRentFlow(chatId: number, userId: number): Promise<void> {
    const nfts = this.store.getNfts(true);
    const rentUrl = this.bot.buildViewUrl("rent");
    const pending = this.store.getUserPendingRental(userId);
    if (pending) {
      await this.sendMessage(
        chatId,
        `🎭 Sizda yakunlanmagan ijara mavjud: <code>${escHtml(pending.rental_uid)}</code> (<b>${escHtml(pending.nft_title)}</b>)\n` +
          `Holat: <b>${escHtml(pending.status)}</b>`,
        rentUrl
          ? {
              reply_markup: {
                inline_keyboard: [[{ text: "🎭 Ijarani davom ettirish", web_app: { url: rentUrl } }]],
              },
            }
          : { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    if (!nfts.length) {
      await this.sendMessage(
        chatId,
        "🎭 Hozircha qo‘lda ijara inventari bo‘sh. Avtomatik NFT ijarasini Market’da ko‘ring:",
        rentUrl
          ? {
              reply_markup: {
                inline_keyboard: [[{ text: "🎭 Market NFT Ijara", web_app: { url: rentUrl } }]],
              },
            }
          : { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }
    const inlineRows: Array<Array<Record<string, unknown>>> = nfts.map((n) => [
      {
        text: `${n.title} — ${formatTon(n.daily_price_nano)} TON/kun`,
        callback_data: `rent_pick:${n.id}`,
      },
    ]);
    if (rentUrl) {
      inlineRows.push([{ text: "🛍 Market’da ochish", web_app: { url: rentUrl } }]);
    }
    await this.sendMessage(
      chatId,
      "🎭 <b>NFT Gift ijarasi</b>\nIjaraga olmoqchi bo‘lgan NFT’ni tanlang:",
      { reply_markup: { inline_keyboard: inlineRows } }
    );
  }

  private async sendOrderPaymentInvoice(
    chatId: number,
    user: UserRecord,
    order: OrderRecord
  ): Promise<void> {
    const cardNumber = this.store.getSetting("card_number", "8600 0000 0000 0000");
    const cardHolder = this.store.getSetting("card_holder", "Admin Name");
    const starsRate = this.store.getIntSetting("stars_uzs_rate", 250);
    const tonRate = this.store.getIntSetting("ton_uzs_rate", 35000);
    const tonWallet = this.getTonWallet();
    const showBalanceBtn =
      order.order_type !== "topup" && Number(user.balance) >= Number(order.amount_uzs);
    const starsAmount = uzsToStars(order.amount_uzs, starsRate);
    const tonAmt = tonWallet ? formatTon(uzsToNanoTon(order.amount_uzs, tonRate)) : null;

    const text =
      `🧾 <b>Buyurtma yaratildi:</b> <code>${escHtml(order.order_uid)}</code>\n` +
      `📦 <b>Xizmat:</b> ${escHtml(order.item_title || order.order_type)}\n` +
      `🎯 <b>Manzil:</b> <code>${escHtml(order.target)}</code>\n` +
      `💰 <b>Summa:</b> <b>${fmtNum(order.amount_uzs)} so‘m</b>\n` +
      (tonAmt ? `💎 <b>TON:</b> <b>${tonAmt} TON</b>\n` : "") +
      `\n💳 <b>Karta:</b> <code>${escHtml(cardNumber)}</code>\n` +
      `👤 <b>Egasi:</b> ${escHtml(cardHolder)}\n\n` +
      `To‘lov usulini tanlang yoki P2P chekini (rasm/PDF) shu yerga yuboring:`;

    await this.sendMessage(chatId, text, {
      reply_markup: this.paymentInlineKeyboard(order.order_uid, cardNumber, showBalanceBtn, {
        starsAmount,
        showTonBtn: Boolean(tonWallet),
      }),
    });
  }

  private async handleSessionMessage(
    msg: Record<string, any>,
    chatId: number,
    userId: number,
    user: UserRecord,
    text: string,
    session: SessionState
  ): Promise<void> {
    // Receipt upload waiting
    if (session.state === "order:waiting_receipt") {
      await this.handleChatReceipt(msg, chatId, userId, String(session.data.order_uid || ""));
      return;
    }

    // Post Stars
    if (session.state === "post_stars:waiting_link") {
      try {
        validatePostStarsInput(text, this.store.getIntSetting("min_post_stars", 1), 1);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const price = this.store.getIntSetting("post_star_price_uzs", 250);
      const minStars = this.store.getIntSetting("min_post_stars", 1);
      this.setSession(userId, "post_stars:waiting_amount", { link: text });
      await this.sendMessage(
        chatId,
        this.store.getText("post_stars_ask_amount", {
          price: fmtNum(price),
          min_stars: minStars,
        }),
        { reply_markup: this.cancelKeyboard() }
      );
      return;
    }

    if (session.state === "post_stars:waiting_amount") {
      const minStars = this.store.getIntSetting("min_post_stars", 1);
      const unitPrice = this.store.getIntSetting("post_star_price_uzs", 250);
      let link: string;
      let qty: number;
      try {
        [link, qty] = validatePostStarsInput(session.data.link, text, minStars);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const amountUzs = qty * unitPrice;
      const orderUid = SqliteStore.generateOrderUid();
      const order = this.store.createOrder({
        order_uid: orderUid,
        user_id: userId,
        order_type: "post_stars",
        target: link,
        quantity: qty,
        amount_uzs: amountUzs,
        payment_method: "p2p_card",
        status: "pending",
        item_title: `${qty} ta Post Stars`,
      });
      this.setSession(userId, "order:waiting_receipt", { order_uid: orderUid });
      await this.sendOrderPaymentInvoice(chatId, user, order);
      return;
    }

    // Catalog
    if (session.state === "catalog:choosing_product") {
      const cat = session.data.category as ProductCategory;
      const products = this.store.getActiveCatalog().filter((p) => p.category === cat);
      const chosen = products.find(
        (p) => `${p.title} — ${fmtNum(p.price_uzs)} so‘m` === text || p.title === text
      );
      if (!chosen) {
        await this.sendMessage(chatId, "⚠️ Iltimos, tugmalardan birini tanlang.");
        return;
      }
      this.setSession(userId, "catalog:waiting_target", {
        category: cat,
        product: chosen,
      });
      await this.sendMessage(
        chatId,
        this.store.getText("catalog_ask_target", {
          title: escHtml(chosen.title),
          price: fmtNum(chosen.price_uzs),
        }),
        { reply_markup: this.targetKeyboard() }
      );
      return;
    }

    if (session.state === "catalog:waiting_target") {
      const cat = session.data.category as ProductCategory;
      const product = session.data.product as ProductRecord;
      const rawTarget = text === this.btnLabel("btn_self") ? "self" : text;
      let cleanTarget: string;
      try {
        cleanTarget = validateCatalogTarget(cat, rawTarget, userId, user.username);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const orderUid = SqliteStore.generateOrderUid();
      const order = this.store.createOrder({
        order_uid: orderUid,
        user_id: userId,
        order_type: cat,
        target: cleanTarget,
        quantity: 1,
        amount_uzs: Number(product.price_uzs),
        payment_method: "p2p_card",
        status: "pending",
        item_title: product.title,
      });
      this.setSession(userId, "order:waiting_receipt", { order_uid: orderUid });
      await this.sendOrderPaymentInvoice(chatId, user, order);
      return;
    }

    // Top-up
    if (session.state === "topup:waiting_amount") {
      let amountUzs: number;
      try {
        amountUzs = validateTopupAmount(text);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const orderUid = SqliteStore.generateOrderUid();
      const order = this.store.createOrder({
        order_uid: orderUid,
        user_id: userId,
        order_type: "topup",
        target: "balance",
        quantity: 1,
        amount_uzs: amountUzs,
        payment_method: "p2p_card",
        status: "pending",
        item_title: "Hisobni to‘ldirish",
      });
      this.setSession(userId, "order:waiting_receipt", { order_uid: orderUid });
      await this.sendOrderPaymentInvoice(chatId, user, order);
      return;
    }

    // Manual Rental Flows
    if (session.state === "rent:waiting_days") {
      let days: number;
      try {
        days = parsePositiveInt(text, "Ijara muddati (kun)", 1, 365);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const nftId = Number(session.data.nft_id);
      const nft = this.store.getNft(nftId);
      const wallet = this.getTonWallet();
      if (!nft || !nft.is_active || !wallet) {
        this.clearSession(userId);
        await this.sendMessage(
          chatId,
          "⚠️ NFT mavjud emas yoki TON hamyoni sozlanmagan.",
          { reply_markup: this.mainMenuKeyboard() }
        );
        return;
      }
      const amountNano = Number(nft.daily_price_nano) * days;
      const rental = this.store.createRental({
        rental_uid: SqliteStore.generateOrderUid(),
        user_id: userId,
        nft_id: nftId,
        duration_days: days,
        amount_nano: amountNano,
        wallet_address: wallet,
      });
      if (!rental) {
        this.clearSession(userId);
        await this.sendMessage(
          chatId,
          "⚠️ Bu NFT band qilingan yoki sizda yakunlanmagan ijara mavjud.",
          { reply_markup: this.mainMenuKeyboard() }
        );
        return;
      }
      this.setSession(userId, "rent:waiting_tx", { rental_id: rental.id });
      const tonUrl = buildTonTransferLink(wallet, amountNano, rental.rental_uid);
      await this.sendMessage(
        chatId,
        `💎 <b>NFT ijara buyurtmasi yaratildi!</b>\n\n` +
          `🆔 Buyurtma: <code>${escHtml(rental.rental_uid)}</code>\n` +
          `🎭 NFT: <b>${escHtml(rental.nft_title)}</b>\n` +
          `📅 Muddat: <b>${days} kun</b>\n` +
          `🪙 Summa: <b>${formatTon(amountNano)} TON</b>\n` +
          `🔐 Hamyon: <code>${escHtml(wallet)}</code>\n` +
          `💬 Izoh (Memo): <code>${escHtml(rental.rental_uid)}</code>\n\n` +
          `To‘lovni yuborgach tranzaksiya hash’ini shu yerga yuboring yoki «Tekshirish» tugmasini bosing:`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: "💎 Tonkeeper’da to‘lash", url: tonUrl }],
              [{ text: "🔍 TON to‘lovni tekshirish", callback_data: `rent_verify:${rental.id}` }],
              [{ text: "❌ Bekor qilish", callback_data: `rent_cancel:${rental.id}` }],
            ],
          },
        }
      );
      return;
    }

    if (session.state === "rent:waiting_tx") {
      const rentalId = Number(session.data.rental_id);
      if (!isValidTxReference(text)) {
        await this.sendMessage(
          chatId,
          "⚠️ Tranzaksiya hashini yoki tonviewer.com / tonscan.org havolasini yuboring."
        );
        return;
      }
      if (!this.store.submitRentalPaymentTx(rentalId, userId, text)) {
        await this.sendMessage(
          chatId,
          "⚠️ Tranzaksiya qabul qilinmadi (takrorlangan yoki holat o‘zgargan)."
        );
        return;
      }
      this.clearSession(userId);
      const rental = this.store.getRental(rentalId);
      if (rental) await this.notifyAdminsRentalTx(rental);
      await this.sendMessage(
        chatId,
        "✅ Tranzaksiya yuborildi! Admin tasdiqlaganidan so‘ng <code>tc://</code> havolasini so‘raymiz.",
        { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }

    if (session.state === "rent:waiting_tc") {
      const rentalId = Number(session.data.rental_id);
      if (!isValidTcLink(text)) {
        await this.sendMessage(
          chatId,
          "⚠️ <code>tc://</code> bilan boshlanadigan Telegram account havolasini yuboring."
        );
        return;
      }
      if (!this.store.submitRentalAccountLink(rentalId, userId, text)) {
        this.clearSession(userId);
        await this.sendMessage(chatId, "⚠️ Ijara holati o‘zgargan.", {
          reply_markup: this.mainMenuKeyboard(),
        });
        return;
      }
      this.clearSession(userId);
      const rental = this.store.getRental(rentalId);
      if (rental) await this.notifyAdminsRentalAccountLink(rental);
      await this.sendMessage(
        chatId,
        "✅ Account havolasi adminga yuborildi! Fragment’da o‘rnatilgach xabar beramiz.",
        { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }

    // Admin Sessions
    if (this.isAdmin(userId) && session.state && session.state.startsWith("admin:")) {
      await this.handleAdminSessionInput(chatId, userId, text, session);
    }
  }

  private async handleChatReceipt(
    msg: Record<string, any>,
    chatId: number,
    userId: number,
    orderUid: string
  ): Promise<void> {
    let fileId = "";
    let uniqueId = "";
    let isPhoto = false;
    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const best = msg.photo[msg.photo.length - 1];
      fileId = String(best.file_id || "");
      uniqueId = String(best.file_unique_id || fileId);
      isPhoto = true;
    } else if (
      msg.document &&
      ALLOWED_DOC_MIMES.has(String(msg.document.mime_type || ""))
    ) {
      fileId = String(msg.document.file_id || "");
      uniqueId = String(msg.document.file_unique_id || fileId);
      isPhoto = false;
    } else {
      await this.sendMessage(
        chatId,
        "⚠️ Iltimos, to‘lov chekini <b>rasm</b> yoki <b>PDF fayl</b> ko‘rinishida yuboring."
      );
      return;
    }

    if (this.store.receiptExists(uniqueId)) {
      await this.sendMessage(
        chatId,
        "🚨 <b>Ushbu chek avval ishlatilgan!</b> Yangi to‘lov chekini yuboring."
      );
      return;
    }

    const order = this.store.getOrderByUid(orderUid);
    if (!order || order.status !== "pending") {
      this.clearSession(userId);
      await this.sendMessage(
        chatId,
        "⚠️ Buyurtma topilmadi yoki allaqachon ko‘rib chiqilgan.",
        { reply_markup: this.mainMenuKeyboard() }
      );
      return;
    }

    if (!this.store.setOrderReceipt(orderUid, fileId, uniqueId)) {
      await this.sendMessage(chatId, "⚠️ Chek saqlanmadi.");
      return;
    }

    this.clearSession(userId);
    const caption =
      `🧾 <b>Yangi to‘lov cheki!</b>\n\n` +
      `🆔 Buyurtma: <code>${escHtml(orderUid)}</code>\n` +
      `👤 Foydalanuvchi ID: <code>${order.user_id}</code>\n` +
      `📦 Xizmat: <b>${escHtml(order.item_title || order.order_type)}</b>\n` +
      `🎯 Manzil: <code>${escHtml(order.target)}</code>\n` +
      `💰 Summa: <b>${fmtNum(order.amount_uzs)} so‘m</b>`;
    const kb = {
      inline_keyboard: [
        [
          { text: "✅ Tasdiqlash", callback_data: `mod_approve:${orderUid}` },
          { text: "❌ Rad etish", callback_data: `mod_reject:${orderUid}` },
        ],
      ],
    };
    const msgMap: Record<string, number> = {};
    for (const adminId of this.getAdminIds()) {
      const method = isPhoto ? "sendPhoto" : "sendDocument";
      const payload = isPhoto
        ? { chat_id: adminId, photo: fileId, caption, parse_mode: "HTML", reply_markup: kb }
        : { chat_id: adminId, document: fileId, caption, parse_mode: "HTML", reply_markup: kb };
      const res = await this.bot.callApi(method, payload).catch(() => null);
      if (res?.ok && res.result?.message_id) {
        msgMap[String(adminId)] = res.result.message_id;
      }
    }
    this.store.setOrderAdminMessages(orderUid, msgMap);
    await this.sendMessage(
      chatId,
      "✅ <b>Chek qabul qilindi!</b> Moderatorlar tekshirgach xabar beramiz.",
      { reply_markup: this.mainMenuKeyboard() }
    );
  }

  // ----- Callback Queries -----
  async handleCallbackQuery(cb: Record<string, any>): Promise<void> {
    const data = String(cb.data || "");
    const userId = Number(cb.from?.id || 0);
    const chatId = Number(cb.message?.chat?.id || userId);
    const messageId = Number(cb.message?.message_id || 0);

    // User order callbacks
    if (data.startsWith("pay_balance:")) {
      const orderUid = data.slice(12);
      const order = this.store.getOrderByUid(orderUid);
      if (!order || order.user_id !== userId || order.status !== "pending") {
        await this.answerCallback(cb.id, "Buyurtma topilmadi yoki to‘langan.", true);
        return;
      }
      if (!this.store.payOrderFromBalance(orderUid, userId, order.amount_uzs)) {
        await this.answerCallback(cb.id, "Balansingizda mablag‘ yetarli emas.", true);
        return;
      }
      this.clearSession(userId);
      await this.answerCallback(cb.id, "Balansdan to‘landi!");
      await this.editReplyMarkup(chatId, messageId);
      await this.fulfillment.fulfillPaidOrder(order, { alreadyCountedSpent: true });
      return;
    }

    if (data.startsWith("pay_stars:")) {
      const orderUid = data.slice(10);
      const order = this.store.getOrderByUid(orderUid);
      if (!order || order.user_id !== userId || order.status !== "pending") {
        await this.answerCallback(cb.id, "Buyurtma topilmadi.", true);
        return;
      }
      const starsRate = this.store.getIntSetting("stars_uzs_rate", 250);
      const starsAmt = uzsToStars(order.amount_uzs, starsRate);
      await this.answerCallback(cb.id);
      await this.bot.callApi("sendInvoice", {
        chat_id: chatId,
        title: String(order.item_title || `Buyurtma ${orderUid}`).slice(0, 32),
        description: `${order.order_type} | ${fmtNum(order.amount_uzs)} so‘m`,
        payload: `order:${orderUid}`,
        provider_token: "",
        currency: "XTR",
        prices: [{ label: "Telegram Stars", amount: starsAmt }],
      });
      return;
    }

    if (data.startsWith("fragment_catalog:")) {
      const cat = data.slice(17) || "all";
      await this.answerCallback(cb.id);
      const fragText = await this.renderFragmentCatalogText(cat);
      await this.editMessageText(chatId, messageId, fragText, this.fragmentCatalogKeyboard()).catch(
        () => {}
      );
      return;
    }

    if (data.startsWith("pay_ton:")) {
      const orderUid = data.slice(8);
      const order = this.store.getOrderByUid(orderUid);
      const wallet = this.getTonWallet();
      if (!order || order.user_id !== userId || order.status !== "pending" || !wallet) {
        await this.answerCallback(cb.id, "TON to‘lov hozir mavjud emas.", true);
        return;
      }
      const tonRate = this.store.getIntSetting("ton_uzs_rate", 35000);
      const amountNano = uzsToNanoTon(order.amount_uzs, tonRate);
      const tonUrl = buildTonTransferLink(wallet, amountNano, orderUid);
      await this.answerCallback(cb.id);
      await this.sendMessage(
        chatId,
        `${ce("diamond")} <b>TON orqali to‘lov</b>\n\n` +
          `${ce("card")} Buyurtma: <code>${escHtml(orderUid)}</code>\n` +
          `${ce("coin")} Summa: <b>${formatTon(amountNano)} TON</b>\n` +
          `${ce("lock")} Hamyon: <code>${escHtml(wallet)}</code>\n` +
          `${ce("memo")} Izoh: <code>${escHtml(orderUid)}</code>\n\n` +
          `To‘lovdan keyin «To‘lovni avto-tekshirish» tugmasini bosing:`,
        {
          reply_markup: this.tonPaymentInlineKeyboard(orderUid, tonUrl),
        }
      );
      return;
    }

    if (data.startsWith("back_invoice:")) {
      const orderUid = data.slice(13);
      const order = this.store.getOrderByUid(orderUid);
      const user = this.store.getUserById(userId);
      if (!order || !user || order.user_id !== userId || order.status !== "pending") {
        await this.answerCallback(cb.id, "Buyurtma topilmadi yoki to‘langan.", true);
        return;
      }
      await this.answerCallback(cb.id);
      await this.sendOrderPaymentInvoice(chatId, user, order);
      return;
    }

    if (data.startsWith("verify_ton:")) {
      const orderUid = data.slice(11);
      const order = this.store.getOrderByUid(orderUid);
      const wallet = this.getTonWallet();
      if (!order || order.user_id !== userId || order.status !== "pending" || !wallet) {
        await this.answerCallback(cb.id, "Buyurtma topilmadi.", true);
        return;
      }
      const tonRate = this.store.getIntSetting("ton_uzs_rate", 35000);
      const amountNano = uzsToNanoTon(order.amount_uzs, tonRate);
      const txHash = await this.tonService.findMatchingPayment(wallet, amountNano, orderUid);
      if (!txHash) {
        await this.answerCallback(
          cb.id,
          "Tranzaksiya hali topilmadi. 10–20 soniyadan keyin urining.",
          true
        );
        return;
      }
      const newStatus = order.order_type === "topup" ? "completed" : "processing";
      if (!this.store.markOrderPaidExternal(orderUid, "ton", txHash, newStatus)) {
        await this.answerCallback(cb.id, "Tranzaksiya allaqachon ishlatilgan.", true);
        return;
      }
      this.clearSession(userId);
      await this.answerCallback(cb.id, "✅ TON to‘lovi tasdiqlandi!");
      await this.editReplyMarkup(chatId, messageId);
      await this.fulfillment.fulfillPaidOrder(order);
      return;
    }

    if (data.startsWith("cancel_order:")) {
      const orderUid = data.slice(13);
      if (!this.store.cancelPendingOrder(orderUid, userId)) {
        await this.answerCallback(cb.id, "Buyurtmani bekor qilib bo‘lmaydi.", true);
        return;
      }
      this.clearSession(userId);
      await this.answerCallback(cb.id, "Buyurtma bekor qilindi.");
      await this.editReplyMarkup(chatId, messageId);
      await this.sendMessage(chatId, `🚫 Buyurtma <code>${escHtml(orderUid)}</code> bekor qilindi.`, {
        reply_markup: this.mainMenuKeyboard(),
      });
      return;
    }

    // Manual Rent user callbacks
    if (data.startsWith("rent_pick:")) {
      const nftId = Number(data.slice(10));
      const nft = this.store.getNft(nftId);
      if (!nft || !nft.is_active) {
        await this.answerCallback(cb.id, "NFT topilmadi.", true);
        return;
      }
      this.setSession(userId, "rent:waiting_days", { nft_id: nftId });
      await this.answerCallback(cb.id);
      await this.sendMessage(
        chatId,
        `🎭 <b>${escHtml(nft.title)}</b>\nKunlik narx: <b>${formatTon(nft.daily_price_nano)} TON</b>\n\nNechta kunga ijaraga olmoqchisiz (1–365)?`,
        { reply_markup: this.cancelKeyboard() }
      );
      return;
    }

    if (data.startsWith("rent_verify:")) {
      const rentalId = Number(data.slice(12));
      const rental = this.store.getRental(rentalId);
      if (!rental || rental.user_id !== userId || rental.status !== "awaiting_payment") {
        await this.answerCallback(cb.id, "Ijara topilmadi.", true);
        return;
      }
      const txHash = await this.tonService.findMatchingPayment(
        rental.wallet_address,
        rental.amount_nano,
        rental.rental_uid
      );
      if (!txHash) {
        await this.answerCallback(cb.id, "Tranzaksiya hali tarmoqda topilmadi.", true);
        return;
      }
      if (!this.store.submitRentalPaymentTx(rentalId, userId, txHash)) {
        await this.answerCallback(cb.id, "Tranzaksiya saqlanmadi.", true);
        return;
      }
      this.clearSession(userId);
      await this.answerCallback(cb.id, "✅ To‘lov topildi, adminga yuborildi!");
      const updated = this.store.getRental(rentalId);
      if (updated) await this.notifyAdminsRentalTx(updated);
      return;
    }

    if (data.startsWith("rent_cancel:")) {
      const rentalId = Number(data.slice(12));
      if (!this.store.cancelUnpaidRental(rentalId, userId)) {
        await this.answerCallback(cb.id, "Bekor qilib bo‘lmaydi.", true);
        return;
      }
      this.clearSession(userId);
      await this.answerCallback(cb.id, "Ijara bekor qilindi.");
      await this.editReplyMarkup(chatId, messageId);
      return;
    }

    // Admin Moderation Callbacks
    if (
      data.startsWith("mod_") ||
      data.startsWith("rent_") ||
      data.startsWith("rentadmin_") ||
      data.startsWith("adm_") ||
      data.startsWith("admin_") ||
      data.startsWith("cms_") ||
      data.startsWith("prod_")
    ) {
      if (!this.isAdmin(userId)) {
        await this.answerCallback(cb.id, "Siz admin emassiz.", true);
        return;
      }
      await this.handleAdminCallback(cb, data, userId, chatId, messageId);
    }
  }

  // ----- Admin Panel Helpers & Callbacks -----
  private async sendAdminStats(chatId: number, editMessageId?: number): Promise<void> {
    const stats = this.store.getOrderStats();
    const usersCount = this.store.countUsers();
    const pendingRentals = this.store.getPendingRentals(100).length;
    const text =
      `${ce("chart")} <b>Tizim statistikasi</b>\n\n` +
      `${ce("users")} Jami foydalanuvchilar: <b>${fmtNum(usersCount)}</b>\n` +
      `${ce("bag")} Jami buyurtmalar: <b>${fmtNum(stats.total_orders)}</b>\n` +
      `${ce("money")} Jami tushum: <b>${fmtNum(stats.total_revenue)} so‘m</b>\n\n` +
      `${ce("calendar")} Bugungi buyurtmalar: <b>${fmtNum(stats.today_orders)}</b>\n` +
      `${ce("chart_up")} Bugungi tushum: <b>${fmtNum(stats.today_revenue)} so‘m</b>\n` +
      `${ce("diamond")} Kutilayotgan NFT ijaralar: <b>${pendingRentals}</b>`;
    const markup = {
      inline_keyboard: [
        [this.inlineBtn("SQLite Baza Backup olish", { callback_data: "admin_backup_db", style: "primary", emojiKey: "inbox" })],
        [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminPricing(chatId: number, editMessageId?: number): Promise<void> {
    const price = this.store.getIntSetting("post_star_price_uzs", 250);
    const minStars = this.store.getIntSetting("min_post_stars", 1);
    const markup = this.store.getIntSetting("price_markup_percent", 20);
    const autoPrice = this.store.getSetting("auto_price_enabled", "1") === "1";
    const autoV2 = this.store.getSetting("apilarim_auto_fulfill", "1") === "1";
    const text =
      `${ce("money")} <b>Tarif va narxlar</b>\n\n` +
      `${ce("star")} Post Star narxi: <b>${fmtNum(price)} so‘m / ⭐</b>\n` +
      `${ce("target")} Minimal Post Stars: <b>${minStars} ⭐</b>\n` +
      `${ce("robot")} Avtonarx (Gifter): <b>${autoPrice ? "Yoqilgan ✅" : "O‘chirilgan ❌"}</b>\n` +
      `${ce("chart_up")} Ustama: <b>${markup}%</b>\n` +
      `${ce("bolt")} Apilarim v2 Avto-bajarish: <b>${autoV2 ? "Yoqilgan ✅" : "O‘chirilgan ❌"}</b>`;
    const replyMarkup = {
      inline_keyboard: [
        [this.inlineBtn("Post Star narxini tahrirlash", { callback_data: "adm_set_star_price", style: "primary", emojiKey: "star" })],
        [
          this.inlineBtn(`Avtonarx: ${autoPrice ? "Yoqilgan" : "O‘chirilgan"}`, {
            callback_data: "adm_toggle_auto",
            style: autoPrice ? "success" : "danger",
            emojiKey: "robot",
          }),
          this.inlineBtn(`Ustama: ${markup}%`, { callback_data: "adm_set_markup", emojiKey: "chart_up" }),
        ],
        [
          this.inlineBtn(`v2 Avto-bajarish: ${autoV2 ? "Yoqilgan" : "O‘chirilgan"}`, {
            callback_data: "adm_toggle_v2",
            style: autoV2 ? "success" : "danger",
            emojiKey: "bolt",
          }),
        ],
        [
          this.inlineBtn("Giftlar", { callback_data: "prod_cat:gift", emojiKey: "gift" }),
          this.inlineBtn("Premiumlar", { callback_data: "prod_cat:premium", emojiKey: "diamond" }),
        ],
        [
          this.inlineBtn("Hisobga Stars", { callback_data: "prod_cat:stars", emojiKey: "stars" }),
          this.inlineBtn("SMM xizmatlar", { callback_data: "prod_cat:smm", emojiKey: "chart_up" }),
        ],
        [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, replyMarkup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: replyMarkup });
    }
  }

  private async sendAdminProducts(
    chatId: number,
    category: ProductCategory | null = null,
    editMessageId?: number
  ): Promise<void> {
    if (!category) {
      const products = this.store.getAllProducts();
      const text = `${ce("bag")} <b>Mahsulotlar boshqaruvi</b> (${products.length} ta)\nBo‘limni tanlang:`;
      const markup = {
        inline_keyboard: [
          [
            this.inlineBtn("Giftlar", { callback_data: "prod_cat:gift", emojiKey: "gift" }),
            this.inlineBtn("Premium", { callback_data: "prod_cat:premium", emojiKey: "diamond" }),
          ],
          [
            this.inlineBtn("Hisobga Stars", { callback_data: "prod_cat:stars", emojiKey: "stars" }),
            this.inlineBtn("SMM xizmatlar", { callback_data: "prod_cat:smm", emojiKey: "chart_up" }),
          ],
          [this.inlineBtn("Yangi mahsulot qo‘shish", { callback_data: "prod_add", style: "primary", emojiKey: "plus" })],
          [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
        ],
      };
      if (editMessageId) {
        await this.editMessageText(chatId, editMessageId, text, markup);
      } else {
        await this.sendMessage(chatId, text, { reply_markup: markup });
      }
      return;
    }

    const products = this.store.getProductsByCategory(category, false);
    const inlineRows: Array<Array<Record<string, unknown>>> = products.slice(0, 25).map((p) => [
      this.inlineBtn(`${p.is_active ? "✅" : "🚫"} ${p.title} — ${fmtNum(p.price_uzs)} so‘m`, {
        callback_data: `prod_item:${p.id}`,
      }),
    ]);
    inlineRows.push([
      this.inlineBtn("Yangi qo‘shish", {
        callback_data: `prod_add:${category}`,
        style: "primary",
        emojiKey: "plus",
      }),
      this.inlineBtn("Orqaga", { callback_data: "adm_nav:pricing", emojiKey: "home" }),
    ]);
    const text = `${ce("bag")} <b>${escHtml(category.toUpperCase())} mahsulotlari</b> (${products.length} ta)\nTahrirlash uchun tanlang:`;
    const markup = { inline_keyboard: inlineRows };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminProductItem(
    chatId: number,
    productId: number,
    editMessageId?: number
  ): Promise<void> {
    const product = this.store.getProductById(productId);
    if (!product) return;
    const statusLabel = product.is_active
      ? `${ce("check")} Faol`
      : `${ce("cross")} O‘chirilgan`;
    const text =
      `${ce("bag")} <b>${escHtml(product.title)}</b>\n` +
      `${ce("folder")} Bo‘lim: <b>${escHtml(product.category)}</b>\n` +
      `${ce("money")} Narx: <b>${fmtNum(product.price_uzs)} so‘m</b>\n` +
      `${ce("sparkle")} Holat: ${statusLabel}`;
    const markup = {
      inline_keyboard: [
        [
          this.inlineBtn(product.is_active ? "O‘chirish" : "Yoqish", {
            callback_data: `prod_toggle:${product.id}`,
            style: product.is_active ? "danger" : "success",
            emojiKey: product.is_active ? "cross" : "check",
          }),
          this.inlineBtn("Narxni tahrirlash", {
            callback_data: `prod_edit_price:${product.id}`,
            style: "primary",
            emojiKey: "edit",
          }),
        ],
        [
          this.inlineBtn("O‘chirib tashlash", {
            callback_data: `prod_delete:${product.id}`,
            style: "danger",
            emojiKey: "cross",
          }),
          this.inlineBtn("Ro‘yxatga qaytish", {
            callback_data: `prod_cat:${product.category}`,
            emojiKey: "home",
          }),
        ],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminCmsList(chatId: number, editMessageId?: number): Promise<void> {
    const texts = this.store.getAllTexts();
    const inlineRows: Array<Array<Record<string, unknown>>> = texts.map((t) => [
      this.inlineBtn(`${t.label} (${t.key})`, {
        callback_data: `cms_view:${t.key}`,
        emojiKey: t.category === "message" ? "speech" : "sparkle",
      }),
    ]);
    inlineRows.push([this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })]);
    const text = `${ce("memo")} <b>Bot matnlari va tugmalari (CMS)</b>\nTahrirlash uchun tanlang:`;
    const markup = { inline_keyboard: inlineRows };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminReferral(chatId: number, editMessageId?: number): Promise<void> {
    const enabled = this.store.getSetting("ref_enabled", "1") === "1";
    const type = this.store.getSetting("ref_bonus_type", "purchase");
    const amount = this.store.getIntSetting("ref_bonus_amount", 5);
    const text =
      `${ce("handshake")} <b>Referal boshqaruvi</b>\n\n` +
      `Holat: <b>${enabled ? "Yoqilgan ✅" : "O‘chirilgan ❌"}</b>\n` +
      `Turi: <b>${type === "purchase" ? "Xariddan %" : "Ro‘yxatdan o‘tish (qat’iy)"}</b>\n` +
      `Miqdor: <b>${amount}${type === "purchase" ? "%" : " so‘m"}</b>`;
    const markup = {
      inline_keyboard: [
        [
          this.inlineBtn(enabled ? "O‘chirish" : "Yoqish", {
            callback_data: "adm_ref_toggle",
            style: enabled ? "danger" : "success",
            emojiKey: enabled ? "cross" : "check",
          }),
          this.inlineBtn("Bonus turini almashtirish", {
            callback_data: "adm_ref_switch_type",
            style: "primary",
            emojiKey: "refresh",
          }),
        ],
        [this.inlineBtn("Bonus miqdorini o‘zgartirish", { callback_data: "adm_ref_amount", emojiKey: "edit" })],
        [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminSettings(chatId: number, editMessageId?: number): Promise<void> {
    const card = this.store.getSetting("card_number", "8600 0000 0000 0000");
    const holder = this.store.getSetting("card_holder", "Admin Name");
    const tonWallet = this.getTonWallet() || "Sozlanmagan";
    const support = this.store.getSetting("support_username", "@admin");
    const starsRate = this.store.getIntSetting("stars_uzs_rate", 250);
    const tonRate = this.store.getIntSetting("ton_uzs_rate", 35000);
    const minStars = this.store.getIntSetting("min_post_stars", 1);
    const text =
      `${ce("card")} <b>Karta va sozlamalar</b>\n\n` +
      `${ce("card")} Karta: <code>${escHtml(card)}</code>\n` +
      `${ce("user")} Karta egasi: <b>${escHtml(holder)}</b>\n` +
      `${ce("diamond")} TON hamyon: <code>${escHtml(tonWallet)}</code>\n` +
      `${ce("star")} 1 Telegram Star kursi: <b>${fmtNum(starsRate)} so‘m</b>\n` +
      `${ce("coin")} 1 TON kursi: <b>${fmtNum(tonRate)} so‘m</b>\n` +
      `${ce("target")} Min Post Stars: <b>${minStars}</b>\n` +
      `${ce("speech")} Yordam: ${escHtml(support)}`;
    const markup = {
      inline_keyboard: [
        [
          this.inlineBtn("Karta raqami", { callback_data: "adm_setting:card_number", emojiKey: "card" }),
          this.inlineBtn("Karta egasi", { callback_data: "adm_setting:card_holder", emojiKey: "user" }),
        ],
        [
          this.inlineBtn("TON hamyon", { callback_data: "adm_setting:ton_wallet", emojiKey: "diamond" }),
          this.inlineBtn("Support @username", { callback_data: "adm_setting:support_username", emojiKey: "speech" }),
        ],
        [
          this.inlineBtn("Stars kursi", { callback_data: "adm_setting:stars_uzs_rate", emojiKey: "star" }),
          this.inlineBtn("TON kursi", { callback_data: "adm_setting:ton_uzs_rate", emojiKey: "coin" }),
        ],
        [
          this.inlineBtn("Min Post Stars", { callback_data: "adm_setting:min_post_stars", emojiKey: "target" }),
        ],
        [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminRentPanel(chatId: number, editMessageId?: number): Promise<void> {
    const nfts = this.store.getNfts(false);
    const pending = this.store.getPendingRentals(20);
    const wallet = this.getTonWallet();
    const text =
      `${ce("diamond")} <b>NFT ijara boshqaruvi</b>\n\n` +
      `${ce("lock")} TON hamyon: <b>${wallet ? "o‘rnatilgan" : "o‘rnatilmagan"}</b>\n` +
      `${ce("bag")} Jami NFT’lar: <b>${nfts.length}</b>\n` +
      `${ce("hourglass")} Kutilayotgan ijaralar: <b>${pending.length}</b>`;
    const markup = {
      inline_keyboard: [
        [
          this.inlineBtn("NFTlar ro‘yxati", { callback_data: "rentadmin_list", style: "primary", emojiKey: "diamond" }),
          this.inlineBtn("Ochiq ijaralar", { callback_data: "rentadmin_orders", emojiKey: "memo" }),
        ],
        [
          this.inlineBtn("API dan NFT yuklash", { callback_data: "rentadmin_sync_api", style: "success", emojiKey: "refresh" }),
          this.inlineBtn("Yangi NFT qo‘shish", { callback_data: "rentadmin_add", style: "primary", emojiKey: "plus" }),
        ],
        [this.inlineBtn("Admin Panel", { callback_data: "adm_nav:hub", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminRentItems(chatId: number, editMessageId?: number): Promise<void> {
    const items = this.store.getNfts(false);
    const rows: Array<Array<Record<string, unknown>>> = items.slice(0, 25).map((n) => [
      this.inlineBtn(`${n.is_active ? "✅" : "🚫"} ${n.title} — ${formatTon(n.daily_price_nano)} TON/kun`, {
        callback_data: `rentadmin_item:${n.id}`,
      }),
    ]);
    rows.push([
      this.inlineBtn("Yangi NFT qo‘shish", { callback_data: "rentadmin_add", style: "primary", emojiKey: "plus" }),
      this.inlineBtn("Orqaga", { callback_data: "rentadmin_back", emojiKey: "home" }),
    ]);
    const text = `${ce("diamond")} <b>NFT ijarasi: inventar</b>\n\nNFT’ni tanlab, ijarani boshqaring:`;
    const markup = { inline_keyboard: rows };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendAdminRentItemDetail(
    chatId: number,
    nftId: number,
    editMessageId?: number
  ): Promise<void> {
    const nft = this.store.getNft(nftId);
    if (!nft) return;
    const text =
      `${ce("diamond")} <b>${escHtml(nft.title)}</b>\n` +
      `${ce("target")} Manzil: <code>${escHtml(nft.nft_address)}</code>\n` +
      `${ce("coin")} Kunlik narx: <b>${formatTon(nft.daily_price_nano)} TON</b>\n` +
      `${ce("sparkle")} Holat: <b>${nft.is_active ? "Faol ✅" : "O‘chirilgan 🚫"}</b>`;
    const markup = {
      inline_keyboard: [
        [
          this.inlineBtn(nft.is_active ? "O‘chirish" : "Yoqish", {
            callback_data: `rentadmin_toggle:${nft.id}`,
            style: nft.is_active ? "danger" : "success",
          }),
          this.inlineBtn("Narxni o‘zgartirish", {
            callback_data: `rentadmin_price:${nft.id}`,
            style: "primary",
            emojiKey: "edit",
          }),
        ],
        [this.inlineBtn("Ro‘yxatga qaytish", { callback_data: "rentadmin_list", emojiKey: "home" })],
      ],
    };
    if (editMessageId) {
      await this.editMessageText(chatId, editMessageId, text, markup);
    } else {
      await this.sendMessage(chatId, text, { reply_markup: markup });
    }
  }

  private async sendDatabaseBackup(chatId: number, adminId: number): Promise<void> {
    const tmpPath = path.join(os.tmpdir(), `fstars_backup_${Date.now()}.db`);
    try {
      await this.store.createBackupSnapshot(tmpPath);
      const buf = fs.readFileSync(tmpPath);
      await this.bot.sendMediaBuffer(
        chatId,
        buf,
        `fstars_backup_${new Date().toISOString().slice(0, 10)}.db`,
        false,
        `💾 SQLite baza zaxira nusxasi (${new Date().toISOString().slice(0, 19)})`
      );
      this.store.logAudit(adminId, "bot_backup_download", "sqlite_snapshot");
    } catch (err) {
      await this.sendMessage(chatId, `⚠️ Zaxira yaratishda xatolik: ${escHtml((err as Error).message)}`);
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
  }

  private async handleAdminCallback(
    cb: Record<string, any>,
    data: string,
    userId: number,
    chatId: number,
    messageId: number
  ): Promise<void> {
    // Moderation callbacks
    if (data.startsWith("mod_approve:")) {
      const orderUid = data.slice(12);
      const order = this.store.getOrderByUid(orderUid);
      if (!order || !this.store.claimPendingOrder(orderUid, userId)) {
        await this.answerCallback(cb.id, "Buyurtma allaqachon ko‘rib chiqilgan.", true);
        return;
      }
      this.store.logAudit(userId, "approve_order", orderUid);
      await this.answerCallback(cb.id, "✅ To‘lov tasdiqlandi!");
      await this.syncAdminModerationCaptions(order, "✅ Tasdiqlandi");
      await this.fulfillment.fulfillPaidOrder(order);
      return;
    }

    if (data.startsWith("mod_reject:")) {
      const orderUid = data.slice(11);
      const order = this.store.getOrderByUid(orderUid);
      if (!order || !this.store.rejectPendingOrder(orderUid, userId)) {
        await this.answerCallback(cb.id, "Buyurtma allaqachon ko‘rib chiqilgan.", true);
        return;
      }
      this.store.logAudit(userId, "reject_order", orderUid);
      await this.answerCallback(cb.id, "❌ Rad etildi.");
      await this.syncAdminModerationCaptions(order, "❌ Rad etildi");
      await this.sendMessage(
        order.user_id,
        `❌ Buyurtma <code>${escHtml(orderUid)}</code> uchun yuborilgan to‘lov cheki rad etildi.`
      ).catch(() => {});
      return;
    }

    if (data.startsWith("mod_complete:")) {
      const orderUid = data.slice(13);
      const order = this.store.getOrderByUid(orderUid);
      if (!order || !this.store.completeProcessingOrder(orderUid, userId)) {
        await this.answerCallback(cb.id, "Buyurtma allaqachon bajarilgan.", true);
        return;
      }
      this.store.logAudit(userId, "complete_order", orderUid);
      await this.awardReferralBonus(order.user_id, order.amount_uzs);
      await this.answerCallback(cb.id, "✅ Buyurtma bajarildi!");
      await this.editReplyMarkup(chatId, messageId);
      await this.bot.notifyUserOrder(
        order.user_id,
        "Buyurtma bajarildi",
        `Buyurtma ${orderUid} (${order.item_title || order.order_type}) muvaffaqiyatli yakunlandi!`
      );
      return;
    }

    // Rent moderation callbacks
    if (data.startsWith("rent_payment_ok:")) {
      const rentalId = Number(data.slice(16));
      if (!this.store.approveRentalPayment(rentalId)) {
        await this.answerCallback(cb.id, "Holat allaqachon o‘zgargan.", true);
        return;
      }
      const rental = this.store.getRental(rentalId);
      if (rental) {
        this.store.logAudit(userId, "verify_rent_payment", rental.rental_uid);
        this.setSession(rental.user_id, "rent:waiting_tc", { rental_id: rentalId });
        await this.sendMessage(
          rental.user_id,
          `✅ <b>TON to‘lovi tasdiqlandi!</b>\n\n` +
            `🆔 Buyurtma: <code>${escHtml(rental.rental_uid)}</code>\n` +
            `Endi NFT o‘rnatiladigan Telegram akkauntning <code>tc://</code> havolasini yuboring:`
        ).catch(() => {});
      }
      await this.answerCallback(cb.id, "✅ Tasdiqlandi!");
      await this.editReplyMarkup(chatId, messageId);
      return;
    }

    if (data.startsWith("rent_activate:")) {
      const rentalId = Number(data.slice(14));
      if (!this.store.activateRental(rentalId)) {
        await this.answerCallback(cb.id, "Faollashtirib bo‘lmadi.", true);
        return;
      }
      const rental = this.store.getRental(rentalId);
      if (rental) {
        this.store.logAudit(userId, "activate_nft_rental", rental.rental_uid);
        await this.bot.notifyUserOrder(
          rental.user_id,
          "NFT ijarangiz faollashtirildi!",
          `${rental.nft_title} — tugash vaqti: ${rental.expires_at || ""}`
        );
      }
      await this.answerCallback(cb.id, "✅ Ijara faollashtirildi!");
      await this.editReplyMarkup(chatId, messageId);
      return;
    }

    if (data.startsWith("rent_remove_done:")) {
      const rentalId = Number(data.slice(17));
      if (!this.store.completeRentalRemoval(rentalId)) {
        await this.answerCallback(cb.id, "Yakunlab bo‘lmadi.", true);
        return;
      }
      const rental = this.store.getRental(rentalId);
      if (rental) {
        this.store.logAudit(userId, "complete_rent_removal", rental.rental_uid);
      }
      await this.answerCallback(cb.id, "✅ NFT yakunlandi!");
      await this.editReplyMarkup(chatId, messageId);
      return;
    }

    await this.answerCallback(cb.id);

    if (data.startsWith("adm_nav:")) {
      const target = data.slice(8);
      if (target === "hub") {
        await this.editMessageText(
          chatId,
          messageId,
          `${ce("laptop")} <b>Admin boshqaruv paneli</b>\n\nKerakli bo‘limni tanlang:`,
          this.adminHubInlineKeyboard()
        );
      } else if (target === "cms") {
        await this.sendAdminCmsList(chatId, messageId);
      } else if (target === "pricing") {
        await this.sendAdminPricing(chatId, messageId);
      } else if (target === "referral") {
        await this.sendAdminReferral(chatId, messageId);
      } else if (target === "settings") {
        await this.sendAdminSettings(chatId, messageId);
      } else if (target === "stats") {
        await this.sendAdminStats(chatId, messageId);
      }
      return;
    }

    if (data === "admin_backup_db") {
      await this.sendDatabaseBackup(chatId, userId);
      return;
    }

    // Pricing & Settings callbacks
    if (data === "adm_set_star_price") {
      this.setSession(userId, "admin:star_price", {});
      await this.sendMessage(chatId, "Yangi 1 ⭐ narxini so‘mda kiriting (masalan: 250):", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data === "adm_set_markup") {
      this.setSession(userId, "admin:markup", {});
      await this.sendMessage(chatId, "Yangi ustama foizini kiriting (0–500):", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data === "adm_toggle_auto") {
      const cur = this.store.getSetting("auto_price_enabled", "1");
      const next = cur === "1" ? "0" : "1";
      this.store.setSetting("auto_price_enabled", next);
      if (next === "1") await this.fulfillment.syncPostStarPrice();
      await this.sendAdminPricing(chatId, messageId);
      return;
    }
    if (data === "adm_toggle_v2") {
      const cur = this.store.getSetting("apilarim_auto_fulfill", "1");
      this.store.setSetting("apilarim_auto_fulfill", cur === "1" ? "0" : "1");
      await this.sendAdminPricing(chatId, messageId);
      return;
    }
    if (data === "adm_ref_toggle") {
      const cur = this.store.getSetting("ref_enabled", "1");
      this.store.setSetting("ref_enabled", cur === "1" ? "0" : "1");
      await this.sendAdminReferral(chatId, messageId);
      return;
    }
    if (data === "adm_ref_switch_type") {
      const cur = this.store.getSetting("ref_bonus_type", "purchase");
      this.store.setSetting("ref_bonus_type", cur === "purchase" ? "register" : "purchase");
      await this.sendAdminReferral(chatId, messageId);
      return;
    }
    if (data === "adm_ref_amount") {
      this.setSession(userId, "admin:ref_amount", {});
      await this.sendMessage(chatId, "Yangi referal bonus miqdorini kiriting:", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data.startsWith("adm_setting:")) {
      const key = data.slice(12);
      this.setSession(userId, "admin:setting_val", { key });
      await this.sendMessage(chatId, `<b>${escHtml(key)}</b> uchun yangi qiymatni kiriting:`, {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }

    // Rent Admin callbacks (fstars rent_admin.py parity)
    if (data === "rentadmin_back") {
      await this.sendAdminRentPanel(chatId, messageId);
      return;
    }
    if (data === "rentadmin_list") {
      await this.sendAdminRentItems(chatId, messageId);
      return;
    }
    if (data === "rentadmin_sync_api") {
      const resp = await this.apilarim.getRentGifts({ limit: 50 }).catch(() => null);
      const rawItems = resp?.ok ? (resp.result as any)?.items || [] : [];
      let added = 0;
      for (const item of rawItems) {
        const title = String(item.nft_name || item.title || "").trim().slice(0, 80);
        const addr = String(item.nft_address || "").trim();
        const nano = parseTonAmount(String(item.daily_price_ton || item.price_ton || "1"));
        if (!title || !isValidTonAddress(addr) || !nano) continue;
        try {
          this.store.createNft(title, addr, nano);
          added++;
        } catch {
          // duplicate nft_address
        }
      }
      this.store.logAudit(userId, "sync_rent_nfts_api", `added=${added}`);
      await this.sendMessage(chatId, `${ce("check")} API’dan <b>${added} ta</b> yangi NFT yuklandi.`);
      await this.sendAdminRentItems(chatId);
      return;
    }
    if (data === "rentadmin_orders") {
      const rentals = this.store.getPendingRentals(20);
      if (!rentals.length) {
        await this.sendMessage(chatId, `${ce("check")} Ochiq ijara buyurtmalari yo‘q.`);
        return;
      }
      for (const r of rentals) {
        let kb: Record<string, unknown> | undefined;
        if (r.status === "awaiting_review") {
          kb = {
            inline_keyboard: [
              [this.inlineBtn("To‘lov tekshirildi", { callback_data: `rent_payment_ok:${r.id}`, style: "success", emojiKey: "check" })],
            ],
          };
        } else if (r.status === "install_pending") {
          kb = {
            inline_keyboard: [
              [this.inlineBtn("Transferni tekshirdim — boshlash", { callback_data: `rent_activate:${r.id}`, style: "success", emojiKey: "check" })],
            ],
          };
        } else if (r.status === "removal_pending") {
          kb = {
            inline_keyboard: [
              [this.inlineBtn("NFT olib tashlandi", { callback_data: `rent_remove_done:${r.id}`, style: "success", emojiKey: "check" })],
            ],
          };
        }
        await this.sendMessage(
          chatId,
          `${ce("diamond")} <b>${escHtml(r.nft_title)}</b>\n` +
            `${ce("card")} Buyurtma: <code>${escHtml(r.rental_uid)}</code>\n` +
            `${ce("user")} Foydalanuvchi: <code>${r.user_id}</code>\n` +
            `${ce("hourglass")} Holat: <b>${escHtml(r.status)}</b>\n` +
            `${ce("target")} Manzil: <code>${escHtml(r.nft_address)}</code>`,
          kb ? { reply_markup: kb } : {}
        );
      }
      return;
    }
    if (data.startsWith("rentadmin_item:")) {
      const nftId = Number(data.slice(15));
      await this.sendAdminRentItemDetail(chatId, nftId, messageId);
      return;
    }
    if (data.startsWith("rentadmin_toggle:")) {
      const nftId = Number(data.slice(17));
      this.store.toggleNft(nftId);
      this.store.logAudit(userId, "toggle_rent_nft", String(nftId));
      await this.sendAdminRentItemDetail(chatId, nftId, messageId);
      return;
    }
    if (data.startsWith("rentadmin_price:")) {
      const nftId = Number(data.slice(16));
      this.setSession(userId, "admin:rent_edit_price", { nft_id: nftId });
      await this.sendMessage(chatId, "Yangi kunlik narxni TON’da kiriting (masalan: 0.5):", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data === "adm_rent_add" || data === "rentadmin_add") {
      this.setSession(userId, "admin:rent_add_title", {});
      await this.sendMessage(chatId, "Yangi NFT nomini kiriting (masalan: Plush Pepe #1):", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }

    // Products callbacks (fstars admin_panel.py parity)
    if (data.startsWith("prod_cat:")) {
      const cat = data.slice(9) as ProductCategory;
      await this.sendAdminProducts(chatId, cat, messageId);
      return;
    }
    if (data.startsWith("prod_item:")) {
      const pid = Number(data.slice(10));
      await this.sendAdminProductItem(chatId, pid, messageId);
      return;
    }
    if (data.startsWith("prod_toggle:")) {
      const pid = Number(data.slice(12));
      this.store.toggleProduct(pid);
      this.store.logAudit(userId, "toggle_product", String(pid));
      await this.sendAdminProductItem(chatId, pid, messageId);
      return;
    }
    if (data.startsWith("prod_edit_price:")) {
      const pid = Number(data.slice(16));
      this.setSession(userId, "admin:prod_edit_price", { product_id: pid });
      await this.sendMessage(chatId, `${ce("money")} Yangi narxni so‘mda kiriting:`, {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data.startsWith("prod_delete:")) {
      const pid = Number(data.slice(12));
      const p = this.store.getProductById(pid);
      if (p) {
        this.store.deleteProduct(pid);
        this.store.logAudit(userId, "delete_product", `${pid}:${p.title}`);
        await this.sendAdminProducts(chatId, p.category, messageId);
      }
      return;
    }
    if (data === "prod_add") {
      this.setSession(userId, "admin:prod_add_cat", {});
      await this.sendMessage(
        chatId,
        "Mahsulot kategoriyasini kiriting (<code>gift</code>, <code>premium</code>, <code>stars</code> yoki <code>smm</code>):",
        { reply_markup: this.cancelKeyboard() }
      );
      return;
    }
    if (data.startsWith("prod_add:")) {
      const cat = data.slice(9) as ProductCategory;
      this.setSession(userId, "admin:prod_add_title", { category: cat });
      await this.sendMessage(chatId, "Mahsulot nomini kiriting (3–80 belgi):", {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }

    // CMS callbacks
    if (data === "cms_back") {
      await this.sendAdminCmsList(chatId, messageId);
      return;
    }
    if (data.startsWith("cms_view:")) {
      const key = data.slice(9);
      const entry = this.store.getTextEntry(key);
      if (!entry) return;
      await this.editMessageText(
        chatId,
        messageId,
        `${ce("memo")} <b>${escHtml(entry.label)}</b> (<code>${escHtml(entry.key)}</code>)\n\n` +
          `<b>Joriy qiymat:</b>\n<pre>${escHtml(entry.value)}</pre>`,
        {
          inline_keyboard: [
            [
              this.inlineBtn("Tahrirlash", { callback_data: `cms_edit:${key}`, style: "primary", emojiKey: "edit" }),
              this.inlineBtn("Asliga qaytarish", { callback_data: `cms_reset:${key}`, style: "danger", emojiKey: "refresh" }),
            ],
            [this.inlineBtn("Ro‘yxatga qaytish", { callback_data: "cms_back", emojiKey: "home" })],
          ],
        }
      );
      return;
    }
    if (data.startsWith("cms_edit:")) {
      const key = data.slice(9);
      this.setSession(userId, "admin:cms_edit", { key });
      await this.sendMessage(chatId, `<b>${escHtml(key)}</b> uchun yangi matnni yuboring:`, {
        reply_markup: this.cancelKeyboard(),
      });
      return;
    }
    if (data.startsWith("cms_reset:")) {
      const key = data.slice(10);
      this.store.resetText(key);
      this.store.logAudit(userId, "cms_reset", key);
      await this.sendMessage(chatId, `♻️ <code>${escHtml(key)}</code> asliga qaytarildi.`);
    }
  }

  private async handleAdminSessionInput(
    chatId: number,
    userId: number,
    text: string,
    session: SessionState
  ): Promise<void> {
    if (session.state === "admin:star_price") {
      if (!/^\d+$/.test(text) || Number(text) < 100) {
        await this.sendMessage(chatId, "⚠️ Kamida 100 so‘m bo‘lgan butun son kiriting.");
        return;
      }
      this.store.setSetting("post_star_price_uzs", text);
      this.store.setSetting("auto_price_enabled", "0");
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ Post Star narxi <b>${fmtNum(text)} so‘m</b> qilib saqlandi.`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:markup") {
      if (!/^\d+$/.test(text) || Number(text) > 500) {
        await this.sendMessage(chatId, "⚠️ 0 dan 500 gacha son kiriting.");
        return;
      }
      this.store.setSetting("price_markup_percent", text);
      await this.fulfillment.syncPostStarPrice();
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ Ustama <b>${text}%</b> qilib saqlandi.`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:ref_amount") {
      if (!/^\d+$/.test(text)) {
        await this.sendMessage(chatId, "⚠️ Butun son kiriting.");
        return;
      }
      this.store.setSetting("ref_bonus_amount", text);
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ Referal bonus miqdori <b>${text}</b> qilib saqlandi.`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:setting_val") {
      const key = String(session.data.key || "");
      if (key === "ton_wallet" && text && !isValidTonAddress(text)) {
        await this.sendMessage(chatId, "⚠️ TON manzili noto‘g‘ri.");
        return;
      }
      this.store.setSetting(key, text);
      if (key === "ton_wallet") this.store.setSetting("rent_ton_wallet", text);
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ <b>${escHtml(key)}</b> yangilandi.`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:prod_edit_price") {
      let price: number;
      try {
        price = parsePositiveInt(text, "Narx", 100, MAX_ORDER_UZS);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const pid = Number(session.data.product_id);
      this.store.updateProductPrice(pid, price);
      this.store.logAudit(userId, "update_product_price", `${pid}:${price}`);
      this.clearSession(userId);
      await this.sendMessage(chatId, `${ce("check")} Narx <b>${fmtNum(price)} so‘m</b> ga yangilandi!`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:rent_edit_price") {
      const nano = parseTonAmount(text);
      if (nano === null || nano > MAX_NANO_TON) {
        await this.sendMessage(chatId, "⚠️ Narxni TON’da to‘g‘ri kiriting (masalan: 0.5):");
        return;
      }
      const nftId = Number(session.data.nft_id);
      this.store.updateNftPrice(nftId, nano);
      this.store.logAudit(userId, "update_rent_nft_price", `${nftId}:${nano}`);
      this.clearSession(userId);
      await this.sendMessage(
        chatId,
        `${ce("check")} Yangi kunlik narx <b>${formatTon(nano)} TON</b> qilib saqlandi!`,
        { reply_markup: this.adminMenuKeyboard() }
      );
      return;
    }
    if (session.state === "admin:cms_edit") {
      const key = String(session.data.key || "");
      this.store.updateText(key, text);
      this.store.logAudit(userId, "cms_update", key);
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ <code>${escHtml(key)}</code> yangilandi.`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:prod_add_cat") {
      const cat = text.toLowerCase() as ProductCategory;
      if (!["gift", "premium", "stars", "smm"].includes(cat)) {
        await this.sendMessage(chatId, "⚠️ Faqat gift, premium, stars yoki smm kiriting.");
        return;
      }
      this.setSession(userId, "admin:prod_add_title", { category: cat });
      await this.sendMessage(chatId, "Mahsulot nomini kiriting (3–80 belgi):");
      return;
    }
    if (session.state === "admin:prod_add_title") {
      if (text.length < 3 || text.length > 80) {
        await this.sendMessage(chatId, "⚠️ Nomi 3–80 belgi bo‘lsin.");
        return;
      }
      this.setSession(userId, "admin:prod_add_price", {
        ...session.data,
        title: text,
      });
      await this.sendMessage(chatId, "Narxini so‘mda kiriting (masalan: 15000):");
      return;
    }
    if (session.state === "admin:prod_add_price") {
      let price: number;
      try {
        price = parsePositiveInt(text, "Narx", 100, MAX_ORDER_UZS);
      } catch (err) {
        await this.sendMessage(chatId, `⚠️ ${(err as Error).message}`);
        return;
      }
      const p = this.store.createProduct({
        category: session.data.category,
        title: session.data.title,
        price_uzs: price,
      });
      this.store.logAudit(userId, "create_product", `${p.id}:${p.title}`);
      this.clearSession(userId);
      await this.sendMessage(chatId, `✅ <b>${escHtml(p.title)}</b> (${fmtNum(p.price_uzs)} so‘m) qo‘shildi!`, {
        reply_markup: this.adminMenuKeyboard(),
      });
      return;
    }
    if (session.state === "admin:broadcast") {
      this.clearSession(userId);
      const userIds = this.store.getAllUserIds();
      let sent = 0;
      for (const uid of userIds) {
        const res = await this.sendMessage(uid, text).catch(() => null);
        if (res?.ok) sent++;
      }
      this.store.logAudit(userId, "broadcast", `${sent}/${userIds.length}`);
      await this.sendMessage(
        chatId,
        `📢 Rassilka yakunlandi: <b>${sent}/${userIds.length}</b> foydalanuvchiga yuborildi.`,
        { reply_markup: this.adminMenuKeyboard() }
      );
      return;
    }
    if (session.state === "admin:rent_add_title") {
      this.setSession(userId, "admin:rent_add_address", { title: text });
      await this.sendMessage(chatId, "NFT TON manzilini kiriting:");
      return;
    }
    if (session.state === "admin:rent_add_address") {
      if (!isValidTonAddress(text)) {
        await this.sendMessage(chatId, "⚠️ TON manzili noto‘g‘ri. Qayta kiriting:");
        return;
      }
      this.setSession(userId, "admin:rent_add_price", {
        ...session.data,
        address: text,
      });
      await this.sendMessage(chatId, "Kunlik ijara narxini TON’da kiriting (masalan: 0.5):");
      return;
    }
    if (session.state === "admin:rent_add_price") {
      const nano = parseTonAmount(text);
      if (nano === null || nano > MAX_NANO_TON) {
        await this.sendMessage(chatId, "⚠️ Narxni TON’da to‘g‘ri kiriting (masalan: 0.5):");
        return;
      }
      try {
        this.store.createNft(session.data.title, session.data.address, nano);
      } catch {
        this.clearSession(userId);
        await this.sendMessage(chatId, "⚠️ Bu NFT manzili allaqachon mavjud.", {
          reply_markup: this.adminMenuKeyboard(),
        });
        return;
      }
      this.clearSession(userId);
      await this.sendMessage(chatId, "✅ Yangi NFT ijaraga qo‘shildi!", {
        reply_markup: this.adminMenuKeyboard(),
      });
    }
  }
}
