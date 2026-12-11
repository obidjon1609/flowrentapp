import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import type { AuthUser, NftRentalRecord, OrderRecord, RentalNftRecord } from "./src/shared/types.ts";
import {
  AuthError,
  CATALOG_CATEGORIES,
  MAX_NANO_TON,
  MAX_ORDER_UZS,
  NANO_TON,
  PAYMENT_METHODS,
  RateLimiter,
  ValidationError,
  buildTonTransferLink,
  cleanTelegramUsername,
  formatTon,
  getPreviewFallbackUser,
  isValidTcLink,
  isValidTonAddress,
  isValidTxReference,
  parsePositiveInt,
  parseTelegramInitDataUnverified,
  parseTonAmount,
  uzsToNanoTon,
  uzsToStars,
  validateCatalogTarget,
  validatePostStarsInput,
  validateRentalRequest,
  validateTopupAmount,
  verifyTelegramInitData,
} from "./src/shared/validators.ts";
import { loadConfig } from "./src/server/config.ts";
import { OrderFulfillmentService } from "./src/server/fulfillment.ts";
import {
  ApilarimService,
  FragmentService,
  GifterService,
  TonService,
} from "./src/server/services.ts";
import { SqliteStore } from "./src/server/sqliteStore.ts";
import { TelegramBotService } from "./src/server/telegramBot.ts";
import { resolveTimezoneTheme } from "./src/server/timezoneTheme.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "To‘lov kutilmoqda",
  processing: "Jarayonda",
  completed: "Bajarildi",
  partial: "Qisman bajarildi",
  rejected: "Rad etildi",
  api_failed: "Xatolik (qaytarildi)",
  review: "Tekshiruvda",
  cancelled: "Bekor qilindi",
};

const RENTAL_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "TON to‘lov kutilmoqda",
  awaiting_review: "To‘lov tekshirilmoqda",
  awaiting_account_link: "tc:// havola kutilmoqda",
  install_pending: "Fragment’da o‘rnatilmoqda",
  active: "Faol ijara",
  removal_pending: "Muddat tugagan (olib tashlanmoqda)",
  completed: "Yakunlangan",
  expired: "Yakunlangan",
  cancelled: "Bekor qilindi",
};

const ADMIN_SETTING_INT_RANGES: Record<string, [number, number]> = {
  post_star_price_uzs: [100, 1_000_000],
  min_post_stars: [1, 10_000],
  stars_uzs_rate: [1, 1_000_000],
  ton_uzs_rate: [1, 10_000_000],
  price_markup_percent: [0, 500],
  ref_bonus_amount: [0, 1_000_000],
};

const ADMIN_SETTING_BOOL_KEYS = new Set([
  "ref_enabled",
  "auto_price_enabled",
  "ton_auto_verify",
  "apilarim_auto_fulfill",
]);

const ADMIN_SETTING_TEXT_KEYS = new Set([
  "card_holder",
  "support_username",
  "ton_wallet",
  "rent_ton_wallet",
]);

const config = loadConfig();
const store = new SqliteStore(config.dbPath);
const fragmentService = new FragmentService();
const tonService = new TonService(config.tonApiUrl, config.tonApiKey);
const gifterService = new GifterService(config.gifterApiUrl, config.gifterApiKey);
const apilarim = new ApilarimService(config.apilarimApiUrl, config.apilarimApiKey);
const fulfillment = new OrderFulfillmentService(store, gifterService, apilarim);
const telegramBot = new TelegramBotService(config, {
  store,
  tonService,
  gifterService,
  apilarim,
  fulfillment,
  fragmentService,
});

const writeLimiter = new RateLimiter(45, 60);
const startedAt = Date.now();

function getTonWallet(): string {
  return (
    store.getSetting("ton_wallet") ||
    store.getSetting("rent_ton_wallet") ||
    ""
  ).trim();
}

function isAdminUser(authUser: AuthUser): boolean {
  if (config.adminIds.length > 0) {
    return config.adminIds.includes(authUser.user_id);
  }
  return Boolean(authUser.is_dev_fallback);
}

function authenticate(req: Request): AuthUser {
  const authHeader = String(req.headers.authorization || "");
  const tmaToken = authHeader.startsWith("tma ")
    ? authHeader.slice(4).trim()
    : "";
  const initData =
    (req.headers["x-telegram-init-data"] as string | undefined) ||
    tmaToken ||
    (typeof req.query.initData === "string" ? req.query.initData : "");

  if (!initData) {
    return getPreviewFallbackUser(config.devUserId);
  }
  if (!config.botToken) {
    return parseTelegramInitDataUnverified(String(initData), config.devUserId);
  }
  try {
    const maxAge = config.webappDevMode ? 0 : 86400;
    return verifyTelegramInitData(String(initData), config.botToken, maxAge);
  } catch (err) {
    if (config.webappDevMode) {
      return parseTelegramInitDataUnverified(String(initData), config.devUserId);
    }
    throw err;
  }
}

function requireAdmin(req: Request): AuthUser {
  const authUser = authenticate(req);
  if (!isAdminUser(authUser)) {
    throw new ValidationError(
      "forbidden",
      "Bu bo‘lim faqat administratorlar uchun.",
      403
    );
  }
  return authUser;
}

function enforceRateLimit(userId: number, scope: string): void {
  if (!writeLimiter.check(`${scope}:${userId}`)) {
    throw new ValidationError(
      "rate_limited",
      "So‘rovlar juda tez yuborildi. Iltimos, biroz kuting.",
      429
    );
  }
}

function detectReceiptKind(
  buffer: Buffer,
  contentType = "",
  filename = ""
): { ext: string; isPhoto: boolean } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", isPhoto: true };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { ext: "png", isPhoto: true };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", isPhoto: true };
  }
  if (buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return { ext: "pdf", isPhoto: false };
  }
  const lowerCt = contentType.toLowerCase();
  const lowerName = filename.toLowerCase();
  if (
    (lowerCt === "application/pdf" || lowerName.endsWith(".pdf")) &&
    buffer.subarray(0, 1024).includes("%PDF")
  ) {
    return { ext: "pdf", isPhoto: false };
  }
  return null;
}

function serializeOrder(order: OrderRecord) {
  const amountUzs = Number(order.amount_uzs);
  const starsRate = store.getIntSetting("stars_uzs_rate", 250);
  const tonRate = store.getIntSetting("ton_uzs_rate", 35000);
  const wallet = getTonWallet();
  const amountNano = wallet ? uzsToNanoTon(amountUzs, tonRate) : 0;
  return {
    order_uid: order.order_uid,
    order_type: order.order_type,
    item_title: order.item_title || order.order_type,
    target: order.target,
    quantity: Number(order.quantity),
    amount_uzs: amountUzs,
    payment_method: order.payment_method,
    has_receipt: Boolean(order.receipt_file_id),
    status: order.status,
    status_label: ORDER_STATUS_LABELS[order.status] || order.status,
    created_at: order.created_at,
    stars_amount: uzsToStars(amountUzs, starsRate),
    ton_amount: amountNano ? formatTon(amountNano) : null,
    ton_url: wallet ? buildTonTransferLink(wallet, amountNano, order.order_uid) : null,
    ton_wallet: wallet || null,
  };
}

function serializeAdminOrder(
  order: OrderRecord & { username?: string | null; full_name?: string | null }
) {
  return {
    ...serializeOrder(order),
    user_id: Number(order.user_id),
    username: order.username || null,
    full_name: order.full_name || null,
    processed_by: order.processed_by ?? null,
    external_order_id: order.external_order_id || null,
  };
}

function serializeRental(rental: NftRentalRecord) {
  return {
    id: Number(rental.id),
    rental_uid: rental.rental_uid,
    nft_id: Number(rental.nft_id),
    nft_title: rental.nft_title || "",
    nft_address: rental.nft_address || "",
    duration_days: Number(rental.duration_days),
    amount_nano: Number(rental.amount_nano),
    amount_ton: formatTon(rental.amount_nano),
    wallet_address: rental.wallet_address,
    ton_url: buildTonTransferLink(
      rental.wallet_address,
      rental.amount_nano,
      rental.rental_uid
    ),
    has_tx: Boolean(rental.payment_tx),
    has_account_link: Boolean(rental.account_link),
    status: rental.status,
    status_label: RENTAL_STATUS_LABELS[rental.status] || rental.status,
    created_at: rental.created_at,
    activated_at: rental.activated_at,
    expires_at: rental.expires_at,
  };
}

