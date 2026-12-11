import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import type {
  AuditLogRecord,
  BotTextRecord,
  NftRentalRecord,
  OrderRecord,
  OrderStatus,
  ProductCategory,
  ProductRecord,
  RentalNftRecord,
  UserRecord,
} from "../shared/types.ts";

export const DEFAULT_SETTINGS: Record<string, string> = {
  post_star_price_uzs: "250",
  min_post_stars: "1",
  card_number: "8600 0000 0000 0000",
  card_holder: "Admin Name",
  support_username: "@admin",
  ref_enabled: "1",
  ref_bonus_type: "purchase",
  ref_bonus_amount: "5",
  auto_price_enabled: "1",
  price_markup_percent: "20",
  apilarim_auto_fulfill: "1",
  rent_ton_wallet: "",
  ton_wallet: "",
  ton_uzs_rate: "35000",
  stars_uzs_rate: "250",
  ton_auto_verify: "1",
};

const SEED_PRODUCTS: Array<[ProductCategory, string, string, number, number]> = [
  ["gift", "bear", "🧸 Ayiqcha", 4500, 1],
  ["gift", "heart", "💝 Yurakcha", 4500, 1],
  ["gift", "rose", "🌹 Atirgul", 6500, 1],
  ["gift", "cake", "🎂 Tort", 12000, 1],
  ["gift", "rocket", "🚀 Raketa", 12000, 1],
  ["gift", "trophy", "🏆 Kubok", 24000, 1],
  ["gift", "ring", "💍 Uzuk", 24000, 1],
  ["gift", "diamond", "💎 Olmos", 24000, 1],
  ["premium", "prem_1m", "1 oylik Premium", 45000, 1],
  ["premium", "prem_3m", "3 oylik Premium", 125000, 1],
  ["premium", "prem_6m", "6 oylik Premium", 220000, 1],
  ["premium", "prem_12m", "12 oylik Premium", 390000, 1],
  ["stars", "stars_50", "50 ⭐ Stars", 14000, 1],
  ["stars", "stars_100", "100 ⭐ Stars", 27000, 1],
  ["stars", "stars_250", "250 ⭐ Stars", 65000, 1],
  ["stars", "stars_500", "500 ⭐ Stars", 125000, 1],
  ["smm", "smm_subs_100", "100 Kanal obunachi", 9000, 1],
  ["smm", "smm_subs_500", "500 Kanal obunachi", 40000, 1],
  ["smm", "smm_views_1000", "1 000 Post ko‘rish", 5000, 1],
  ["smm", "smm_react_100", "100 Post reaksiya", 7000, 1],
  ["smm", "smm_boost_1", "1 Kanal Boost", 18000, 1],
];

const SEED_NFTS = [
  {
    title: "Plush Pepe #1024",
    nft_address: "EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N",
    daily_price_nano: 1_500_000_000,
    is_active: 1,
  },
  {
    title: "Durov's Cap #420",
    nft_address: "EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2",
    daily_price_nano: 900_000_000,
    is_active: 1,
  },
];

