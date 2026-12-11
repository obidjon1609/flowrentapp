import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BotPublicStatus, OrderRecord, NftRentalRecord } from "../shared/types.ts";
import type { AppConfig } from "./config.ts";
import {
  EFFECT_CELEBRATION,
  ce,
  stripCustomEmojisHtml,
  stripKeyboardCustomEmojis,
} from "./customEmojis.ts";
import type { OrderFulfillmentService } from "./fulfillment.ts";
import type { ApilarimService, FragmentService, GifterService, TonService } from "./services.ts";
import type { SqliteStore } from "./sqliteStore.ts";
import { BotHandlers } from "./botHandlers.ts";

function isEmojiFallbackError(description: string | undefined): boolean {
  const msg = String(description || "").toLowerCase();
  return [
    "custom_emoji",
    "emoji",
    "icon_custom_emoji_id",
    "button_icon",
    "premium",
    "document_invalid",
    "style",
  ].some((token) => msg.includes(token));
}

export class TelegramBotService {
  private config: AppConfig;
  private botToken: string;
  private configuredWebappUrl: string;
  private observedOrigin = "";
  private usePollingEnv: string;
  private webhookSecret: string;

  public botInfo: { id: number; username: string; first_name: string } | null = null;
  public menuSyncedUrl = "";
  public webhookRegisteredUrl = "";
  public mode: BotPublicStatus["mode"] = "unconfigured";
  public lastError = "";
  private _started = false;
  private _pollActive = false;
  private _pollOffset = 0;
  private _syncInFlight: Promise<BotPublicStatus> | null = null;
  public handlers: BotHandlers;

  private store: SqliteStore;

  constructor(
    config: AppConfig,
    deps: {
      store: SqliteStore;
      tonService: TonService;
      gifterService: GifterService;
      apilarim: ApilarimService;
      fulfillment: OrderFulfillmentService;
      fragmentService?: FragmentService;
    }
  ) {
    this.config = config;
    this.store = deps.store;
    this.botToken = config.botToken || "";
    this.configuredWebappUrl = (config.webappUrl || "").replace(/\/+$/, "");
    this.usePollingEnv = config.botUsePolling || "";
    this.webhookSecret =
      config.telegramWebhookSecret ||
      crypto
        .createHash("sha256")
        .update(`fstars:${this.botToken}`)
        .digest("hex")
        .slice(0, 32);
    this.handlers = new BotHandlers(this, { ...deps, config });
    deps.fulfillment.setNotifier(this);
  }

  isConfigured(): boolean {
    return Boolean(this.botToken);
  }