function serializeAdminNft(
  nft: RentalNftRecord,
  busyIds: Set<number>,
  tonRate: number
) {
  const dailyNano = Number(nft.daily_price_nano);
  return {
    id: Number(nft.id),
    title: nft.title,
    nft_address: nft.nft_address,
    daily_price_nano: dailyNano,
    daily_price_ton: formatTon(dailyNano),
    daily_price_uzs: Math.round((dailyNano / NANO_TON) * tonRate),
    is_active: Boolean(nft.is_active),
    busy: busyIds.has(Number(nft.id)),
  };
}

async function buildPaymentPayload(order: OrderRecord, paymentMethod: string) {
  const orderUid = order.order_uid;
  const amountUzs = Number(order.amount_uzs);
  const starsRate = store.getIntSetting("stars_uzs_rate", 250);
  const tonRate = store.getIntSetting("ton_uzs_rate", 35000);

  if (paymentMethod === "telegram_stars") {
    const starsAmount = uzsToStars(amountUzs, starsRate);
    if (!config.botToken) {
      throw new ValidationError(
        "stars_invoice_failed",
        "Telegram Stars to‘lov havolasi uchun BOT_TOKEN sozlanmagan.",
        502
      );
    }
    try {
      const resp = await fetch(
        `https://api.telegram.org/bot${config.botToken}/createInvoiceLink`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: String(order.item_title || `Buyurtma ${orderUid}`).slice(0, 32),
            description: `${order.order_type} | ${amountUzs.toLocaleString("en-US")} so‘m`.slice(
              0,
              255
            ),
            payload: `order:${orderUid}`,
            provider_token: "",
            currency: "XTR",
            prices: [{ label: "Telegram Stars", amount: starsAmount }],
          }),
          signal: AbortSignal.timeout(10000),
        }
      );
      const data = (await resp.json()) as { ok?: boolean; result?: string };
      if (!data?.ok || !data?.result) {
        throw new Error("createInvoiceLink failed");
      }
      return {
        method: "telegram_stars",
        invoice_link: data.result,
        stars_amount: starsAmount,
      };
    } catch {
      throw new ValidationError(
        "stars_invoice_failed",
        "Telegram Stars to‘lov havolasini yaratib bo‘lmadi.",
        502
      );
    }
  }

  if (paymentMethod === "ton") {
    const wallet = getTonWallet();
    if (!wallet) {
      throw new ValidationError("ton_not_configured", "TON hamyoni sozlanmagan.", 400);
    }
    const amountNano = uzsToNanoTon(amountUzs, tonRate);
    return {
      method: "ton",
      wallet,
      amount_nano: amountNano,
      amount_ton: formatTon(amountNano),
      comment: orderUid,
      ton_url: buildTonTransferLink(wallet, amountNano, orderUid),
    };
  }

  return {
    method: "p2p_card",
    card_number: store.getSetting("card_number", "8600 0000 0000 0000"),
    card_holder: store.getSetting("card_holder", "Admin Name"),
    amount_uzs: amountUzs,
  };
}

function validateAdminSetting(key: string, rawValue: unknown): string {
  const value = String(rawValue ?? "").trim();
  if (key in ADMIN_SETTING_INT_RANGES) {
    const [lo, hi] = ADMIN_SETTING_INT_RANGES[key];
    return String(parsePositiveInt(value, key, lo, hi));
  }
  if (ADMIN_SETTING_BOOL_KEYS.has(key)) {
    if (value !== "0" && value !== "1") {
      throw new ValidationError("invalid_value", `${key} faqat 0 yoki 1 bo‘lishi kerak.`);
    }
    return value;
  }
  if (key === "ref_bonus_type") {
    if (value !== "purchase" && value !== "register") {
      throw new ValidationError("invalid_value", "ref_bonus_type: purchase yoki register.");
    }
    return value;
  }
  if (key === "card_number") {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 12 || digits.length > 19) {
      throw new ValidationError(
        "invalid_value",
        "Karta raqami 12–19 raqamdan iborat bo‘lsin."
      );
    }
    return value.slice(0, 32);
  }
  if (key === "ton_wallet" || key === "rent_ton_wallet") {
    if (value && !isValidTonAddress(value)) {
      throw new ValidationError("invalid_value", `${key}: TON manzili noto‘g‘ri.`);
    }
    return value.slice(0, 128);
  }
  if (ADMIN_SETTING_TEXT_KEYS.has(key)) {
    if (value.length > 80) {
      throw new ValidationError("invalid_value", `${key} 80 belgidan oshmasin.`);
    }
    return value;
  }
  throw new ValidationError("unknown_setting", "Noma‘lum sozlama kaliti.", 404);
}

function sendUpstreamResult(res: Response, data: Record<string, any>) {
  if (data && data.ok) {
    return res.json(data);
  }
  const status = Number(data?.httpStatus) || 400;
  return res.status(status >= 400 && status < 600 ? status : 400).json({
    ok: false,
    code: data?.code || "API_ERROR",
    message: data?.message || "API so‘rovida xatolik yuz berdi.",
    error: {
      code: data?.code || "API_ERROR",
      message: data?.message || "API so‘rovida xatolik yuz berdi.",
    },
    ...(data?.result ? { result: data.result } : {}),
  });
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  if (req.path !== "/api/telegram/webhook") {
    telegramBot.observeRequestOrigin(req);
  }
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RECEIPT_BYTES },
});

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

app.get("/health", (req, res) => {
  const theme = resolveTimezoneTheme(
    typeof req.query.tz === "string" ? req.query.tz : null
  );
  res.json({
    ok: true,
    status: "healthy",
    db: "sqlite",
    uptime_seconds: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
    timezone: theme.timezone,
    season: theme.season,
  });
});

// ----- Unified Bootstrap -----
app.get(
  "/api/bootstrap",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const initialBalance = authUser.is_dev_fallback ? 250000 : 0;
    const { user } = store.getOrCreateUser(
      authUser.user_id,
      authUser.username,
      authUser.full_name,
      initialBalance
    );
    const pendingOrders = store.countUserPendingOrders(authUser.user_id);
    const activeRentals = store.countUserActiveRentals(authUser.user_id);
    const pendingRental = store.getUserPendingRental(authUser.user_id);
    const botStatus = telegramBot.getPublicStatus();
    const botUsername = botStatus.bot_username || "fstars_bot";
    const tonWallet = getTonWallet();
    const cardNumber = store.getSetting("card_number", "8600 0000 0000 0000");
    const cardHolder = store.getSetting("card_holder", "Admin Name");
    const refEnabled = store.getSetting("ref_enabled", "1") === "1";
    const refBonusType = store.getSetting("ref_bonus_type", "purchase");
    const refBonusAmount = store.getIntSetting("ref_bonus_amount", 5);
    const theme = resolveTimezoneTheme(
      typeof req.query.tz === "string" ? req.query.tz : null
    );

    const products = store.getActiveCatalog().map((p) => ({
      id: Number(p.id),
      category: p.category,
      api_code: p.api_code,
      title: p.title,
      price_uzs: Number(p.price_uzs),
    }));

    const tonRate = store.getIntSetting("ton_uzs_rate", 35000);
    const rentNfts = store.getNfts(true).map((n) => ({
      id: Number(n.id),
      title: n.title,
      nft_address: n.nft_address,
      daily_price_nano: Number(n.daily_price_nano),
      daily_price_ton: formatTon(n.daily_price_nano),
      daily_price_uzs: Math.round((Number(n.daily_price_nano) / NANO_TON) * tonRate),
    }));

    res.json({
      ok: true,
      user: {
        user_id: Number(user.user_id),
        username: user.username,
        full_name: user.full_name || authUser.full_name,
        photo_url: authUser.photo_url,
        is_premium: authUser.is_premium,
        is_admin: isAdminUser(authUser),
        balance: Math.round(Number(user.balance || 0)),
        total_spent: Math.round(Number(user.total_spent || 0)),
        referrals_count: Number(user.referrals_count || 0),
        pending_orders: pendingOrders,
        active_rentals: activeRentals,
      },
      referral: {
        enabled: refEnabled,
        bonus_type: refBonusType,
        bonus_amount: refBonusAmount,
        link: `https://t.me/${botUsername}?start=ref_${authUser.user_id}`,
      },
      rates: {
        post_star_price_uzs: store.getIntSetting("post_star_price_uzs", 250),
        min_post_stars: store.getIntSetting("min_post_stars", 1),
        stars_uzs_rate: store.getIntSetting("stars_uzs_rate", 250),
        ton_uzs_rate: tonRate,
      },
      payment_methods: {
        balance: true,
        p2p_card: {
          enabled: true,
          card_number: cardNumber,
          card_holder: cardHolder,
        },
        telegram_stars: {
          enabled: Boolean(config.botToken),
          rate_uzs: store.getIntSetting("stars_uzs_rate", 250),
        },
        ton: {
          enabled: Boolean(tonWallet),
          wallet: tonWallet || null,
          rate_uzs: tonRate,
        },
      },
      integrations: {
        apilarim_configured: apilarim.isConfigured(),
        apilarim_auto_fulfill: store.getSetting("apilarim_auto_fulfill", "1") === "1",
        gifter_configured: gifterService.isConfigured(),
        auto_price_enabled: store.getSetting("auto_price_enabled", "1") === "1",
      },
      products,
      rent_nfts: rentNfts,
      pending_rental: pendingRental ? serializeRental(pendingRental) : null,
      support_username: store.getSetting("support_username", "@admin"),
      bot: botStatus,
      theme,
    });
  })
);

