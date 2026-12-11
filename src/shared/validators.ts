import crypto from "node:crypto";
import type { AuthUser, ProductCategory } from "./types.ts";

export const NANO_TON = 1_000_000_000;
export const MAX_NANO_TON = 9_000_000_000_000_000;
export const MAX_ORDER_UZS = 1_000_000_000;

export const CATALOG_CATEGORIES = new Set<ProductCategory>([
  "gift",
  "premium",
  "stars",
  "smm",
]);

export const PAYMENT_METHODS = new Set([
  "p2p_card",
  "balance",
  "telegram_stars",
  "ton",
]);

const TON_FRIENDLY_ADDRESS = /^[A-Za-z0-9_-]{48}$/;
const TON_RAW_ADDRESS = /^(?:-1|0):[0-9a-fA-F]{64}$/;
const TX_HASH = /^[A-Za-z0-9_-]{32,100}$/;
const TELEGRAM_POST_LINK = /^https?:\/\/(?:t\.me|telegram\.me)\/[A-Za-z0-9_]+\/\d+(?:\?.*)?$/i;
const TELEGRAM_PUBLIC_LINK = /^https?:\/\/(?:t\.me|telegram\.me)\/[A-Za-z0-9_+/]{3,128}(?:\?.*)?$/i;
const TELEGRAM_USERNAME = /^@?[A-Za-z0-9_]{4,32}$/;

export class ValidationError extends Error {
  public code: string;
  public status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export class AuthError extends Error {
  public code: string;
  public status: number;

  constructor(code: string, message: string, status = 401) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function crc16Ccitt(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

export function parseTonAmount(value: string | number): number | null {
  const s = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,9})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const nano = Number(whole) * NANO_TON + Number(frac.padEnd(9, "0"));
  if (!Number.isSafeInteger(nano) || nano <= 0 || nano > MAX_NANO_TON) {
    return null;
  }
  return nano;
}

export function formatTon(amountNano: number): string {
  const num = Number(amountNano || 0) / NANO_TON;
  if (!Number.isFinite(num)) return "0";
  return num.toFixed(9).replace(/\.?0+$/, "") || "0";
}

export function isValidTonAddress(value: string): boolean {
  const address = String(value || "").trim();
  if (TON_RAW_ADDRESS.test(address)) return true;
  if (!TON_FRIENDLY_ADDRESS.test(address)) return false;
  try {
    const b64 = address.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const decoded = Buffer.from(padded, "base64");
    if (decoded.length !== 36) return false;
    const tag = decoded[0] & 0x7f;
    if (tag !== 0x11 && tag !== 0x51) return false;
    const expectedCrc = crc16Ccitt(decoded.subarray(0, 34));
    const actualCrc = (decoded[34] << 8) | decoded[35];
    return expectedCrc === actualCrc;
  } catch {
    return false;
  }
}

export function isValidTxReference(value: string): boolean {
  const reference = String(value || "").trim();
  if (TX_HASH.test(reference)) return true;
  try {
    const parsed = new URL(reference);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "tonscan.org" || parsed.hostname === "tonviewer.com") &&
      parsed.pathname.replace(/^\/+|\/+$/g, "").length > 0
    );
  } catch {
    return false;
  }
}

export function isValidTcLink(value: string): boolean {
  const link = String(value || "").trim();
  if (!link.startsWith("tc://") || link.length > 500 || /\s/.test(link)) {
    return false;
  }
  try {
    const parsed = new URL(link);
    return Boolean(parsed.host || parsed.pathname || parsed.search);
  } catch {
    return link.length > 5;
  }
}

export function uzsToStars(amountUzs: number, starsUzsRate: number): number {
  const rate = Math.max(1, Number(starsUzsRate) || 250);
  return Math.max(1, Math.ceil(Number(amountUzs) / rate));
}

export function uzsToNanoTon(amountUzs: number, tonUzsRate: number): number {
  const rate = Math.max(1, Number(tonUzsRate) || 35000);
  const tonVal = Math.ceil((Number(amountUzs) / rate) * 10000) / 10000;
  return Math.max(1_000_000, Math.round(tonVal * NANO_TON));
}

export function buildTonTransferLink(
  wallet: string,
  amountNano: number,
  comment: string
): string {
  return `ton://transfer/${wallet}?amount=${amountNano}&text=${encodeURIComponent(comment)}`;
}