export const DEFAULT_BOT_TEXTS: BotTextRecord[] = [
  {
    key: "welcome_message",
    category: "message",
    label: "Xush kelibsiz xabari",
    value:
      "✨ <b>FStars Market</b>ga xush kelibsiz, <b>{full_name}</b>!\n\n" +
      "⭐ Post Stars: <b>{star_price} so‘m / ⭐</b> (min: {min_stars})\n" +
      "• 🌟 Hisobga Telegram Stars\n" +
      "• 💎 Telegram Premium va 📈 SMM xizmatlar\n" +
      "• 🎁 Oddiy Giftlar va 🎭 NFT Gift Ijara / Sotuv\n\n" +
      "Pastdagi tugmalardan foydalaning yoki <b>Market</b> ilovasini oching:",
  },
  {
    key: "post_stars_ask_link",
    category: "message",
    label: "Post Stars: havola so‘rash",
    value:
      "⭐ <b>Postga Stars yuborish</b>\n\n" +
      "1 ⭐ narxi: <b>{price} so‘m</b> (minimal: {min_stars})\n" +
      "Ommaviy Telegram post havolasini yuboring:\n" +
      "<i>Masalan: https://t.me/channel/123</i>",
  },
  {
    key: "post_stars_ask_amount",
    category: "message",
    label: "Post Stars: miqdor so‘rash",
    value:
      "⭐ 1 ta Post Star narxi: <b>{price} so‘m</b>\n" +
      "Minimal miqdor: <b>{min_stars}</b>\n\n" +
      "Nechta stars yubormoqchisiz? Raqam kiriting:",
  },
  {
    key: "catalog_choose_gift",
    category: "message",
    label: "Gift katalogi xabari",
    value: "🎁 <b>Telegram Giftlar katalogi</b>\nKerakli sovg‘ani tanlang:",
  },
  {
    key: "catalog_choose_premium",
    category: "message",
    label: "Premium katalogi xabari",
    value: "💎 <b>Telegram Premium tariflari</b>\nKerakli tarifni tanlang:",
  },
  {
    key: "catalog_choose_stars",
    category: "message",
    label: "Hisobga Stars katalogi",
    value: "🌟 <b>Hisobga Stars paketlari</b>\nKerakli paketni tanlang:",
  },
  {
    key: "catalog_choose_smm",
    category: "message",
    label: "SMM xizmatlari katalogi",
    value: "📈 <b>SMM va Kanal xizmatlari</b>\nKerakli xizmatni tanlang:",
  },
  {
    key: "catalog_ask_target",
    category: "message",
    label: "Qabul qiluvchi so‘rash",
    value:
      "👤 <b>Qabul qiluvchi</b>\n\n" +
      "<b>{title}</b> ({price} so‘m) uchun Telegram @username yoki havola yuboring yoxud «O‘zimga olish» tugmasini bosing:",
  },
  {
    key: "topup_ask_amount",
    category: "message",
    label: "Hisob to‘ldirish xabari",
    value:
      "💳 <b>Hisobni to‘ldirish</b>\n\n" +
      "To‘ldirmoqchi bo‘lgan summani so‘mda kiriting (minimal 1 000 so‘m):",
  },
  {
    key: "btn_gift",
    category: "button",
    label: "Tugma: Giftlar",
    value: "🎁 Giftlar",
  },
  {
    key: "btn_topup",
    category: "button",
    label: "Tugma: Hisob to‘ldirish",
    value: "💳 Hisob to‘ldirish",
  },
  {
    key: "btn_post_stars",
    category: "button",
    label: "Tugma: Post Stars",
    value: "⭐ Post Stars",
  },
  {
    key: "btn_stars_account",
    category: "button",
    label: "Tugma: Hisobga Stars",
    value: "🌟 Hisobga Stars",
  },
  {
    key: "btn_premium",
    category: "button",
    label: "Tugma: Premium",
    value: "💎 Premium",
  },
  {
    key: "btn_smm",
    category: "button",
    label: "Tugma: SMM xizmatlar",
    value: "📈 SMM xizmatlar",
  },
  {
    key: "btn_cabinet",
    category: "button",
    label: "Tugma: Kabinet",
    value: "👤 Kabinet",
  },
  {
    key: "btn_nft_rent",
    category: "button",
    label: "Tugma: NFT ijarasi",
    value: "🎭 NFT ijarasi",
  },
  {
    key: "btn_orders",
    category: "button",
    label: "Tugma: Buyurtmalar",
    value: "📦 Buyurtmalar",
  },
  {
    key: "btn_top",
    category: "button",
    label: "Tugma: Top-10",
    value: "🏆 Top-10",
  },
  {
    key: "btn_referral",
    category: "button",
    label: "Tugma: Referal",
    value: "🤝 Referal",
  },
  {
    key: "btn_self",
    category: "button",
    label: "Tugma: O‘zimga olish",
    value: "🙋‍♂️ O‘zimga olish",
  },
  {
    key: "btn_cancel",
    category: "button",
    label: "Tugma: Bekor qilish",
    value: "❌ Bekor qilish",
  },
];

export const RENTAL_PENDING_STATUSES = new Set([
  "awaiting_payment",
  "awaiting_review",
  "awaiting_account_link",
  "install_pending",
  "removal_pending",
]);