// ----- Orders & Payments (fstars v1 + v2 unified) -----
app.get("/api/orders", (req, res) => {
  const authUser = authenticate(req);
  const orders = store.getUserOrders(authUser.user_id, 40);
  const rentals = store.getUserRentals(authUser.user_id, 20);
  res.json({
    ok: true,
    orders: orders.map(serializeOrder),
    rentals: rentals.map(serializeRental),
  });
});

app.post(
  "/api/orders",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "create_order");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { user } = store.getOrCreateUser(
      authUser.user_id,
      authUser.username,
      authUser.full_name,
      authUser.is_dev_fallback ? 250000 : 0
    );

    const orderType = String(body.order_type || "").trim();
    const paymentMethod = String(body.payment_method || "p2p_card").trim();
    if (!PAYMENT_METHODS.has(paymentMethod)) {
      throw new ValidationError("invalid_payment_method", "Noto‘g‘ri to‘lov usuli.");
    }

    let target: string;
    let qty: number;
    let amountUzs: number;
    let itemTitle: string;

    if (orderType === "post_stars") {
      const minStars = store.getIntSetting("min_post_stars", 1);
      const unitPrice = store.getIntSetting("post_star_price_uzs", 250);
      const [link, parsedQty] = validatePostStarsInput(
        String(body.link || body.target || ""),
        body.quantity,
        minStars
      );
      amountUzs = parsedQty * unitPrice;
      if (amountUzs <= 0 || amountUzs > MAX_ORDER_UZS) {
        throw new ValidationError("out_of_range", "Buyurtma summasi limitdan oshdi.");
      }
      target = link;
      qty = parsedQty;
      itemTitle = `${qty} ta Post Stars`;
    } else if (orderType === "topup") {
      if (paymentMethod === "balance") {
        throw new ValidationError(
          "invalid_payment_method",
          "Hisob to‘ldirishni balansdan to‘lab bo‘lmaydi."
        );
      }
      amountUzs = validateTopupAmount(body.amount_uzs);
      target = "balance";
      qty = 1;
      itemTitle = "Hisobni to‘ldirish";
    } else if (CATALOG_CATEGORIES.has(orderType as any)) {
      const productId = parsePositiveInt(body.product_id, "Mahsulot ID");
      const product = store.getProductById(productId);
      if (!product || !product.is_active || product.category !== orderType) {
        throw new ValidationError(
          "product_not_found",
          "Tanlangan xizmat topilmadi yoki faol emas.",
          404
        );
      }
      target = validateCatalogTarget(
        orderType,
        String(body.target || ""),
        authUser.user_id,
        authUser.username
      );
      qty = 1;
      amountUzs = Number(product.price_uzs);
      itemTitle = String(product.title);
    } else {
      throw new ValidationError("invalid_order_type", "Noto‘g‘ri xizmat turi.");
    }

    if (paymentMethod === "balance" && Number(user.balance) < amountUzs) {
      throw new ValidationError(
        "insufficient_balance",
        "Balansingizda mablag‘ yetarli emas. Hisobni to‘ldiring yoki boshqa to‘lov usulini tanlang."
      );
    }
    if (paymentMethod === "ton" && !getTonWallet()) {
      throw new ValidationError("ton_not_configured", "TON hamyoni sozlanmagan.");
    }

    const orderUid = SqliteStore.generateOrderUid();
    const order = store.createOrder({
      order_uid: orderUid,
      user_id: authUser.user_id,
      order_type: orderType,
      target,
      quantity: qty,
      amount_uzs: amountUzs,
      payment_method: paymentMethod === "balance" ? "p2p_card" : paymentMethod,
      status: "pending",
      item_title: itemTitle,
    });

    if (paymentMethod === "balance") {
      const paid = store.payOrderFromBalance(orderUid, authUser.user_id, amountUzs);
      if (!paid) {
        store.cancelPendingOrder(orderUid, authUser.user_id);
        throw new ValidationError(
          "insufficient_balance",
          "Balansdan yechishda xatolik yuz berdi.",
          409
        );
      }
      const updatedOrder = await fulfillment.fulfillPaidOrder(order, {
        alreadyCountedSpent: true,
      });
      const freshUser = store.getUserById(authUser.user_id);
      return res.json({
        ok: true,
        order: serializeOrder(updatedOrder),
        payment: { method: "balance", paid: true },
        balance: freshUser ? Math.round(Number(freshUser.balance)) : 0,
      });
    }

    const paymentInfo = await buildPaymentPayload(order, paymentMethod);
    res.json({
      ok: true,
      order: serializeOrder(order),
      payment: paymentInfo,
    });
  })
);

function loadUserOrder(req: Request, authUser: AuthUser): OrderRecord {
  const order = store.getOrderByUid(String(req.params.order_uid));
  if (!order || Number(order.user_id) !== authUser.user_id) {
    throw new ValidationError("order_not_found", "Buyurtma topilmadi.", 404);
  }
  return order;
}

app.post(
  "/api/orders/:order_uid/pay-balance",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "pay_balance");
    const order = loadUserOrder(req, authUser);
    if (order.status !== "pending" || order.order_type === "topup") {
      throw new ValidationError("invalid_state", "Bu buyurtmani balansdan to‘lab bo‘lmaydi.");
    }
    if (order.receipt_file_id) {
      throw new ValidationError("receipt_already_sent", "Chek allaqachon yuborilgan.");
    }
    const amountUzs = Number(order.amount_uzs);
    const paid = store.payOrderFromBalance(order.order_uid, authUser.user_id, amountUzs);
    if (!paid) {
      throw new ValidationError(
        "insufficient_balance",
        "Balansingizda mablag‘ yetarli emas.",
        409
      );
    }
    const updatedOrder = await fulfillment.fulfillPaidOrder(order, {
      alreadyCountedSpent: true,
    });
    const freshUser = store.getUserById(authUser.user_id);
    res.json({
      ok: true,
      order: serializeOrder(updatedOrder),
      balance: freshUser ? Math.round(Number(freshUser.balance)) : 0,
    });
  })
);

app.post(
  "/api/orders/:order_uid/stars-invoice",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "stars_invoice");
    const order = loadUserOrder(req, authUser);
    if (order.status !== "pending") {
      throw new ValidationError("invalid_state", "Buyurtma allaqachon ko‘rib chiqilgan.");
    }
    const paymentInfo = await buildPaymentPayload(order, "telegram_stars");
    res.json({ ok: true, payment: paymentInfo });
  })
);

app.post(
  "/api/orders/:order_uid/verify-ton",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "verify_ton");
    const order = loadUserOrder(req, authUser);
    if (order.status !== "pending") {
      throw new ValidationError("already_processed", "Buyurtma allaqachon tasdiqlangan.");
    }
    const wallet = getTonWallet();
    if (!wallet) {
      throw new ValidationError("ton_not_configured", "TON hamyoni sozlanmagan.");
    }
    const tonRate = store.getIntSetting("ton_uzs_rate", 35000);
    const amountNano = uzsToNanoTon(Number(order.amount_uzs), tonRate);
    const txHash = await tonService.findMatchingPayment(
      wallet,
      amountNano,
      order.order_uid
    );
    if (!txHash) {
      return res.json({
        ok: false,
        verified: false,
        error: {
          code: "tx_not_found",
          message:
            "Tranzaksiya hali tarmoqda topilmadi. 10–20 soniyadan keyin qayta urining.",
        },
      });
    }
    const newStatus = order.order_type === "topup" ? "completed" : "processing";
    if (!store.markOrderPaidExternal(order.order_uid, "ton", txHash, newStatus)) {
      throw new ValidationError(
        "tx_already_used",
        "Ushbu tranzaksiya allaqachon ishlatilgan.",
        409
      );
    }
    const updated = await fulfillment.fulfillPaidOrder(order);
    const freshUser = store.getUserById(authUser.user_id);
    res.json({
      ok: true,
      verified: true,
      tx_hash: txHash,
      order: serializeOrder(updated),
      balance: freshUser ? Math.round(Number(freshUser.balance)) : 0,
    });
  })
);