export function parsePositiveInt(
  value: unknown,
  field: string,
  minValue = 1,
  maxValue = MAX_ORDER_UZS
): number {
  const raw = String(value ?? "").trim().replace(/\s+/g, "");
  if (!/^\d+$/.test(raw)) {
    throw new ValidationError(
      "invalid_number",
      `${field} butun musbat son bo‘lishi kerak.`
    );
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < minValue || num > maxValue) {
    throw new ValidationError(
      "out_of_range",
      `${field} ${minValue.toLocaleString("en-US")} dan ${maxValue.toLocaleString("en-US")} gacha bo‘lishi kerak.`
    );
  }
  return num;
}

export function cleanTelegramUsername(raw: string): string {
  const cleaned = String(raw || "").trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{4,32}$/.test(cleaned)) {
    throw new ValidationError(
      "INVALID_USERNAME",
      "Telegram @username 4–32 belgidan (lotin harf, raqam va _) iborat bo‘lishi kerak."
    );
  }
  return cleaned;
}

export function validatePostStarsInput(
  rawLink: string,
  rawQty: unknown,
  minStars: number
): [string, number] {
  const link = String(rawLink || "").trim();
  if (!TELEGRAM_POST_LINK.test(link) || link.length > 256) {
    throw new ValidationError(
      "invalid_post_link",
      "Ommaviy post havolasi noto‘g‘ri (masalan: https://t.me/channel/123)."
    );
  }
  const qty = parsePositiveInt(rawQty, "Stars miqdori", minStars, 1_000_000);
  return [link, qty];
}

export function validateCatalogTarget(
  orderType: ProductCategory | string,
  rawTarget: string,
  userId: number,
  username: string | null
): string {
  const target = String(rawTarget || "").trim();
  if (!target) {
    throw new ValidationError(
      "missing_target",
      "Qabul qiluvchi manzilini (@username yoki havola) kiriting."
    );
  }

  if (target.toLowerCase() === "self") {
    return username ? `@${username}` : `tg://user?id=${userId}`;
  }

  if (orderType === "smm") {
    if (TELEGRAM_PUBLIC_LINK.test(target) || TELEGRAM_USERNAME.test(target)) {
      return target.startsWith("@") || target.startsWith("http")
        ? target
        : `@${target}`;
    }
    throw new ValidationError(
      "invalid_target",
      "SMM xizmati uchun Telegram @username yoki https://t.me/... havolasini kiriting."
    );
  }

  if (!TELEGRAM_USERNAME.test(target)) {
    throw new ValidationError(
      "invalid_username",
      "Telegram @username noto‘g‘ri formatda (kamida 4 ta harf/raqam/_)."
    );
  }
  return target.startsWith("@") ? target : `@${target}`;
}

export function validateTopupAmount(rawAmount: unknown): number {
  return parsePositiveInt(rawAmount, "To‘ldirish summasi", 1000, MAX_ORDER_UZS);
}