function nowSqlTimestamp(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

export class SqliteStore {
  public dbPath: string;
  private db: DatabaseSync;

  constructor(dbPath = "data/fstars.db") {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      const dir = path.dirname(dbPath);
      if (dir) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this._createTables();
    this._seedDefaults();
  }

  close(): void {
    this.db.close();
  }

  async createBackupSnapshot(destPath: string): Promise<string> {
    const dir = path.dirname(destPath);
    if (dir) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    await backup(this.db, destPath);
    return destPath;
  }

  private _createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        user_id INTEGER PRIMARY KEY,
        username TEXT,
        full_name TEXT NOT NULL,
        balance REAL DEFAULT 0.0,
        total_spent REAL DEFAULT 0.0,
        referrer_id INTEGER NULL,
        referrals_count INTEGER DEFAULT 0,
        register_bonus_paid INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        api_code TEXT NULL,
        title TEXT NOT NULL,
        price_uzs INTEGER NOT NULL,
        is_active INTEGER DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_uid TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        order_type TEXT NOT NULL,
        target TEXT NOT NULL,
        quantity INTEGER DEFAULT 1,
        amount_uzs INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        receipt_file_id TEXT NULL,
        receipt_unique_id TEXT UNIQUE NULL,
        payment_tx TEXT NULL,
        external_order_id TEXT NULL,
        item_title TEXT NULL,
        status TEXT NOT NULL,
        processed_by INTEGER NULL,
        admin_messages_json TEXT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_payment_tx
        ON orders(payment_tx) WHERE payment_tx IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_orders_user_id
        ON orders(user_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_status
        ON orders(status, id DESC);

      CREATE TABLE IF NOT EXISTS bot_texts (
        key TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        label TEXT NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS rental_nfts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        nft_address TEXT NOT NULL UNIQUE,
        daily_price_nano INTEGER NOT NULL CHECK (daily_price_nano > 0),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS nft_rentals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rental_uid TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL,
        nft_id INTEGER NOT NULL REFERENCES rental_nfts(id),
        duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
        amount_nano INTEGER NOT NULL CHECK (amount_nano > 0),
        wallet_address TEXT NOT NULL,
        payment_tx TEXT UNIQUE NULL,
        account_link TEXT NULL,
        status TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now')),
        activated_at TEXT NULL,
        expires_at TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_nft_rentals_user_status
        ON nft_rentals(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_nft_rentals_expiry
        ON nft_rentals(status, expires_at);
    `);
  }

  private _seedDefaults(): void {
    const insertSetting = this.db.prepare(
      "INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)"
    );
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      insertSetting.run(k, v);
    }

    const insertText = this.db.prepare(
      "INSERT OR IGNORE INTO bot_texts (key, category, label, value) VALUES (?, ?, ?, ?)"
    );
    for (const t of DEFAULT_BOT_TEXTS) {
      insertText.run(t.key, t.category, t.label, t.value);
    }

    const prodRow = this.db.prepare("SELECT COUNT(*) AS cnt FROM products").get() as {
      cnt: number;
    };
    if (!prodRow || prodRow.cnt === 0) {
      const insertProd = this.db.prepare(
        "INSERT INTO products (category, api_code, title, price_uzs, is_active) VALUES (?, ?, ?, ?, ?)"
      );
      for (const p of SEED_PRODUCTS) {
        insertProd.run(p[0], p[1], p[2], p[3], p[4]);
      }
    } else {
      const smmRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM products WHERE category = 'smm'")
        .get() as { cnt: number };
      if (!smmRow || smmRow.cnt === 0) {
        const insertProd = this.db.prepare(
          "INSERT INTO products (category, api_code, title, price_uzs, is_active) VALUES (?, ?, ?, ?, ?)"
        );
        for (const p of SEED_PRODUCTS.filter((x) => x[0] === "smm")) {
          insertProd.run(p[0], p[1], p[2], p[3], p[4]);
        }
      }
    }

    const nftRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM rental_nfts")
      .get() as { cnt: number };
    if (!nftRow || nftRow.cnt === 0) {
      const insertNft = this.db.prepare(
        "INSERT OR IGNORE INTO rental_nfts (title, nft_address, daily_price_nano, is_active) VALUES (?, ?, ?, ?)"
      );
      for (const n of SEED_NFTS) {
        insertNft.run(n.title, n.nft_address, n.daily_price_nano, n.is_active);
      }
    }
  }

  // ----- Settings -----
  getSetting(key: string, fallback = ""): string {
    const row = this.db
      .prepare("SELECT value FROM system_settings WHERE key = ?")
      .get(String(key)) as { value: string } | undefined;
    if (row) return String(row.value);
    return key in DEFAULT_SETTINGS ? DEFAULT_SETTINGS[key] : fallback;
  }

  getIntSetting(key: string, fallback = 0): number {
    const raw = this.getSetting(key, String(fallback));
    const num = Number(raw);
    return Number.isFinite(num) ? Math.trunc(num) : fallback;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare(
        "INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(String(key), String(value));
  }

  // ----- Bot Texts (CMS from fstars v1) -----
  getAllTexts(): BotTextRecord[] {
    return this.db
      .prepare("SELECT key, category, label, value FROM bot_texts ORDER BY category, key")
      .all() as unknown as BotTextRecord[];
  }

  getTextEntry(key: string): BotTextRecord | null {
    const row = this.db
      .prepare("SELECT key, category, label, value FROM bot_texts WHERE key = ?")
      .get(key) as unknown as BotTextRecord | undefined;
    return row || null;
  }

  getText(key: string, vars: Record<string, string | number> = {}): string {
    const entry = this.getTextEntry(key);
    let out = entry ? entry.value : key;
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
    return out;
  }

  getButtonLabel(key: string): string {
    const entry = this.getTextEntry(key);
    return entry ? entry.value : key;
  }

  updateText(key: string, value: string): boolean {
    const res = this.db
      .prepare("UPDATE bot_texts SET value = ? WHERE key = ?")
      .run(String(value), String(key));
    return Number(res.changes) > 0;
  }

  resetText(key: string): boolean {
    const def = DEFAULT_BOT_TEXTS.find((t) => t.key === key);
    if (!def) return false;
    this.db
      .prepare("UPDATE bot_texts SET value = ? WHERE key = ?")
      .run(def.value, def.key);
    return true;
  }

  // ----- Users -----
  getOrCreateUser(
    userId: number,
    username: string | null,
    fullName: string,
    initialBalance = 0,
    referrerId: number | null = null
  ): { user: UserRecord; created: boolean } {
    const existing = this.getUserById(userId);
    if (existing) {
      this.db
        .prepare("UPDATE users SET username = ?, full_name = ? WHERE user_id = ?")
        .run(username, fullName, userId);
      return {
        user: { ...existing, username, full_name: fullName },
        created: false,
      };
    }

    let validReferrer: number | null = null;
    if (referrerId && referrerId !== userId && this.getUserById(referrerId)) {
      validReferrer = referrerId;
    }

    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
          "INSERT INTO users (user_id, username, full_name, balance, referrer_id, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(
          userId,
          username,
          fullName,
          initialBalance,
          validReferrer,
          nowSqlTimestamp()
        );
      if (validReferrer !== null) {
        this.db
          .prepare(
            "UPDATE users SET referrals_count = referrals_count + 1 WHERE user_id = ?"
          )
          .run(validReferrer);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return {
      user: this.getUserById(userId)!,
      created: true,
    };
  }

  getUserById(userId: number): UserRecord | null {
    const row = this.db
      .prepare("SELECT * FROM users WHERE user_id = ?")
      .get(userId) as unknown as UserRecord | undefined;
    return row || null;
  }

  getAllUserIds(): number[] {
    const rows = this.db
      .prepare("SELECT user_id FROM users WHERE user_id > 0")
      .all() as Array<{ user_id: number }>;
    return rows.map((r) => Number(r.user_id));
  }

  countUsers(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users")
      .get() as { cnt: number };
    return Number(row?.cnt || 0);
  }

  creditBalance(userId: number, amount: number): void {
    this.db
      .prepare("UPDATE users SET balance = balance + ? WHERE user_id = ?")
      .run(amount, userId);
  }

  addTotalSpent(userId: number, amount: number): void {
    this.db
      .prepare(
        "UPDATE users SET total_spent = MAX(0, total_spent + ?) WHERE user_id = ?"
      )
      .run(amount, userId);
  }

  claimRegisterBonus(userId: number): number | null {
    const user = this.getUserById(userId);
    if (!user || user.register_bonus_paid || !user.referrer_id) return null;
    const res = this.db
      .prepare(
        "UPDATE users SET register_bonus_paid = 1 WHERE user_id = ? AND register_bonus_paid = 0 AND referrer_id IS NOT NULL"
      )
      .run(userId);
    if (Number(res.changes) === 0) return null;
    return Number(user.referrer_id);
  }

  getTopSpenders(limit = 10): UserRecord[] {
    return this.db
      .prepare("SELECT * FROM users ORDER BY total_spent DESC, user_id ASC LIMIT ?")
      .all(limit) as unknown as UserRecord[];
  }

  // ----- Products -----
  getActiveCatalog(): ProductRecord[] {
    return this.db
      .prepare("SELECT * FROM products WHERE is_active = 1 ORDER BY category, price_uzs ASC")
      .all() as unknown as ProductRecord[];
  }

  getAllProducts(): ProductRecord[] {
    return this.db
      .prepare("SELECT * FROM products ORDER BY category, price_uzs ASC, id ASC")
      .all() as unknown as ProductRecord[];
  }

  getProductById(productId: number): ProductRecord | null {
    const row = this.db
      .prepare("SELECT * FROM products WHERE id = ?")
      .get(productId) as unknown as ProductRecord | undefined;
    return row || null;
  }

  createProduct(data: {
    category: ProductCategory;
    title: string;
    price_uzs: number;
    api_code?: string | null;
  }): ProductRecord {
    const res = this.db
      .prepare(
        "INSERT INTO products (category, api_code, title, price_uzs, is_active) VALUES (?, ?, ?, ?, 1)"
      )
      .run(
        data.category,
        data.api_code ?? null,
        data.title,
        Math.round(data.price_uzs)
      );
    return this.getProductById(Number(res.lastInsertRowid))!;
  }

  toggleProduct(productId: number): ProductRecord | null {
    const p = this.getProductById(productId);
    if (!p) return null;
    const next = p.is_active ? 0 : 1;
    this.db
      .prepare("UPDATE products SET is_active = ? WHERE id = ?")
      .run(next, productId);
    return this.getProductById(productId);
  }

  updateProductPrice(productId: number, priceUzs: number): boolean {
    const res = this.db
      .prepare("UPDATE products SET price_uzs = ? WHERE id = ?")
      .run(Math.round(priceUzs), productId);
    return Number(res.changes) > 0;
  }

  deleteProduct(productId: number): boolean {
    const res = this.db
      .prepare("DELETE FROM products WHERE id = ?")
      .run(productId);
    return Number(res.changes) > 0;
  }

  getProductsByCategory(
    category: ProductCategory,
    activeOnly = false
  ): ProductRecord[] {
    const sql = activeOnly
      ? "SELECT * FROM products WHERE category = ? AND is_active = 1 ORDER BY price_uzs ASC, id ASC"
      : "SELECT * FROM products WHERE category = ? ORDER BY price_uzs ASC, id ASC";
    return this.db.prepare(sql).all(category) as unknown as ProductRecord[];
  }

  // ----- Orders -----
  static generateOrderUid(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
    return `ORD-${y}${m}${d}-${rand}`;
  }

  createOrder(input: {
    order_uid: string;
    user_id: number;
    order_type: string;
    target: string;
    quantity: number;
    amount_uzs: number;
    payment_method: string;
    status?: OrderStatus;
    item_title?: string | null;
  }): OrderRecord {
    this.db
      .prepare(
        `INSERT INTO orders (
          order_uid, user_id, order_type, target, quantity, amount_uzs,
          payment_method, item_title, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.order_uid,
        input.user_id,
        input.order_type,
        input.target,
        input.quantity,
        Math.round(input.amount_uzs),
        input.payment_method,
        input.item_title ?? null,
        input.status ?? "pending",
        nowSqlTimestamp()
      );
    return this.getOrderByUid(input.order_uid)!;
  }

  getOrderByUid(orderUid: string): OrderRecord | null {
    const row = this.db
      .prepare("SELECT * FROM orders WHERE order_uid = ?")
      .get(orderUid) as unknown as OrderRecord | undefined;
    return row || null;
  }

  payOrderFromBalance(orderUid: string, userId: number, amount: number): boolean {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const order = this.getOrderByUid(orderUid);
      if (!order || order.user_id !== userId || order.status !== "pending") {
        this.db.exec("ROLLBACK");
        return false;
      }
      const resUser = this.db
        .prepare(
          "UPDATE users SET balance = balance - ?, total_spent = total_spent + ? WHERE user_id = ? AND balance >= ?"
        )
        .run(amount, amount, userId, amount);
      if (Number(resUser.changes) === 0) {
        this.db.exec("ROLLBACK");
        return false;
      }
      this.db
        .prepare(
          "UPDATE orders SET payment_method = 'balance', status = 'processing' WHERE order_uid = ? AND status = 'pending'"
        )
        .run(orderUid);
      this.db.exec("COMMIT");
      return true;
    } catch {
      this.db.exec("ROLLBACK");
      return false;
    }
  }

  cancelPendingOrder(orderUid: string, userId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE orders SET status = 'cancelled' WHERE order_uid = ? AND user_id = ? AND status = 'pending' AND receipt_file_id IS NULL"
      )
      .run(orderUid, userId);
    return Number(res.changes) > 0;
  }

  receiptExists(receiptUniqueId: string): boolean {
    const row = this.db
      .prepare("SELECT 1 AS found FROM orders WHERE receipt_unique_id = ?")
      .get(receiptUniqueId);
    return Boolean(row);
  }

  setOrderReceipt(
    orderUid: string,
    receiptFileId: string,
    receiptUniqueId: string
  ): boolean {
    try {
      const res = this.db
        .prepare(
          "UPDATE orders SET receipt_file_id = ?, receipt_unique_id = ? WHERE order_uid = ? AND status = 'pending' AND receipt_file_id IS NULL"
        )
        .run(receiptFileId, receiptUniqueId, orderUid);
      return Number(res.changes) > 0;
    } catch {
      return false;
    }
  }

  markOrderPaidExternal(
    orderUid: string,
    paymentMethod: string,
    paymentTx: string,
    newStatus: OrderStatus = "processing"
  ): boolean {
    try {
      const res = this.db
        .prepare(
          "UPDATE orders SET payment_method = ?, payment_tx = ?, status = ? WHERE order_uid = ? AND status = 'pending'"
        )
        .run(paymentMethod, paymentTx, newStatus, orderUid);
      return Number(res.changes) > 0;
    } catch {
      return false;
    }
  }

  setOrderAdminMessages(orderUid: string, messages: Record<string, number>): void {
    this.db
      .prepare("UPDATE orders SET admin_messages_json = ? WHERE order_uid = ?")
      .run(JSON.stringify(messages), orderUid);
  }

  claimPendingOrder(orderUid: string, adminId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE orders SET status = 'processing', processed_by = ? WHERE order_uid = ? AND status = 'pending'"
      )
      .run(adminId, orderUid);
    return Number(res.changes) > 0;
  }

  rejectPendingOrder(orderUid: string, adminId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE orders SET status = 'rejected', processed_by = ? WHERE order_uid = ? AND status = 'pending'"
      )
      .run(adminId, orderUid);
    return Number(res.changes) > 0;
  }

  completeProcessingOrder(orderUid: string, adminId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE orders SET status = 'completed', processed_by = ? WHERE order_uid = ? AND status = 'processing'"
      )
      .run(adminId, orderUid);
    return Number(res.changes) > 0;
  }

  updateOrderStatus(
    orderUid: string,
    status: OrderStatus,
    processedBy: number | null = null,
    externalOrderId: string | null = null
  ): void {
    this.db
      .prepare(
        `UPDATE orders
         SET status = ?,
             processed_by = COALESCE(?, processed_by),
             external_order_id = COALESCE(?, external_order_id)
         WHERE order_uid = ?`
      )
      .run(status, processedBy, externalOrderId, orderUid);
  }

  getUserOrders(userId: number, limit = 30): OrderRecord[] {
    return this.db
      .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ?")
      .all(userId, limit) as unknown as OrderRecord[];
  }

  getLatestPendingOrder(userId: number): OrderRecord | null {
    const row = this.db
      .prepare(
        "SELECT * FROM orders WHERE user_id = ? AND status = 'pending' AND receipt_file_id IS NULL ORDER BY id DESC LIMIT 1"
      )
      .get(userId) as unknown as OrderRecord | undefined;
    return row || null;
  }

  getAdminOrders(
    status: string | null = null,
    limit = 50
  ): Array<OrderRecord & { username: string | null; full_name: string | null }> {
    if (status) {
      return this.db
        .prepare(
          `SELECT o.*, u.username, u.full_name
           FROM orders o
           LEFT JOIN users u ON u.user_id = o.user_id
           WHERE o.status = ?
           ORDER BY o.id DESC LIMIT ?`
        )
        .all(status, limit) as unknown as Array<
        OrderRecord & { username: string | null; full_name: string | null }
      >;
    }
    return this.db
      .prepare(
        `SELECT o.*, u.username, u.full_name
         FROM orders o
         LEFT JOIN users u ON u.user_id = o.user_id
         ORDER BY o.id DESC LIMIT ?`
      )
      .all(limit) as unknown as Array<
      OrderRecord & { username: string | null; full_name: string | null }
    >;
  }

  getProcessingPostStarsOrders(): OrderRecord[] {
    return this.db
      .prepare(
        "SELECT * FROM orders WHERE order_type = 'post_stars' AND status = 'processing' AND external_order_id IS NOT NULL"
      )
      .all() as unknown as OrderRecord[];
  }

  countUserPendingOrders(userId: number): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ? AND status IN ('pending', 'processing', 'review')"
      )
      .get(userId) as { cnt: number };
    return Number(row?.cnt || 0);
  }

  getOrderStatusCounts(): Record<string, number> {
    const rows = this.db
      .prepare("SELECT status, COUNT(*) AS cnt FROM orders GROUP BY status")
      .all() as Array<{ status: string; cnt: number }>;
    const out: Record<string, number> = {};
    for (const r of rows) out[r.status] = Number(r.cnt);
    return out;
  }

  getOrderStats(): {
    total_orders: number;
    total_revenue: number;
    today_orders: number;
    today_revenue: number;
  } {
    const todayPrefix = `${nowSqlTimestamp().slice(0, 10)}%`;
    const row = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           COALESCE(SUM(CASE WHEN status IN ('completed','processing','partial') THEN amount_uzs ELSE 0 END), 0) AS total_revenue,
           COALESCE(SUM(CASE WHEN created_at LIKE ? THEN 1 ELSE 0 END), 0) AS today_orders,
           COALESCE(SUM(CASE WHEN created_at LIKE ? AND status IN ('completed','processing','partial') THEN amount_uzs ELSE 0 END), 0) AS today_revenue
         FROM orders`
      )
      .get(todayPrefix, todayPrefix) as Record<string, number>;
    return {
      total_orders: Number(row?.total_orders || 0),
      total_revenue: Number(row?.total_revenue || 0),
      today_orders: Number(row?.today_orders || 0),
      today_revenue: Number(row?.today_revenue || 0),
    };
  }

  // ----- NFTs & Manual Rentals -----
  getReservedNftIds(): Set<number> {
    const rows = this.db
      .prepare(
        "SELECT DISTINCT nft_id FROM nft_rentals WHERE status IN ('awaiting_payment','awaiting_review','awaiting_account_link','install_pending','removal_pending','active')"
      )
      .all() as Array<{ nft_id: number }>;
    return new Set(rows.map((r) => Number(r.nft_id)));
  }

  getNfts(activeOnly = true): RentalNftRecord[] {
    const all = this.db
      .prepare("SELECT * FROM rental_nfts ORDER BY id DESC")
      .all() as unknown as RentalNftRecord[];
    if (!activeOnly) return all;
    const reserved = this.getReservedNftIds();
    return all.filter((n) => Boolean(n.is_active) && !reserved.has(n.id));
  }

  getNft(nftId: number): RentalNftRecord | null {
    const row = this.db
      .prepare("SELECT * FROM rental_nfts WHERE id = ?")
      .get(nftId) as unknown as RentalNftRecord | undefined;
    return row || null;
  }

  createNft(title: string, nftAddress: string, dailyPriceNano: number): number {
    try {
      const res = this.db
        .prepare(
          "INSERT INTO rental_nfts (title, nft_address, daily_price_nano, is_active, created_at) VALUES (?, ?, ?, 1, ?)"
        )
        .run(title, nftAddress, dailyPriceNano, nowSqlTimestamp());
      return Number(res.lastInsertRowid);
    } catch (err) {
      const msg = String((err as Error)?.message || "");
      if (msg.includes("UNIQUE")) {
        const dup = new Error("duplicate_nft") as Error & { code?: string };
        dup.code = "DUPLICATE_NFT";
        throw dup;
      }
      throw err;
    }
  }

  toggleNft(nftId: number): number | null {
    const nft = this.getNft(nftId);
    if (!nft) return null;
    const next = nft.is_active ? 0 : 1;
    this.db
      .prepare("UPDATE rental_nfts SET is_active = ? WHERE id = ?")
      .run(next, nftId);
    return next;
  }

  updateNftPrice(nftId: number, dailyPriceNano: number): boolean {
    const res = this.db
      .prepare("UPDATE rental_nfts SET daily_price_nano = ? WHERE id = ?")
      .run(dailyPriceNano, nftId);
    return Number(res.changes) > 0;
  }

  getRental(rentalId: number): NftRentalRecord | null {
    const row = this.db
      .prepare(
        `SELECT r.*, n.title AS nft_title, n.nft_address, n.daily_price_nano
         FROM nft_rentals r
         JOIN rental_nfts n ON n.id = r.nft_id
         WHERE r.id = ?`
      )
      .get(rentalId) as unknown as NftRentalRecord | undefined;
    return row || null;
  }

  getPendingRentals(limit = 50): NftRentalRecord[] {
    return this.db
      .prepare(
        `SELECT r.*, n.title AS nft_title, n.nft_address, n.daily_price_nano
         FROM nft_rentals r
         JOIN rental_nfts n ON n.id = r.nft_id
         WHERE r.status IN ('awaiting_payment','awaiting_review','awaiting_account_link','install_pending','removal_pending')
         ORDER BY r.id DESC LIMIT ?`
      )
      .all(limit) as unknown as NftRentalRecord[];
  }

  getUserPendingRental(userId: number): NftRentalRecord | null {
    const row = this.db
      .prepare(
        `SELECT r.*, n.title AS nft_title, n.nft_address, n.daily_price_nano
         FROM nft_rentals r
         JOIN rental_nfts n ON n.id = r.nft_id
         WHERE r.user_id = ?
           AND r.status IN ('awaiting_payment','awaiting_review','awaiting_account_link','install_pending','removal_pending')
         ORDER BY r.id DESC LIMIT 1`
      )
      .get(userId) as unknown as NftRentalRecord | undefined;
    return row || null;
  }

  countUserActiveRentals(userId: number): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM nft_rentals WHERE user_id = ? AND status = 'active'")
      .get(userId) as { cnt: number };
    return Number(row?.cnt || 0);
  }

  getUserRentals(userId: number, limit = 20): NftRentalRecord[] {
    return this.db
      .prepare(
        `SELECT r.*, n.title AS nft_title, n.nft_address, n.daily_price_nano
         FROM nft_rentals r
         JOIN rental_nfts n ON n.id = r.nft_id
         WHERE r.user_id = ?
         ORDER BY r.id DESC LIMIT ?`
      )
      .all(userId, limit) as unknown as NftRentalRecord[];
  }

  createRental(input: {
    rental_uid: string;
    user_id: number;
    nft_id: number;
    duration_days: number;
    amount_nano: number;
    wallet_address: string;
  }): NftRentalRecord | null {
    if (this.getUserPendingRental(input.user_id)) return null;
    const nft = this.getNft(input.nft_id);
    if (!nft || !nft.is_active) return null;
    if (this.getReservedNftIds().has(input.nft_id)) return null;

    const res = this.db
      .prepare(
        `INSERT INTO nft_rentals (
          rental_uid, user_id, nft_id, duration_days, amount_nano, wallet_address, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_payment', ?)`
      )
      .run(
        input.rental_uid,
        input.user_id,
        input.nft_id,
        input.duration_days,
        input.amount_nano,
        input.wallet_address,
        nowSqlTimestamp()
      );
    return this.getRental(Number(res.lastInsertRowid));
  }

  cancelUnpaidRental(rentalId: number, userId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE nft_rentals SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'awaiting_payment'"
      )
      .run(rentalId, userId);
    return Number(res.changes) > 0;
  }

  submitRentalPaymentTx(rentalId: number, userId: number, tx: string): boolean {
    try {
      const res = this.db
        .prepare(
          "UPDATE nft_rentals SET payment_tx = ?, status = 'awaiting_review' WHERE id = ? AND user_id = ? AND status = 'awaiting_payment'"
        )
        .run(tx, rentalId, userId);
      return Number(res.changes) > 0;
    } catch {
      return false;
    }
  }

  approveRentalPayment(rentalId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE nft_rentals SET status = 'awaiting_account_link' WHERE id = ? AND status = 'awaiting_review'"
      )
      .run(rentalId);
    return Number(res.changes) > 0;
  }

  submitRentalAccountLink(
    rentalId: number,
    userId: number,
    accountLink: string
  ): boolean {
    const res = this.db
      .prepare(
        "UPDATE nft_rentals SET account_link = ?, status = 'install_pending' WHERE id = ? AND user_id = ? AND status = 'awaiting_account_link'"
      )
      .run(accountLink, rentalId, userId);
    return Number(res.changes) > 0;
  }

  activateRental(rentalId: number): boolean {
    const rental = this.getRental(rentalId);
    if (!rental || rental.status !== "install_pending") return false;
    const now = new Date();
    const expires = new Date(now.getTime() + rental.duration_days * 86400 * 1000);
    const actIso = now.toISOString().replace("T", " ").slice(0, 19);
    const expIso = expires.toISOString().replace("T", " ").slice(0, 19);
    const res = this.db
      .prepare(
        "UPDATE nft_rentals SET status = 'active', activated_at = ?, expires_at = ? WHERE id = ? AND status = 'install_pending'"
      )
      .run(actIso, expIso, rentalId);
    return Number(res.changes) > 0;
  }

  completeRentalRemoval(rentalId: number): boolean {
    const res = this.db
      .prepare(
        "UPDATE nft_rentals SET status = 'expired', account_link = NULL WHERE id = ? AND status = 'removal_pending'"
      )
      .run(rentalId);
    return Number(res.changes) > 0;
  }

  markDueRentalsForRemoval(): NftRentalRecord[] {
    const nowIso = nowSqlTimestamp();
    const due = this.db
      .prepare(
        `SELECT r.*, n.title AS nft_title, n.nft_address, n.daily_price_nano
         FROM nft_rentals r
         JOIN rental_nfts n ON n.id = r.nft_id
         WHERE r.status = 'active' AND r.expires_at IS NOT NULL AND r.expires_at <= ?`
      )
      .all(nowIso) as unknown as NftRentalRecord[];
    if (due.length > 0) {
      this.db
        .prepare(
          "UPDATE nft_rentals SET status = 'removal_pending' WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?"
        )
        .run(nowIso);
    }
    return due;
  }

  // ----- Audit Logs -----
  logAudit(adminId: number, action: string, details: string): void {
    this.db
      .prepare(
        "INSERT INTO audit_logs (admin_id, action, details, created_at) VALUES (?, ?, ?, ?)"
      )
      .run(adminId, action, details, nowSqlTimestamp());
  }

  getAuditLogs(limit = 50): AuditLogRecord[] {
    return this.db
      .prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?")
      .all(limit) as unknown as AuditLogRecord[];
  }
}