app.post(
  "/api/orders/:order_uid/receipt",
  upload.single("receipt"),
  (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "upload_receipt");
    const order = loadUserOrder(req, authUser);
    if (order.status !== "pending" || order.receipt_file_id) {
      throw new ValidationError(
        "invalid_state",
        "Bu buyurtma uchun chek yuborib bo‘lmaydi yoki allaqachon yuborilgan."
      );
    }
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      throw new ValidationError("missing_file", "Chek fayli (rasm yoki PDF) tanlanmadi.");
    }
    const detected = detectReceiptKind(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );
    if (!detected) {
      throw new ValidationError(
        "invalid_file_type",
        "Faqat JPG, PNG, WEBP rasm yoki PDF chek yuborish mumkin."
      );
    }
    const digest = `webapp_${crypto
      .createHash("sha256")
      .update(req.file.buffer)
      .digest("hex")
      .slice(0, 40)}`;
    if (store.receiptExists(digest)) {
      throw new ValidationError(
        "duplicate_receipt",
        "Ushbu chek avval ishlatilgan! Yangi to‘lov chekini yuboring.",
        409
      );
    }
    if (!store.setOrderReceipt(order.order_uid, digest, digest)) {
      throw new ValidationError(
        "receipt_conflict",
        "Chek saqlanmadi (buyurtma holati o‘zgargan).",
        409
      );
    }
    const freshOrder = store.getOrderByUid(order.order_uid) || order;
    telegramBot
      .notifyAdminsWebAppReceipt(
        freshOrder,
        req.file.buffer,
        detected.ext,
        detected.isPhoto,
        authUser
      )
      .catch(() => {});
    res.json({ ok: true, order: serializeOrder(freshOrder) });
  }
);

app.post("/api/orders/:order_uid/cancel", (req, res) => {
  const authUser = authenticate(req);
  const order = loadUserOrder(req, authUser);
  if (!store.cancelPendingOrder(order.order_uid, authUser.user_id)) {
    throw new ValidationError("invalid_state", "Bu buyurtmani bekor qilib bo‘lmaydi.");
  }
  const fresh = store.getOrderByUid(order.order_uid) || order;
  res.json({ ok: true, order: serializeOrder(fresh) });
});

// ----- Fragment & Manual NFT Rent -----
app.get(
  "/api/fragment",
  asyncHandler(async (req, res) => {
    authenticate(req);
    let category = String(req.query.category || "all").trim();
    if (!["all", "gifts", "usernames", "numbers"].includes(category)) {
      category = "all";
    }
    const collection = String(req.query.collection || "").trim() || null;
    const search = String(req.query.search || "").trim().slice(0, 64);
    let sort = String(req.query.sort || "default").trim();
    if (!["default", "price_asc", "price_desc"].includes(sort)) sort = "default";
    const limit = Math.min(60, Math.max(1, Number(req.query.limit ?? 24) || 24));
    const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
    const data = await fragmentService.queryItems({
      category,
      collection,
      search,
      sort,
      limit,
      offset,
    });
    res.json(data);
  })
);

function loadUserRental(req: Request, authUser: AuthUser): NftRentalRecord {
  const rawId = String(req.params.rental_id);
  if (!/^\d+$/.test(rawId)) {
    throw new ValidationError("invalid_rental_id", "Ijara ID noto‘g‘ri.");
  }
  const rental = store.getRental(Number(rawId));
  if (!rental || Number(rental.user_id) !== authUser.user_id) {
    throw new ValidationError("rental_not_found", "Ijara buyurtmadi topilmadi.", 404);
  }
  return rental;
}

app.post("/api/rentals", (req, res) => {
  const authUser = authenticate(req);
  enforceRateLimit(authUser.user_id, "create_rental");
  store.getOrCreateUser(authUser.user_id, authUser.username, authUser.full_name, 0);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const [nftId, days] = validateRentalRequest(body.nft_id, body.duration_days);
  const wallet =
    store.getSetting("rent_ton_wallet").trim() ||
    store.getSetting("ton_wallet").trim() ||
    "UQCfStarsDemoRentWalletAddress000000000000000000000";
  const nft = store.getNft(nftId);
  if (!nft || !nft.is_active) {
    throw new ValidationError("nft_not_found", "Tanlangan NFT hozir mavjud emas.", 404);
  }
  const amountNano = Number(nft.daily_price_nano) * days;
  if (amountNano <= 0 || amountNano > MAX_NANO_TON) {
    throw new ValidationError("out_of_range", "Hisoblangan summa limitdan oshdi.");
  }
  const rental = store.createRental({
    rental_uid: SqliteStore.generateOrderUid(),
    user_id: authUser.user_id,
    nft_id: nftId,
    duration_days: days,
    amount_nano: amountNano,
    wallet_address: wallet,
  });
  if (!rental) {
    throw new ValidationError(
      "rental_conflict",
      "NFT band qilingan yoki sizda yakunlanmagan ijara mavjud.",
      409
    );
  }
  res.json({ ok: true, rental: serializeRental(rental) });
});

app.post("/api/rentals/:rental_id/submit-tx", (req, res) => {
  const authUser = authenticate(req);
  enforceRateLimit(authUser.user_id, "rental_tx");
  const rental = loadUserRental(req, authUser);
  const tx = String(req.body?.payment_tx || "").trim();
  if (!isValidTxReference(tx)) {
    throw new ValidationError(
      "invalid_tx",
      "Tranzaksiya hashini yoki tonviewer.com / tonscan.org havolasini kiriting."
    );
  }
  if (!store.submitRentalPaymentTx(rental.id, authUser.user_id, tx)) {
    throw new ValidationError(
      "tx_conflict",
      "Bu tranzaksiya allaqachon ishlatilgan yoki holat o‘zgargan.",
      409
    );
  }
  const updated = store.getRental(rental.id) || rental;
  telegramBot.notifyAdminsRentalTx(updated).catch(() => {});
  res.json({ ok: true, rental: serializeRental(updated) });
});

app.post(
  "/api/rentals/:rental_id/verify-ton",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "rental_verify_ton");
    const rental = loadUserRental(req, authUser);
    if (rental.status !== "awaiting_payment") {
      throw new ValidationError("invalid_state", "Bu ijara to‘lov kutish holatida emas.");
    }
    const txHash = await tonService.findMatchingPayment(
      rental.wallet_address,
      rental.amount_nano,
      rental.rental_uid
    );
    if (!txHash) {
      return res.json({
        ok: false,
        verified: false,
        error: {
          code: "tx_not_found",
          message:
            "TON tranzaksiyasi hali tarmoqda ko‘rinmadi. 10–20 soniyadan keyin qayta urining.",
        },
      });
    }
    if (!store.submitRentalPaymentTx(rental.id, authUser.user_id, txHash)) {
      throw new ValidationError("tx_conflict", "Tranzaksiya saqlanmadi.", 409);
    }
    const updated = store.getRental(rental.id) || rental;
    telegramBot.notifyAdminsRentalTx(updated).catch(() => {});
    res.json({ ok: true, verified: true, tx_hash: txHash, rental: serializeRental(updated) });
  })
);

app.post("/api/rentals/:rental_id/account-link", (req, res) => {
  const authUser = authenticate(req);
  enforceRateLimit(authUser.user_id, "rental_tc");
  const rental = loadUserRental(req, authUser);
  const accountLink = String(req.body?.account_link || "").trim();
  if (!isValidTcLink(accountLink)) {
    throw new ValidationError(
      "invalid_tc_link",
      "tc:// bilan boshlanadigan Telegram account havolasini kiriting."
    );
  }
  if (!store.submitRentalAccountLink(rental.id, authUser.user_id, accountLink)) {
    throw new ValidationError("invalid_state", "Ijara holati o‘zgargan.", 409);
  }
  const updated = store.getRental(rental.id) || rental;
  telegramBot.notifyAdminsRentalAccountLink(updated).catch(() => {});
  res.json({ ok: true, rental: serializeRental(updated) });
});

app.post("/api/rentals/:rental_id/cancel", (req, res) => {
  const authUser = authenticate(req);
  const rental = loadUserRental(req, authUser);
  if (!store.cancelUnpaidRental(rental.id, authUser.user_id)) {
    throw new ValidationError("invalid_state", "Ushbu ijarani bekor qilib bo‘lmaydi.");
  }
  res.json({ ok: true });
});

app.get("/api/leaderboard", (req, res) => {
  const authUser = authenticate(req);
  const top = store.getTopSpenders(10);
  const items = top.map((row, idx) => ({
    rank: idx + 1,
    full_name: row.full_name || `User #${String(row.user_id).slice(-4)}`,
    total_spent: Math.round(Number(row.total_spent || 0)),
    is_me: Number(row.user_id) === authUser.user_id,
  }));
  res.json({ ok: true, items });
});