export function validateRentalRequest(
  rawNftId: unknown,
  rawDays: unknown
): [number, number] {
  const nftId = parsePositiveInt(rawNftId, "NFT ID", 1, 1_000_000);
  const days = parsePositiveInt(rawDays, "Ijara muddati (kun)", 1, 365);
  return [nftId, days];
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86400,
  nowTs: number | null = null
): AuthUser {
  if (!initData || !initData.trim()) {
    throw new AuthError("missing_init_data", "Telegram WebApp autentifikatsiyasi topilmadi.");
  }
  if (!botToken) {
    throw new AuthError("bot_not_configured", "Serverda BOT_TOKEN sozlanmagan.", 500);
  }

  const params = new URLSearchParams(initData.trim());
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[0-9a-f]{64}$/i.test(receivedHash)) {
    throw new AuthError("missing_hash", "Telegram imzosi topilmadi.");
  }

  const pairs: [string, string][] = [];
  for (const [k, v] of params.entries()) {
    if (k !== "hash") pairs.push([k, v]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken, "utf8")
    .digest();
  const expectedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHash, "utf8");
  const receivedBuf = Buffer.from(receivedHash, "utf8");
  if (
    expectedBuf.length !== receivedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    throw new AuthError(
      "invalid_signature",
      "Telegram WebApp imzosi tasdiqlanmadi.",
      401
    );
  }

  const rawAuthDate = params.get("auth_date") || "";
  if (!/^\d+$/.test(rawAuthDate)) {
    throw new AuthError("invalid_auth_date", "Autentifikatsiya vaqti noto‘g‘ri.");
  }
  const authDate = Number(rawAuthDate);
  const now = nowTs === null ? Math.floor(Date.now() / 1000) : Number(nowTs);
  if (authDate - now > 300) {
    throw new AuthError("invalid_auth_date", "Autentifikatsiya vaqti noto‘g‘ri.");
  }
  if (maxAgeSeconds > 0 && now - authDate > maxAgeSeconds) {
    throw new AuthError(
      "expired_init_data",
      "Sessiya muddati tugagan. WebApp’ni qayta oching."
    );
  }

  const rawUser = params.get("user");
  if (!rawUser) {
    throw new AuthError("missing_user", "Foydalanuvchi ma’lumotlari topilmadi.");
  }
  let userObj: Record<string, unknown>;
  try {
    userObj = JSON.parse(rawUser);
  } catch {
    throw new AuthError("invalid_user_json", "Foydalanuvchi JSON noto‘g‘ri.");
  }
  if (!userObj || !/^\d+$/.test(String(userObj.id ?? ""))) {
    throw new AuthError("invalid_user_id", "Foydalanuvchi ID noto‘g‘ri.");
  }

  const userId = Number(userObj.id);
  const firstName = String(userObj.first_name || "").trim();
  const lastName = String(userObj.last_name || "").trim();
  const fullName =
    `${firstName} ${lastName}`.trim() || String(userObj.username || `User ${userId}`);
  const rawUsername = userObj.username ? String(userObj.username).trim().replace(/^@+/, "") : null;

  return {
    user_id: userId,
    username: rawUsername || null,
    full_name: fullName,
    first_name: firstName || fullName,
    last_name: lastName,
    language_code: String(userObj.language_code || "uz"),
    is_premium: Boolean(userObj.is_premium),
    photo_url: userObj.photo_url ? String(userObj.photo_url) : null,
    auth_date: authDate,
    is_dev_fallback: false,
  };
}

export function getPreviewFallbackUser(devUserId = 999999999): AuthUser {
  return {
    user_id: devUserId,
    username: "fstars_admin",
    full_name: "FStars Preview Admin",
    first_name: "FStars",
    last_name: "Admin",
    language_code: "uz",
    is_premium: true,
    photo_url: null,
    auth_date: Math.floor(Date.now() / 1000),
    is_dev_fallback: true,
  };
}

export function parseTelegramInitDataUnverified(
  initData: string,
  devUserId = 999999999
): AuthUser {
  try {
    const raw = String(initData || "").trim();
    if (!raw) return getPreviewFallbackUser(devUserId);
    const params = new URLSearchParams(raw);
    const rawUser = params.get("user");
    if (!rawUser) return getPreviewFallbackUser(devUserId);
    const userObj = JSON.parse(rawUser) as Record<string, unknown>;
    if (!userObj || !userObj.id) return getPreviewFallbackUser(devUserId);
    const userId = Number(userObj.id);
    const firstName = String(userObj.first_name || "").trim();
    const lastName = String(userObj.last_name || "").trim();
    const fullName =
      `${firstName} ${lastName}`.trim() || String(userObj.username || `User ${userId}`);
    const rawUsername = userObj.username ? String(userObj.username).trim().replace(/^@+/, "") : null;
    return {
      user_id: userId,
      username: rawUsername || null,
      full_name: fullName,
      first_name: firstName || fullName,
      last_name: lastName,
      language_code: String(userObj.language_code || "uz"),
      is_premium: Boolean(userObj.is_premium),
      photo_url: userObj.photo_url ? String(userObj.photo_url) : null,
      auth_date: Number(params.get("auth_date")) || Math.floor(Date.now() / 1000),
      is_dev_fallback: true,
    };
  } catch {
    return getPreviewFallbackUser(devUserId);
  }
}

export class RateLimiter {
  private maxHits: number;
  private windowMs: number;
  private hits: Map<string, number[]>;

  constructor(maxHits = 30, windowSeconds = 60) {
    this.maxHits = maxHits;
    this.windowMs = windowSeconds * 1000;
    this.hits = new Map();
  }

  check(key: string): boolean {
    const now = Date.now();
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.maxHits) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    return true;
  }
}