  observeRequestOrigin(req: { headers?: Record<string, unknown>; protocol?: string; get?: (k: string) => string | undefined }): void {
    const rawHost = String(
      req.headers?.["x-forwarded-host"] || req.get?.("host") || ""
    )
      .split(",")[0]
      .trim();
    const rawProto = String(
      req.headers?.["x-forwarded-proto"] || req.protocol || "https"
    )
      .split(",")[0]
      .trim();
    if (!rawHost) return;
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(rawHost)) return;
    const scheme = rawProto === "http" ? "https" : rawProto || "https";
    this.observedOrigin = `${scheme}://${rawHost}`.replace(/\/+$/, "");
  }

  getWebAppUrl(): string {
    return this.configuredWebappUrl || this.observedOrigin || "";
  }

  buildViewUrl(view = ""): string {
    const base = this.getWebAppUrl();
    if (!base) return "";
    if (!view) return base;
    return `${base}/?view=${encodeURIComponent(view)}`;
  }

  verifyWebhookSecret(headerToken: unknown): boolean {
    if (!this.webhookSecret) return true;
    return String(headerToken || "") === this.webhookSecret;
  }

  async callApi(
    method: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 15000
  ): Promise<{ ok: boolean; result?: any; description?: string }> {
    if (!this.botToken) {
      return { ok: false, description: "BOT_TOKEN not configured" };
    }
    try {
      const resp = await fetch(
        `https://api.telegram.org/bot${this.botToken}/${method}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
      return (await resp.json()) as {
        ok: boolean;
        result?: any;
        description?: string;
      };
    } catch (err) {
      return { ok: false, description: String(err) };
    }
  }

  async safeSendMessage(
    chatId: number | string,
    text: string,
    extra: Record<string, unknown> = {}
  ): Promise<{ ok: boolean; result?: any; description?: string }> {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      parse_mode: "HTML",
      ...extra,
      text,
    };
    const res = await this.callApi("sendMessage", payload);
    if (res.ok) return res;

    if (payload.message_effect_id && String(res.description || "").toLowerCase().includes("effect")) {
      const retryPayload = { ...payload };
      delete retryPayload.message_effect_id;
      const retryRes = await this.callApi("sendMessage", retryPayload);
      if (retryRes.ok) return retryRes;
    }

    if (isEmojiFallbackError(res.description)) {
      const cleanPayload: Record<string, unknown> = {
        ...payload,
        text: stripCustomEmojisHtml(text),
      };
      delete cleanPayload.message_effect_id;
      if (cleanPayload.reply_markup && typeof cleanPayload.reply_markup === "object") {
        cleanPayload.reply_markup = stripKeyboardCustomEmojis(
          cleanPayload.reply_markup as Record<string, unknown>
        );
      }
      return this.callApi("sendMessage", cleanPayload);
    }

    return res;
  }

  async safeEditMessageText(
    chatId: number | string,
    messageId: number,
    text: string,
    extra: Record<string, unknown> = {}
  ): Promise<{ ok: boolean; result?: any; description?: string }> {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      ...extra,
      text,
    };
    const res = await this.callApi("editMessageText", payload);
    if (res.ok) return res;
    if (String(res.description || "").toLowerCase().includes("message is not modified")) {
      return { ok: true };
    }
    if (isEmojiFallbackError(res.description)) {
      const cleanPayload: Record<string, unknown> = {
        ...payload,
        text: stripCustomEmojisHtml(text),
      };
      if (cleanPayload.reply_markup && typeof cleanPayload.reply_markup === "object") {
        cleanPayload.reply_markup = stripKeyboardCustomEmojis(
          cleanPayload.reply_markup as Record<string, unknown>
        );
      }
      return this.callApi("editMessageText", cleanPayload);
    }
    return res;
  }

  async sendDailyBackup(): Promise<void> {
    if (!this.isConfigured() || !this.config.primaryAdminId) return;
    const tmpPath = path.join(os.tmpdir(), `fstars_daily_${process.pid}_${Date.now()}.db`);
    try {
      await this.store.createBackupSnapshot(tmpPath);
      const buf = fs.readFileSync(tmpPath);
      const today = new Date().toISOString().slice(0, 10);
      await this.sendMediaBuffer(
        this.config.primaryAdminId,
        buf,
        "bot_daily_backup.db",
        false,
        `${ce("inbox")} Kunlik avtomatik baza nusxasi (${today})`
      ).catch(async () => {
        await this.sendMediaBuffer(
          this.config.primaryAdminId,
          buf,
          "bot_daily_backup.db",
          false,
          `📥 Kunlik avtomatik baza nusxasi (${today})`
        );
      });
    } catch {
      // ignore backup failure on scheduled run
    } finally {
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
      }
    }
  }

  async sendMediaBuffer(
    chatId: number | string,
    fileBuffer: Buffer,
    filename: string,
    isPhoto: boolean,
    caption: string,
    replyMarkup?: Record<string, unknown>
  ): Promise<{ ok: boolean; result?: any }> {
    if (!this.botToken) return { ok: false };
    const method = isPhoto ? "sendPhoto" : "sendDocument";
    const field = isPhoto ? "photo" : "document";
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("parse_mode", "HTML");
    if (caption) form.append("caption", caption);
    if (replyMarkup) form.append("reply_markup", JSON.stringify(replyMarkup));
    const blob = new Blob([new Uint8Array(fileBuffer)]);
    form.append(field, blob, filename);
    const resp = await fetch(
      `https://api.telegram.org/bot${this.botToken}/${method}`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20000),
      }
    );
    return resp.json().catch(() => ({ ok: false })) as Promise<{
      ok: boolean;
      result?: any;
    }>;
  }

  async start(): Promise<void> {
    if (this._started) return;
    this._started = true;
    if (!this.isConfigured()) {
      this.mode = "unconfigured";
      return;
    }
    try {
      const me = await this.callApi("getMe");
      if (!me?.ok || !me.result?.username) {
        this.mode = "error";
        this.lastError = me.description || "getMe failed";
        return;
      }
      this.botInfo = {
        id: Number(me.result.id),
        username: String(me.result.username),
        first_name: String(me.result.first_name || "FStars Bot"),
      };
      await this.syncTelegramSetup();
    } catch (err) {
      this.lastError = (err as Error)?.message || "Bot start failed";
      this.mode = "error";
    }
  }

  async syncTelegramSetup(): Promise<BotPublicStatus> {
    if (!this.isConfigured()) return this.getPublicStatus();
    if (this._syncInFlight) return this._syncInFlight;
    this._syncInFlight = (async () => {
      try {
        if (!this.botInfo) {
          const me = await this.callApi("getMe");
          if (me?.ok && me.result) {
            this.botInfo = {
              id: Number(me.result.id),
              username: String(me.result.username),
              first_name: String(me.result.first_name || "FStars Bot"),
            };
          }
        }

        await this.callApi("setMyCommands", {
          commands: [
            { command: "start", description: "FStars Market ilovasini ochish" },
            { command: "shop", description: "FStars WebApp do‘koni" },
            { command: "stars", description: "Telegram Stars (Post va Hisobga)" },
            { command: "premium", description: "Telegram Premium va SMM" },
            { command: "gifts", description: "Oddiy giftlar katalogi" },
            { command: "smm", description: "SMM va kanal xizmatlari" },
            { command: "rent", description: "NFT Gift ijarasi" },
            { command: "nft", description: "NFT Gift sotuvi" },
            { command: "fragment", description: "Fragment NFT katalogi" },
            { command: "orders", description: "Kabinet va buyurtmalar" },
            { command: "top", description: "Top-10 xaridorlar" },
            { command: "ref", description: "Hamkorlik dasturi" },
            { command: "ad", description: "Admin boshqaruv paneli" },
            { command: "help", description: "Yordam va qo‘llanma" },
          ],
        });

        const webappUrl = this.getWebAppUrl();
        if (webappUrl) {
          const menuRes = await this.callApi("setChatMenuButton", {
            menu_button: {
              type: "web_app",
              text: "Market",
              web_app: { url: webappUrl },
            },
          });
          if (menuRes?.ok) this.menuSyncedUrl = webappUrl;
        }

        const forcePolling =
          this.usePollingEnv === "1" || this.usePollingEnv === "true";
        const forceWebhook =
          this.usePollingEnv === "0" || this.usePollingEnv === "false";
        const canWebhook = Boolean(this.configuredWebappUrl) && !forcePolling;

        if (canWebhook || (forceWebhook && webappUrl)) {
          const targetWebhook = `${webappUrl || this.configuredWebappUrl}/api/telegram/webhook`;
          const wh = await this.callApi("setWebhook", {
            url: targetWebhook,
            secret_token: this.webhookSecret,
            allowed_updates: ["message", "callback_query", "pre_checkout_query"],
          });
          if (wh?.ok) {
            this.stopPolling();
            this.webhookRegisteredUrl = targetWebhook;
            this.mode = "webhook";
            this.lastError = "";
            return this.getPublicStatus();
          }
        }

        await this.callApi("deleteWebhook", { drop_pending_updates: false }).catch(
          () => {}
        );
        this.webhookRegisteredUrl = "";
        this.startPolling();
        this.mode = "polling";
        this.lastError = "";
      } catch (err) {
        this.lastError = (err as Error)?.message || "Sync failed";
      } finally {
        this._syncInFlight = null;
      }
      return this.getPublicStatus();
    })();
    return this._syncInFlight;
  }

  startPolling(): void {
    if (this._pollActive || !this.isConfigured()) return;
    this._pollActive = true;
    const loop = async () => {
      while (this._pollActive) {
        try {
          const res = await this.callApi(
            "getUpdates",
            {
              offset: this._pollOffset,
              timeout: 25,
              allowed_updates: ["message", "callback_query", "pre_checkout_query"],
            },
            32000
          );
          if (res?.ok && Array.isArray(res.result)) {
            for (const update of res.result) {
              if (typeof update.update_id === "number") {
                this._pollOffset = Math.max(
                  this._pollOffset,
                  update.update_id + 1
                );
              }
              await this.handleUpdate(update).catch(() => {});
            }
          } else {
            await new Promise((r) => setTimeout(r, 3000));
          }
        } catch {
          await new Promise((r) => setTimeout(r, 3500));
        }
      }
    };
    loop();
  }

  stopPolling(): void {
    this._pollActive = false;
  }

  async handleUpdate(update: Record<string, unknown>): Promise<void> {
    if (!update || typeof update !== "object") return;
    await this.handlers.handleUpdate(update);
  }

  async notifyAdminsWebAppReceipt(
    order: OrderRecord,
    fileBuffer: Buffer,
    ext: string,
    isPhoto: boolean,
    uploader: { username?: string | null }
  ): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.notifyAdminsWebAppReceipt(
      order,
      fileBuffer,
      ext,
      isPhoto,
      uploader
    );
  }

  async notifyAdminsManualOrder(order: OrderRecord): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.notifyAdminsManualOrder(order);
  }

  async notifyAdminsRentalTx(rental: NftRentalRecord): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.notifyAdminsRentalTx(rental);
  }

  async notifyAdminsRentalAccountLink(rental: NftRentalRecord): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.notifyAdminsRentalAccountLink(rental);
  }

  async notifyAdminsRentalExpiry(rental: NftRentalRecord): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.notifyAdminsRentalExpiry(rental);
  }

  async syncModerationStatus(
    order: OrderRecord,
    footerHtml: string
  ): Promise<void> {
    if (!this.isConfigured()) return;
    await this.handlers.syncAdminModerationCaptions(order, footerHtml);
  }

  async awardReferralBonus(userId: number, amountUzs: number): Promise<number> {
    return this.handlers.awardReferralBonus(userId, amountUzs);
  }

  async notifyUserText(
    userId: number,
    htmlText: string,
    view = "orders"
  ): Promise<void> {
    if (!this.isConfigured() || !Number.isInteger(Number(userId)) || Number(userId) <= 0) {
      return;
    }
    const webappUrl = view ? this.buildViewUrl(view) : "";
    await this.safeSendMessage(Number(userId), htmlText, {
      ...(webappUrl
        ? {
            reply_markup: {
              inline_keyboard: [
                [{ text: "📱 Market’da ko‘rish", web_app: { url: webappUrl } }],
              ],
            },
          }
        : {}),
    }).catch(() => {});
  }

  async notifyUserOrder(
    userId: number,
    title: string,
    summary: string
  ): Promise<void> {
    if (!this.isConfigured() || !Number.isInteger(userId) || userId <= 0) return;
    const esc = (s: string) =>
      String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const webappUrl = this.buildViewUrl("orders");
    await this.safeSendMessage(
      userId,
      `${ce("check")} <b>${esc(title)}</b>\n${esc(summary)}`,
      {
        message_effect_id: EFFECT_CELEBRATION,
        ...(webappUrl
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "👤 Kabinetda ko‘rish", web_app: { url: webappUrl } }],
                ],
              },
            }
          : {}),
      }
    ).catch(() => {});
  }

  getPublicStatus(): BotPublicStatus {
    const username = this.botInfo?.username || "";
    const webappUrl = this.getWebAppUrl();
    return {
      configured: this.isConfigured(),
      connected: Boolean(this.isConfigured() && this.botInfo),
      bot_username: username || null,
      bot_name: this.botInfo?.first_name || null,
      deep_link: username ? `https://t.me/${username}` : null,
      webapp_deep_link: username ? `https://t.me/${username}?startapp=stars` : null,
      webapp_url: webappUrl || null,
      menu_synced: Boolean(this.menuSyncedUrl && this.menuSyncedUrl === webappUrl),
      mode: this.mode,
      ...(this.lastError ? { last_error: this.lastError } : {}),
    };
  }
}