// ----- Admin Endpoints (Unified from fstars v1 + fstarsv2) -----
app.get("/api/admin/overview", (req, res) => {
  requireAdmin(req);
  const counts = store.getOrderStatusCounts();
  const stats = store.getOrderStats();
  const usersCount = store.countUsers();
  const products = store.getAllProducts();
  const pendingRentals = store.getPendingRentals(200);
  const allNfts = store.getNfts(false);
  res.json({
    ok: true,
    overview: {
      total_orders: stats.total_orders,
      total_revenue: stats.total_revenue,
      today_orders: stats.today_orders,
      today_revenue: stats.today_revenue,
      users_count: usersCount,
      products_total: products.length,
      products_active: products.filter((p) => Boolean(p.is_active)).length,
      pending_rentals: pendingRentals.length,
      nfts_total: allNfts.length,
      status_counts: counts,
    },
  });
});

app.get("/api/admin/orders", (req, res) => {
  requireAdmin(req);
  let status = String(req.query.status || "").trim();
  if (status && !(status in ORDER_STATUS_LABELS)) status = "";
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50) || 50));
  const orders = store.getAdminOrders(status || null, limit);
  res.json({ ok: true, orders: orders.map(serializeAdminOrder) });
});

app.post(
  "/api/admin/orders/:order_uid/:action",
  asyncHandler(async (req, res) => {
    const adminUser = requireAdmin(req);
    const adminId = adminUser.user_id;
    const orderUid = String(req.params.order_uid);
    const action = String(req.params.action);
    if (!["approve", "reject", "complete"].includes(action)) {
      throw new ValidationError("invalid_action", "Noto‘g‘ri amal.", 404);
    }
    const order = store.getOrderByUid(orderUid);
    if (!order) {
      throw new ValidationError("order_not_found", "Buyurtma topilmadi.", 404);
    }
    if (action === "approve") {
      if (!store.claimPendingOrder(orderUid, adminId)) {
        throw new ValidationError("already_processed", "Buyurtma allaqachon ko‘rib chiqilgan.", 409);
      }
      store.logAudit(adminId, "webapp_approve_order", orderUid);
      await telegramBot.syncModerationStatus(order, "✅ WebApp Admin tomonidan tasdiqlandi");
      await fulfillment.fulfillPaidOrder(order);
    } else if (action === "reject") {
      if (!store.rejectPendingOrder(orderUid, adminId)) {
        throw new ValidationError("already_processed", "Buyurtma allaqachon ko‘rib chiqilgan.", 409);
      }
      store.logAudit(adminId, "webapp_reject_order", orderUid);
      await telegramBot.syncModerationStatus(order, "❌ WebApp Admin tomonidan rad etildi");
      await telegramBot.notifyUserText(
        Number(order.user_id),
        `❌ Buyurtma <code>${orderUid}</code> uchun chek rad etildi.`
      );
    } else {
      if (!store.completeProcessingOrder(orderUid, adminId)) {
        throw new ValidationError("already_processed", "Buyurtma jarayonda emas.", 409);
      }
      store.logAudit(adminId, "webapp_complete_order", orderUid);
      await telegramBot.awardReferralBonus(Number(order.user_id), Number(order.amount_uzs));
      await telegramBot.notifyUserOrder(
        Number(order.user_id),
        "Buyurtma bajarildi",
        `Buyurtma ${orderUid} (${order.item_title || order.order_type}) muvaffaqiyatli yakunlandi!`
      );
    }
    const updated = store.getOrderByUid(orderUid) || order;
    res.json({ ok: true, order: serializeAdminOrder(updated) });
  })
);

app.get("/api/admin/products", (req, res) => {
  requireAdmin(req);
  const products = store.getAllProducts();
  res.json({
    ok: true,
    products: products.map((p) => ({
      id: Number(p.id),
      category: p.category,
      api_code: p.api_code,
      title: p.title,
      price_uzs: Number(p.price_uzs),
      is_active: Boolean(p.is_active),
    })),
  });
});

app.post("/api/admin/products", (req, res) => {
  const adminUser = requireAdmin(req);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const category = String(body.category || "").trim() as any;
  if (!CATALOG_CATEGORIES.has(category)) {
    throw new ValidationError("invalid_category", "Noto‘g‘ri kategoriya.");
  }
  const title = String(body.title || "").trim();
  if (title.length < 3 || title.length > 80) {
    throw new ValidationError("invalid_title", "Nomi 3–80 belgi bo‘lishi kerak.");
  }
  const priceUzs = parsePositiveInt(body.price_uzs, "Narx", 100, MAX_ORDER_UZS);
  const apiCode = String(body.api_code || "").trim().slice(0, 64) || null;
  const product = store.createProduct({
    category,
    title,
    price_uzs: priceUzs,
    api_code: apiCode,
  });
  store.logAudit(adminUser.user_id, "webapp_create_product", `${product.id}:${title}`);
  res.json({
    ok: true,
    product: {
      ...product,
      is_active: Boolean(product.is_active),
    },
  });
});

app.post("/api/admin/products/:product_id/toggle", (req, res) => {
  const adminUser = requireAdmin(req);
  const productId = parsePositiveInt(req.params.product_id, "Mahsulot ID");
  const product = store.toggleProduct(productId);
  if (!product) {
    throw new ValidationError("product_not_found", "Mahsulot topilmadi.", 404);
  }
  store.logAudit(
    adminUser.user_id,
    "webapp_toggle_product",
    `${productId}:${product.is_active ? "on" : "off"}`
  );
  res.json({
    ok: true,
    product: { ...product, is_active: Boolean(product.is_active) },
  });
});

app.post("/api/admin/products/:product_id/price", (req, res) => {
  const adminUser = requireAdmin(req);
  const productId = parsePositiveInt(req.params.product_id, "Mahsulot ID");
  const priceUzs = parsePositiveInt(req.body?.price_uzs, "Narx", 100, MAX_ORDER_UZS);
  if (!store.updateProductPrice(productId, priceUzs)) {
    throw new ValidationError("product_not_found", "Mahsulot topilmadi.", 404);
  }
  store.logAudit(adminUser.user_id, "webapp_update_price", `${productId}:${priceUzs}`);
  res.json({ ok: true, price_uzs: priceUzs });
});

app.get("/api/admin/rentals", (req, res) => {
  requireAdmin(req);
  const rentals = store.getPendingRentals(50);
  res.json({ ok: true, rentals: rentals.map(serializeRental) });
});

app.get("/api/admin/nfts", (req, res) => {
  requireAdmin(req);
  const tonRate = store.getIntSetting("ton_uzs_rate", 35000);
  const nfts = store.getNfts(false);
  const busyIds = store.getReservedNftIds();
  res.json({
    ok: true,
    nfts: nfts.map((n) => serializeAdminNft(n, busyIds, tonRate)),
  });
});

app.post("/api/admin/nfts", (req, res) => {
  const adminUser = requireAdmin(req);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const title = String(body.title || "").trim();
  if (title.length < 1 || title.length > 80) {
    throw new ValidationError("invalid_title", "NFT nomi 1–80 belgi bo‘lishi kerak.");
  }
  const address = String(body.nft_address || "").trim();
  if (!isValidTonAddress(address)) {
    throw new ValidationError("invalid_address", "TON manzilini to‘g‘ri kiriting.");
  }
  const priceNano = parseTonAmount(String(body.daily_price_ton || ""));
  if (priceNano === null || priceNano > MAX_NANO_TON) {
    throw new ValidationError("invalid_price", "Kunlik ijara narxini TON’da kiriting.");
  }
  let nftId: number;
  try {
    nftId = store.createNft(title, address, priceNano);
  } catch (err) {
    if ((err as { code?: string })?.code === "DUPLICATE_NFT") {
      throw new ValidationError("duplicate_nft", "Bu TON manzili allaqachon bor.", 409);
    }
    throw err;
  }
  store.logAudit(adminUser.user_id, "webapp_add_rent_nft", String(nftId));
  res.json({ ok: true, nft_id: nftId });
});

app.post("/api/admin/nfts/:nft_id/toggle", (req, res) => {
  const adminUser = requireAdmin(req);
  const nftId = parsePositiveInt(req.params.nft_id, "NFT ID");
  const status = store.toggleNft(nftId);
  if (status === null) {
    throw new ValidationError("nft_not_found", "NFT topilmadi.", 404);
  }
  store.logAudit(adminUser.user_id, "webapp_toggle_rent_nft", `${nftId}:${status}`);
  res.json({ ok: true, is_active: Boolean(status) });
});

app.post("/api/admin/nfts/:nft_id/price", (req, res) => {
  const adminUser = requireAdmin(req);
  const nftId = parsePositiveInt(req.params.nft_id, "NFT ID");
  const priceNano = parseTonAmount(String(req.body?.daily_price_ton || ""));
  if (priceNano === null || priceNano > MAX_NANO_TON) {
    throw new ValidationError("invalid_price", "Kunlik narxni TON’da kiriting.");
  }
  if (!store.updateNftPrice(nftId, priceNano)) {
    throw new ValidationError("nft_not_found", "NFT topilmadi.", 404);
  }
  store.logAudit(adminUser.user_id, "webapp_update_rent_nft_price", `${nftId}:${priceNano}`);
  res.json({ ok: true, daily_price_ton: formatTon(priceNano) });
});

app.post(
  "/api/admin/rentals/:rental_id/:action",
  asyncHandler(async (req, res) => {
    const adminUser = requireAdmin(req);
    const rentalId = parsePositiveInt(req.params.rental_id, "Ijara ID");
    const action = String(req.params.action);
    if (!["approve", "activate", "remove_done"].includes(action)) {
      throw new ValidationError("invalid_action", "Noto‘g‘ri amal.", 404);
    }
    const rental = store.getRental(rentalId);
    if (!rental) {
      throw new ValidationError("rental_not_found", "Ijara topilmadi.", 404);
    }
    if (action === "approve") {
      if (!store.approveRentalPayment(rentalId)) {
        throw new ValidationError("invalid_state", "Holat noto‘g‘ri.", 409);
      }
      store.logAudit(adminUser.user_id, "webapp_verify_rent_payment", rental.rental_uid);
      await telegramBot.notifyUserText(
        Number(rental.user_id),
        `✅ <b>TON to‘lovi tasdiqlandi!</b>\n\n🆔 <code>${rental.rental_uid}</code>\nEndi <code>tc://</code> havolasini yuboring.`,
        "rent"
      );
    } else if (action === "activate") {
      if (!store.activateRental(rentalId)) {
        throw new ValidationError("invalid_state", "Holat noto‘g‘ri.", 409);
      }
      store.logAudit(adminUser.user_id, "webapp_activate_nft_rental", rental.rental_uid);
      const cur = store.getRental(rentalId) || rental;
      await telegramBot.notifyUserOrder(
        Number(rental.user_id),
        "NFT ijarangiz faollashtirildi!",
        `${cur.nft_title} — tugash vaqti: ${cur.expires_at || ""}`
      );
    } else {
      if (!store.completeRentalRemoval(rentalId)) {
        throw new ValidationError("invalid_state", "Holat noto‘g‘ri.", 409);
      }
      store.logAudit(adminUser.user_id, "webapp_complete_rent_removal", rental.rental_uid);
    }
    const updated = store.getRental(rentalId) || rental;
    res.json({ ok: true, rental: serializeRental(updated) });
  })
);

app.get("/api/admin/settings", (req, res) => {
  requireAdmin(req);
  const allowed = [
    ...Object.keys(ADMIN_SETTING_INT_RANGES),
    ...ADMIN_SETTING_BOOL_KEYS,
    ...ADMIN_SETTING_TEXT_KEYS,
    "ref_bonus_type",
    "card_number",
  ].sort();
  const settings: Record<string, string> = {};
  for (const key of allowed) {
    settings[key] = store.getSetting(key, "");
  }
  res.json({ ok: true, settings });
});

app.post("/api/admin/settings", (req, res) => {
  const adminUser = requireAdmin(req);
  const values = req.body?.values;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new ValidationError("invalid_payload", "values ob’ekti bo‘lishi kerak.");
  }
  const updated: Record<string, string> = {};
  for (const [key, raw] of Object.entries(values)) {
    const clean = validateAdminSetting(String(key), raw);
    store.setSetting(String(key), clean);
    updated[String(key)] = clean;
  }
  store.logAudit(
    adminUser.user_id,
    "webapp_update_settings",
    Object.keys(updated).sort().join(",")
  );
  res.json({ ok: true, updated });
});

// Admin CMS Bot Texts (from fstars v1)
app.get("/api/admin/texts", (req, res) => {
  requireAdmin(req);
  res.json({ ok: true, texts: store.getAllTexts() });
});

app.post("/api/admin/texts/:key", (req, res) => {
  const adminUser = requireAdmin(req);
  const key = String(req.params.key || "");
  const value = String(req.body?.value || "").trim();
  if (!value || value.length > 2000) {
    throw new ValidationError("invalid_text", "Matn 1–2000 belgi bo‘lishi kerak.");
  }
  if (!store.updateText(key, value)) {
    throw new ValidationError("not_found", "CMS kaliti topilmadi.", 404);
  }
  store.logAudit(adminUser.user_id, "webapp_cms_update", key);
  res.json({ ok: true, text: store.getTextEntry(key) });
});

app.post("/api/admin/texts/:key/reset", (req, res) => {
  const adminUser = requireAdmin(req);
  const key = String(req.params.key || "");
  if (!store.resetText(key)) {
    throw new ValidationError("not_found", "CMS kaliti topilmadi.", 404);
  }
  store.logAudit(adminUser.user_id, "webapp_cms_reset", key);
  res.json({ ok: true, text: store.getTextEntry(key) });
});

// Admin Audit Logs & SQLite Backup (from fstars v1)
app.get("/api/admin/audit", (req, res) => {
  requireAdmin(req);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 40) || 40));
  res.json({ ok: true, logs: store.getAuditLogs(limit) });
});

app.get(
  "/api/admin/backup",
  asyncHandler(async (req, res) => {
    const adminUser = requireAdmin(req);
    const tmpPath = path.join(os.tmpdir(), `fstars_backup_${Date.now()}.db`);
    try {
      await store.createBackupSnapshot(tmpPath);
      const buf = fs.readFileSync(tmpPath);
      store.logAudit(adminUser.user_id, "webapp_backup_download", "sqlite_snapshot");
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="fstars_backup_${new Date().toISOString().slice(0, 10)}.db"`
      );
      res.send(buf);
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
  })
);

// ----- ApilarimBot API v2 Endpoints (from fstarsv2) -----
app.get(
  "/api/v2/bootstrap",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const { user } = store.getOrCreateUser(
      authUser.user_id,
      authUser.username,
      authUser.full_name,
      authUser.is_dev_fallback ? 250000 : 0
    );
    const [pricingResp, balanceResp, statusResp] = await Promise.all([
      apilarim.getPricing(),
      apilarim.getBalance(),
      apilarim.getServicesStatus(),
    ]);
    const pricingData = pricingResp.ok
      ? (pricingResp.result as any)?.stars
        ? pricingResp.result
        : pricingResp
      : null;
    res.json({
      ok: true,
      user: {
        user_id: Number(user.user_id),
        username: user.username,
        full_name: user.full_name || authUser.full_name,
        photo_url: authUser.photo_url,
        is_premium: Boolean(authUser.is_premium),
        is_admin: isAdminUser(authUser),
        customer_id: `tg_${authUser.user_id}`,
        local_balance: Math.round(Number(user.balance || 0)),
      },
      integrations: {
        apilarim_configured: apilarim.isConfigured(),
        apilarim_auto_fulfill: store.getSetting("apilarim_auto_fulfill", "1") === "1",
        gifter_configured: gifterService.isConfigured(),
      },
      api_balance: balanceResp.ok ? balanceResp.result : null,
      pricing: pricingData,
      services: statusResp.ok
        ? (statusResp.result as any)?.services || (pricingData as any)?.services || {}
        : (pricingData as any)?.services || {},
      theme: resolveTimezoneTheme(
        typeof req.query.tz === "string" ? req.query.tz : null
      ),
      bot: telegramBot.getPublicStatus(),
    });
  })
);

app.get("/api/v2/bot/status", (req, res) => {
  authenticate(req);
  res.json({ ok: true, bot: telegramBot.getPublicStatus() });
});

app.post(
  "/api/v2/bot/sync",
  asyncHandler(async (req, res) => {
    requireAdmin(req);
    const bot = await telegramBot.syncTelegramSetup();
    res.json({ ok: true, bot });
  })
);

app.post(
  "/api/telegram/webhook",
  asyncHandler(async (req, res) => {
    const headerToken = req.headers["x-telegram-bot-api-secret-token"];
    if (!telegramBot.verifyWebhookSecret(headerToken)) {
      return res.status(403).json({
        ok: false,
        error: { code: "forbidden", message: "Webhook secret noto‘g‘ri." },
      });
    }
    await telegramBot.handleUpdate(req.body);
    return res.json({ ok: true });
  })
);

app.get(
  "/api/v2/pricing",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const force = req.query.refresh === "1";
    const [pricingResp, statusResp] = await Promise.all([
      apilarim.getPricing(force),
      apilarim.getServicesStatus(),
    ]);
    if (!pricingResp.ok) {
      return sendUpstreamResult(res, pricingResp);
    }
    const pricingData = (pricingResp.result as any)?.stars
      ? pricingResp.result
      : pricingResp;
    res.json({
      ok: true,
      pricing: pricingData,
      services: statusResp.ok
        ? (statusResp.result as any)?.services || (pricingData as any)?.services || {}
        : (pricingData as any)?.services || {},
    });
  })
);

app.get(
  "/api/v2/balance",
  asyncHandler(async (req, res) => {
    authenticate(req);
    return sendUpstreamResult(res, await apilarim.getBalance());
  })
);

app.post(
  "/api/v2/getInfo",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const username = cleanTelegramUsername(String(req.body?.username || ""));
    return sendUpstreamResult(res, await apilarim.getUserInfo(username));
  })
);

app.post(
  "/api/v2/stars/buy",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_stars_buy");
    const username = cleanTelegramUsername(String(req.body?.username || ""));
    const amount = parsePositiveInt(req.body?.amount, "Stars miqdori", 50, 1_000_000);
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const idempotencyKey =
      (req.headers["x-idempotency-key"] as string | undefined) ||
      req.body?.idempotency_key ||
      null;
    const data = await apilarim.buyStars({
      username,
      amount,
      salePriceUzs,
      idempotencyKey,
    });
    if (data?.ok && !authUser.is_dev_fallback) {
      telegramBot.notifyUserOrder(
        authUser.user_id,
        "Stars yuborildi",
        `@${username} hisobiga ${amount} ⭐ muvaffaqiyatli yuborildi.`
      );
    }
    return sendUpstreamResult(res, data);
  })
);

app.post(
  "/api/v2/premium/buy",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_premium_buy");
    const username = cleanTelegramUsername(String(req.body?.username || ""));
    const duration = Number(req.body?.duration);
    if (![3, 6, 12].includes(duration)) {
      throw new ValidationError(
        "INVALID_DURATION",
        "Premium muddati faqat 3, 6 yoki 12 oy bo‘lishi kerak."
      );
    }
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const idempotencyKey =
      (req.headers["x-idempotency-key"] as string | undefined) ||
      req.body?.idempotency_key ||
      null;
    const data = await apilarim.buyPremium({
      username,
      duration,
      salePriceUzs,
      idempotencyKey,
    });
    if (data?.ok && !authUser.is_dev_fallback) {
      telegramBot.notifyUserOrder(
        authUser.user_id,
        "Telegram Premium faollashtirildi",
        `@${username} uchun ${duration} oylik Premium muvaffaqiyatli yuborildi.`
      );
    }
    return sendUpstreamResult(res, data);
  })
);

app.get(
  "/api/v2/gifts",
  asyncHandler(async (req, res) => {
    authenticate(req);
    return sendUpstreamResult(res, await apilarim.getGifts(req.query.refresh === "1"));
  })
);

app.post(
  "/api/v2/gift/buy",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_gift_buy");
    const username = cleanTelegramUsername(String(req.body?.username || ""));
    const giftId = String(req.body?.gift_id || "").trim();
    if (!giftId) throw new ValidationError("MISSING_GIFT_ID", "Gift ID tanlanmadi.");
    const comment = String(req.body?.comment || "").trim().slice(0, 128);
    const anonymous = Boolean(req.body?.anonymous);
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const idempotencyKey =
      (req.headers["x-idempotency-key"] as string | undefined) ||
      req.body?.idempotency_key ||
      null;
    const data = await apilarim.buyGift({
      username,
      giftId,
      comment,
      anonymous,
      account: "user",
      salePriceUzs,
      idempotencyKey,
    });
    if (data?.ok && !authUser.is_dev_fallback) {
      telegramBot.notifyUserOrder(
        authUser.user_id,
        "Gift yuborildi",
        `@${username} ga sovg‘a muvaffaqiyatli yuborildi.`
      );
    }
    return sendUpstreamResult(res, data);
  })
);

// Apilarim v2 NFT Rent
app.get(
  "/api/v2/rent/collections",
  asyncHandler(async (req, res) => {
    authenticate(req);
    return sendUpstreamResult(
      res,
      await apilarim.getRentCollections(req.query.refresh === "1")
    );
  })
);

app.get(
  "/api/v2/rent/attributes",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const collectionAddress = String(req.query.collection_address || "").trim();
    if (!collectionAddress) {
      throw new ValidationError("VALIDATION_ERROR", "collection_address parametri kerak.");
    }
    return sendUpstreamResult(res, await apilarim.getRentAttributes(collectionAddress));
  })
);

app.get(
  "/api/v2/rent/gifts",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const data = await apilarim.getRentGifts({
      collectionAddress: String(req.query.collection_address || "").trim(),
      model: String(req.query.model || "").trim(),
      backdrop: String(req.query.backdrop || "").trim(),
      symbol: String(req.query.symbol || "").trim(),
      sortBy: String(req.query.sort_by || "price_per_day").trim(),
      search: String(req.query.search || "").trim().slice(0, 64),
      minDays: String(req.query.min_days || "").trim(),
      maxDays: String(req.query.max_days || "").trim(),
      limit: Math.min(60, Math.max(1, Number(req.query.limit || 24))),
      cursor: String(req.query.cursor || "").trim(),
    });
    return sendUpstreamResult(res, data);
  })
);

app.get(
  "/api/v2/rent/quote",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const nftAddress = String(req.query.nft_address || "").trim();
    if (!nftAddress) {
      throw new ValidationError("VALIDATION_ERROR", "nft_address parametri kerak.");
    }
    const days = parsePositiveInt(req.query.days, "Ijara muddati (kun)", 1, 365);
    return sendUpstreamResult(res, await apilarim.getRentQuote({ nftAddress, days }));
  })
);

app.post(
  "/api/v2/rent/buy",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_rent_buy");
    const nftAddress = String(req.body?.nft_address || "").trim();
    if (!nftAddress) {
      throw new ValidationError("VALIDATION_ERROR", "NFT manzili kiritilmadi.");
    }
    const days = parsePositiveInt(req.body?.days, "Ijara muddati (kun)", 1, 365);
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const idempotencyKey =
      (req.headers["x-idempotency-key"] as string | undefined) ||
      req.body?.idempotency_key ||
      null;
    const data = await apilarim.buyRent({
      nftAddress,
      days,
      salePriceUzs,
      idempotencyKey,
    });
    if (data?.ok && !authUser.is_dev_fallback) {
      telegramBot.notifyUserOrder(
        authUser.user_id,
        "NFT Gift ijaraga olindi",
        `${days} kunga NFT ijarasi muvaffaqiyatli faollashtirildi.`
      );
    }
    return sendUpstreamResult(res, data);
  })
);

app.post(
  "/api/v2/rent/extend",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_rent_extend");
    const nftAddress = String(req.body?.nft_address || "").trim();
    const orderId = String(req.body?.order_id || "").trim();
    if (!nftAddress && !orderId) {
      throw new ValidationError("VALIDATION_ERROR", "nft_address yoki order_id kerak.");
    }
    const days = parsePositiveInt(req.body?.days, "Uzaytirish muddati (kun)", 1, 365);
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const data = await apilarim.extendRent({
      nftAddress,
      orderId,
      days,
      salePriceUzs,
    });
    return sendUpstreamResult(res, data);
  })
);

app.get(
  "/api/v2/rent/my",
  asyncHandler(async (req, res) => {
    authenticate(req);
    return sendUpstreamResult(res, await apilarim.getMyRentals());
  })
);

app.post(
  "/api/v2/rent/tg/connect",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const customerId = String(req.body?.customer_id || `tg_${authUser.user_id}`).trim();
    return sendUpstreamResult(res, await apilarim.tgConnect(customerId));
  })
);

app.get(
  "/api/v2/rent/tg/status",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const customerId = String(req.query.customer_id || `tg_${authUser.user_id}`).trim();
    return sendUpstreamResult(res, await apilarim.tgStatus(customerId));
  })
);

app.post(
  "/api/v2/rent/tg/display",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const nftAddress = String(req.body?.nft_address || "").trim();
    if (!nftAddress) {
      throw new ValidationError("VALIDATION_ERROR", "nft_address kerak.");
    }
    const customerId = String(req.body?.customer_id || `tg_${authUser.user_id}`).trim();
    return sendUpstreamResult(res, await apilarim.tgDisplay({ nftAddress, customerId }));
  })
);

app.post(
  "/api/v2/rent/tg/disconnect",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const customerId = String(req.body?.customer_id || `tg_${authUser.user_id}`).trim();
    return sendUpstreamResult(res, await apilarim.tgDisconnect(customerId));
  })
);

// Apilarim v2 NFT Sales + Fragment fallback
app.get(
  "/api/v2/nft/collections",
  asyncHandler(async (req, res) => {
    authenticate(req);
    return sendUpstreamResult(
      res,
      await apilarim.getNftCollections(req.query.refresh === "1")
    );
  })
);

app.get(
  "/api/v2/nft/gifts",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const collectionAddress = String(req.query.collection_address || "").trim();
    const collectionSlug = String(req.query.collection_slug || "").trim();
    const search = String(req.query.search || "").trim().slice(0, 64);
    const sortBy = String(req.query.sort_by || "min_bid_asc").trim();
    const limit = Math.min(60, Math.max(1, Number(req.query.limit || 24)));
    const cursor = String(req.query.cursor || "").trim();
    const offset = Math.max(0, Number(req.query.offset ?? cursor ?? 0) || 0);

    const [giftsResp, pricingResp, collectionsResp] = await Promise.all([
      apilarim.getNftGifts({ collectionAddress, sortBy, search, limit, cursor }),
      apilarim.getPricing(),
      apilarim.getNftCollections(),
    ]);
    const pData = pricingResp.ok
      ? (pricingResp.result as any)?.stars
        ? (pricingResp.result as any)
        : (pricingResp as any)
      : null;

    if (giftsResp.ok) {
      return res.json({
        ok: true,
        source: "apilarim",
        paid_plan_required: false,
        result: giftsResp.result,
        collections: collectionsResp.ok
          ? (collectionsResp.result as any)?.collections || []
          : [],
        ton_rate_uzs: pData ? pData.nft_buy?.ton_rate_uzs || 9533.11 : 9533.11,
        markup_percent: pData ? pData.nft_buy?.markup_percent || 5 : 5,
      });
    }

    const tonRate = pData ? Number(pData.nft_buy?.ton_rate_uzs || 9533.11) : 9533.11;
    const markup = pData ? Number(pData.nft_buy?.markup_percent || 5) : 5;
    const fragSort =
      sortBy === "min_bid_desc"
        ? "price_desc"
        : sortBy === "min_bid_asc"
          ? "price_asc"
          : "default";
    const fragData = await fragmentService.queryItems({
      category: "gifts",
      collection: collectionSlug || null,
      search,
      sort: fragSort,
      limit,
      offset,
    });
    const mappedItems = (fragData.items || []).map((it) => ({
      id: it.id,
      nft_name: it.title,
      collection: it.collection,
      preview_url: it.image_url,
      price_ton: it.price_ton,
      price_uzs: Math.round(Number(it.price_ton || 0) * tonRate * (1 + markup / 100)),
      fragment_url: it.url,
      source: "fragment_preview",
    }));
    const total = Number(fragData.total || 0);
    const nextOffset = offset + mappedItems.length;
    const nextCursor = mappedItems.length > 0 && nextOffset < total ? String(nextOffset) : "";
    res.json({
      ok: true,
      source: "collections_and_fragment",
      paid_plan_required: giftsResp.code === "PAID_PLAN_REQUIRED",
      notice: giftsResp.message || "",
      collections: collectionsResp.ok
        ? (collectionsResp.result as any)?.collections || []
        : [],
      fragment_collections: fragData.collections || [],
      ton_rate_uzs: tonRate,
      markup_percent: markup,
      result: { items: mappedItems, total, cursor: nextCursor },
    });
  })
);

app.get(
  "/api/v2/nft/quote",
  asyncHandler(async (req, res) => {
    authenticate(req);
    const nftAddress = String(req.query.nft_address || "").trim();
    if (!nftAddress) {
      throw new ValidationError("VALIDATION_ERROR", "nft_address parametri kerak.");
    }
    return sendUpstreamResult(res, await apilarim.getNftQuote(nftAddress));
  })
);

app.post(
  "/api/v2/nft/buy",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    enforceRateLimit(authUser.user_id, "v2_nft_buy");
    const nftAddress = String(req.body?.nft_address || "").trim();
    const walletAddress = String(req.body?.wallet_address || "").trim();
    const rawUsername = String(req.body?.username || "").trim();
    if (!nftAddress) {
      throw new ValidationError("VALIDATION_ERROR", "NFT manzili kiritilmadi.");
    }
    if (!walletAddress && !rawUsername) {
      throw new ValidationError(
        "VALIDATION_ERROR",
        "TON hamyon manzili yoki Telegram @username kiriting."
      );
    }
    if (walletAddress && !isValidTonAddress(walletAddress)) {
      throw new ValidationError("INVALID_WALLET", "TON hamyon manzili noto‘g‘ri.");
    }
    const username = rawUsername ? cleanTelegramUsername(rawUsername) : "";
    const salePriceUzs = req.body?.sale_price_uzs ? Number(req.body.sale_price_uzs) : null;
    const data = await apilarim.buyNft({
      nftAddress,
      walletAddress,
      username,
      customerId: `tg_${authUser.user_id}`,
      salePriceUzs,
    });
    if (data?.ok && !authUser.is_dev_fallback) {
      telegramBot.notifyUserOrder(
        authUser.user_id,
        "NFT Gift sotib olindi",
        "NFT xaridi muvaffaqiyatli amalga oshirildi."
      );
    }
    return sendUpstreamResult(res, data);
  })
);

app.get(
  "/api/v2/nft/my",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const customerId = String(req.query.customer_id || `tg_${authUser.user_id}`).trim();
    const [custResp, allResp] = await Promise.all([
      apilarim.getMyNfts(customerId),
      apilarim.getMyNfts(""),
    ]);
    const custItems = custResp.ok ? (custResp.result as any)?.items || [] : [];
    const allItems = allResp.ok ? (allResp.result as any)?.items || [] : [];
    res.json({
      ok: true,
      result: { items: custItems.length > 0 ? custItems : allItems },
    });
  })
);

app.get(
  "/api/v2/orders",
  asyncHandler(async (req, res) => {
    const authUser = authenticate(req);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));
    const [ordersResp, rentMyResp, nftMyResp] = await Promise.all([
      apilarim.getOrders(limit),
      apilarim.getMyRentals(),
      apilarim.getMyNfts(""),
    ]);
    res.json({
      ok: true,
      orders: ordersResp.ok ? ordersResp.result || [] : [],
      rentals: rentMyResp.ok ? (rentMyResp.result as any)?.items || [] : [],
      nfts: nftMyResp.ok ? (nftMyResp.result as any)?.items || [] : [],
      local_orders: store.getUserOrders(authUser.user_id, 25).map(serializeOrder),
    });
  })
);

// JSON 404 for unknown /api/* routes
app.use("/api", (_req, res) => {
  res.status(404).json({
    ok: false,
    error: { code: "http_404", message: "API endpoint topilmadi." },
  });
});

// Central Error Handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AuthError || err instanceof ValidationError) {
    return res.status(err.status).json({
      ok: false,
      error: { code: err.code, message: err.message },
    });
  }
  if (err && err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        ok: false,
        error: {
          code: "file_too_large",
          message: "Chek fayli hajmi 8 MB dan oshmasligi kerak.",
        },
      });
    }
    return res.status(400).json({
      ok: false,
      error: { code: "upload_error", message: err.message },
    });
  }
  console.error("Unhandled WebApp error:", err);
  return res.status(500).json({
    ok: false,
    error: {
      code: "internal_error",
      message: "Serverda ichki xatolik yuz berdi.",
    },
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(config.webappPort, config.webappHost, () => {
    console.log(
      `FStars Unified server listening on http://${config.webappHost}:${config.webappPort}`
    );
    fulfillment.resumePendingPolls();
    fulfillment.syncPostStarPrice().catch(() => {});
    telegramBot.start().catch((err) => {
      console.warn("Telegram bot startup warning:", err?.message || err);
    });

    setInterval(() => {
      const due = store.markDueRentalsForRemoval();
      for (const rental of due) {
        telegramBot.notifyAdminsRentalExpiry(rental).catch(() => {});
      }
    }, 60_000).unref();

    setInterval(() => {
      fulfillment.syncPostStarPrice().catch(() => {});
    }, 300_000).unref();

    const scheduleDailyBackup = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);
      const delayMs = Math.max(60_000, nextMidnight.getTime() - now.getTime());
      setTimeout(() => {
        telegramBot.sendDailyBackup().catch(() => {});
        scheduleDailyBackup();
      }, delayMs).unref();
    };
    scheduleDailyBackup();
  });
}

startServer();
