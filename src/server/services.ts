import crypto from "node:crypto";

export class TonService {
  private tonApiUrl: string;
  private tonApiKey: string;

  constructor(tonApiUrl = "https://tonapi.io/v2", tonApiKey = "") {
    this.tonApiUrl = (tonApiUrl || "https://tonapi.io/v2").replace(/\/+$/, "");
    this.tonApiKey = (tonApiKey || "").trim();
  }

  async findMatchingPayment(
    wallet: string,
    expectedNano: number,
    expectedComment: string,
    maxAgeSeconds = 86400
  ): Promise<string | null> {
    const cleanWallet = String(wallet || "").trim();
    const comment = String(expectedComment || "").trim();
    if (!cleanWallet || !comment || expectedNano <= 0) return null;

    const minNano = Math.floor(expectedNano * 0.99);
    const cutoff = Math.floor(Date.now() / 1000) - maxAgeSeconds;

    try {
      const url = `${this.tonApiUrl}/blockchain/accounts/${encodeURIComponent(
        cleanWallet
      )}/transactions?limit=30`;
      const headers: Record<string, string> = this.tonApiKey
        ? { Authorization: `Bearer ${this.tonApiKey}` }
        : {};
      const resp = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { transactions?: Array<Record<string, unknown>> };
        for (const tx of data.transactions || []) {
          const utime = Number(tx.utime || 0);
          if (utime && utime < cutoff) continue;
          const inMsg = (tx.in_msg || {}) as Record<string, unknown>;
          const val = Number(inMsg.value || 0);
          if (val < minNano) continue;
          const decoded = (inMsg.decoded_body || {}) as Record<string, unknown>;
          const text = String(decoded.text || inMsg.message || "").trim();
          const txHash = tx.hash ? String(tx.hash) : "";
          if (text === comment && txHash) return txHash;
        }
      }
    } catch {
      // fallback to toncenter
    }

    try {
      const url = `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(
        cleanWallet
      )}&limit=30`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (resp.ok) {
        const data = (await resp.json()) as {
          ok?: boolean;
          result?: Array<Record<string, unknown>>;
        };
        if (!data.ok) return null;
        for (const tx of data.result || []) {
          const utime = Number(tx.utime || 0);
          if (utime && utime < cutoff) continue;
          const inMsg = (tx.in_msg || {}) as Record<string, unknown>;
          const val = Number(inMsg.value || 0);
          if (val < minNano) continue;
          const msgText = String(inMsg.message || "").trim();
          const txObj = (tx.transaction_id || {}) as Record<string, unknown>;
          const txId = txObj.hash ? String(txObj.hash) : "";
          if (msgText === comment && txId) return txId;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }
}

const FRAGMENT_BASE = "https://fragment.com";

function htmlUnescape(str: string): string {
  return String(str || "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'");
}

function parseTonFloat(raw: string): number {
  const n = Number(String(raw || "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

export interface FragmentItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  price_ton: number;
  price_label: string;
  url: string;
  image_url: string | null;
  collection: string | null;
}

export interface FragmentCollection {
  slug: string;
  name: string;
  image_url: string | null;
}

function parseGiftCollections(rawHtml: string): FragmentCollection[] {
  const re =
    /data-value="([^"]+)"[^>]*>[\s\S]*?(?:<img[^>]+src="([^"]+)"[^>]*>[\s\S]*?)?tm-main-filters-name">([^<]+)</g;
  const collections: FragmentCollection[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawHtml)) !== null) {
    const slug = m[1].trim();
    const img = m[2] || "";
    const name = m[3];
    if (!slug || slug === "all" || seen.has(slug)) continue;
    seen.add(slug);
    const imgUrl = img
      ? img.startsWith("http")
        ? img
        : `${FRAGMENT_BASE}${img}`
      : null;
    collections.push({
      slug,
      name: htmlUnescape(name.trim()),
      image_url: imgUrl,
    });
  }
  return collections;
}

function parseGiftsHtml(
  rawHtml: string,
  collectionSlug: string | null = null
): FragmentItem[] {
  const cardRe =
    /<a\s+href="(\/gift\/([^"?]+)[^"]*)"[^>]*class="[^"]*tm-grid-item[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  const items: FragmentItem[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(rawHtml)) !== null) {
    const [, href, slugId, block] = m;
    if (seen.has(slugId)) continue;
    seen.add(slugId);
    const nameM = block.match(/class="item-name">([^<]+)</);
    const numM = block.match(/class="item-num">([^<]+)</);
    const priceM = block.match(/icon-ton"[^>]*>([\d,.]+)</);
    const imgM = block.match(/<img[^>]+src="([^"]+)"/);
    const name = nameM ? htmlUnescape(nameM[1].trim()) : slugId;
    const num = numM ? htmlUnescape(numM[1].trim()) : "";
    const title = `${name} ${num}`.trim();
    const priceTon = priceM ? parseTonFloat(priceM[1]) : 0;
    const colSlug = collectionSlug || slugId.split("-", 1)[0];
    let imgUrl = imgM ? imgM[1] : null;
    if (imgUrl && !imgUrl.startsWith("http")) {
      imgUrl = `${FRAGMENT_BASE}${imgUrl}`;
    }
    items.push({
      id: `gift:${slugId}`,
      category: "gifts",
      title,
      subtitle: `Gift • ${colSlug}`,
      price_ton: priceTon,
      price_label: `${priceTon} TON`,
      url: `${FRAGMENT_BASE}${href.split("?", 1)[0]}`,
      image_url: imgUrl,
      collection: colSlug,
    });
  }
  return items;
}

function parseTableItemsHtml(
  rawHtml: string,
  category: "usernames" | "numbers"
): FragmentItem[] {
  const rowRe = /<tr[^>]*class="[^"]*tm-row-selectable[^"]*"[^>]*>([\s\S]*?)<\/tr>/g;
  const items: FragmentItem[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(rawHtml)) !== null) {
    const row = m[1];
    const hrefM = row.match(/href="(\/(?:username|number)\/[^"?]+)"/);
    const valM = row.match(/tm-value"[^>]*>([^<]+)</);
    const priceM = row.match(/icon-ton"[^>]*>([\d,.]+)</);
    if (!hrefM || !valM) continue;
    const href = hrefM[1];
    if (seen.has(href)) continue;
    seen.add(href);
    const title = htmlUnescape(valM[1].trim());
    const priceTon = priceM ? parseTonFloat(priceM[1]) : 0;
    items.push({
      id: `${category}:${href}`,
      category,
      title,
      subtitle:
        category === "usernames"
          ? "Telegram Username NFT"
          : "Anonymous +888 Number NFT",
      price_ton: priceTon,
      price_label: `${priceTon} TON`,
      url: `${FRAGMENT_BASE}${href}`,
      image_url: null,
      collection: null,
    });
  }
  return items;
}

export class FragmentService {
  private cacheTtlMs: number;
  private lastFetch = 0;
  private items: FragmentItem[] = [];
  private collections: FragmentCollection[] = [];
  private collectionCache = new Map<string, { ts: number; items: FragmentItem[] }>();
  private inflight: Promise<void> | null = null;

  constructor(cacheTtlSeconds = 300) {
    this.cacheTtlMs = cacheTtlSeconds * 1000;
  }

  private async _fetchText(url: string): Promise<string> {
    const resp = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.text();
  }

  async refresh(force = false): Promise<void> {
    const now = Date.now();
    if (!force && this.items.length > 0 && now - this.lastFetch < this.cacheTtlMs) {
      return;
    }
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      try {
        const [giftsHtml, usernamesHtml, numbersHtml] = await Promise.all([
          this._fetchText(`${FRAGMENT_BASE}/gifts?filter=sale`),
          this._fetchText(`${FRAGMENT_BASE}/?filter=sale`),
          this._fetchText(`${FRAGMENT_BASE}/numbers?filter=sale`),
        ]);
        const collections = parseGiftCollections(giftsHtml);
        const gifts = parseGiftsHtml(giftsHtml);
        const usernames = parseTableItemsHtml(usernamesHtml, "usernames");
        const numbers = parseTableItemsHtml(numbersHtml, "numbers");
        const combined = [...gifts, ...usernames, ...numbers];
        if (combined.length > 0) {
          this.collections = collections;
          this.items = combined;
          this.lastFetch = Date.now();
        }
      } catch {
        // graceful fallback
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  async getCollectionGifts(collection: string): Promise<FragmentItem[]> {
    const now = Date.now();
    const cached = this.collectionCache.get(collection);
    if (cached && now - cached.ts < this.cacheTtlMs) return cached.items;
    try {
      const rawHtml = await this._fetchText(
        `${FRAGMENT_BASE}/gifts/${encodeURIComponent(collection)}?filter=sale`
      );
      const parsed = parseGiftsHtml(rawHtml, collection);
      this.collectionCache.set(collection, { ts: Date.now(), items: parsed });
      return parsed;
    } catch {
      return cached ? cached.items : [];
    }
  }

  async queryItems({
    category = "all",
    collection = null as string | null,
    search = "",
    sort = "default",
    limit = 60,
    offset = 0,
  } = {}) {
    await this.refresh();
    let pool: FragmentItem[];
    if (category === "gifts" && collection && collection !== "all") {
      pool = [...(await this.getCollectionGifts(collection))];
    } else {
      pool = [...this.items];
    }

    const counts = {
      all: this.items.length,
      gifts: this.items.filter((i) => i.category === "gifts").length,
      usernames: this.items.filter((i) => i.category === "usernames").length,
      numbers: this.items.filter((i) => i.category === "numbers").length,
      rent: 0,
    };

    if (category !== "all") {
      pool = pool.filter((i) => i.category === category);
    }
    if (search) {
      const q = search.toLowerCase().trim();
      pool = pool.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.subtitle.toLowerCase().includes(q) ||
          (i.collection && i.collection.toLowerCase().includes(q))
      );
    }
    if (sort === "price_asc") {
      pool.sort((a, b) => a.price_ton - b.price_ton);
    } else if (sort === "price_desc") {
      pool.sort((a, b) => b.price_ton - a.price_ton);
    }

    const total = pool.length;
    const sliced = pool.slice(offset, offset + limit);
    return {
      ok: true,
      total,
      counts,
      collections: this.collections,
      items: sliced,
    };
  }
}

export class GifterService {
  private baseUrl: string;
  private apiKey: string;

  constructor(baseUrl = "", apiKey = "") {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.apiKey = String(apiKey || "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl && this.apiKey);
  }

  async getPriceInfo(): Promise<{
    ok: boolean;
    result?: { price_per_star?: number; currency?: string };
    error?: string;
  }> {
    if (!this.baseUrl) {
      return { ok: true, result: { price_per_star: 200, currency: "UZS" } };
    }
    try {
      const resp = await fetch(`${this.baseUrl}/v1/price`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      return (await resp.json()) as {
        ok: boolean;
        result?: { price_per_star?: number; currency?: string };
      };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  async createPostStarsOrder(
    link: string,
    stars: number,
    clientRef: string
  ): Promise<{
    ok: boolean;
    result?: { id?: string; status?: string };
    error?: unknown;
    detail?: string;
  }> {
    if (!this.baseUrl) {
      return {
        ok: true,
        result: { id: `gifter-local-${clientRef}`, status: "done" },
      };
    }
    try {
      const resp = await fetch(`${this.baseUrl}/v1/post-stars`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          link,
          stars,
          client_ref: clientRef,
          wait: false,
        }),
        signal: AbortSignal.timeout(15000),
      });
      return (await resp.json()) as {
        ok: boolean;
        result?: { id?: string; status?: string };
        error?: unknown;
      };
    } catch (err) {
      return { ok: false, error: "network_error", detail: String(err) };
    }
  }

  async getOrderStatus(externalOrderId: string): Promise<{
    ok: boolean;
    result?: { status?: string };
  }> {
    if (!this.baseUrl) {
      return { ok: true, result: { status: "done" } };
    }
    try {
      const resp = await fetch(
        `${this.baseUrl}/v1/orders/${encodeURIComponent(externalOrderId)}`,
        {
          headers: { Authorization: `Bearer ${this.apiKey}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      return (await resp.json()) as {
        ok: boolean;
        result?: { status?: string };
      };
    } catch {
      return { ok: false };
    }
  }
}

export interface ApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  httpStatus?: number;
  status?: number;
  code?: string;
  message?: string;
  result?: T;
  raw?: unknown;
  [key: string]: unknown;
}

export class ApilarimService {
  private baseUrl: string;
  private apiKey: string;
  private cache = new Map<string, { expiresAt: number; data: ApiResponse }>();

  constructor(
    baseUrl = "https://apilarim.uz/api/v2",
    apiKey = ""
  ) {
    this.baseUrl = String(baseUrl || "https://apilarim.uz/api/v2").replace(/\/+$/, "");
    this.apiKey = String(apiKey || "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl && this.apiKey);
  }

  static makeIdempotencyKey(prefix = "fs"): string {
    return `${prefix}_${Date.now().toString(36)}_${crypto
      .randomBytes(5)
      .toString("hex")}`;
  }

  private _getCached(key: string): ApiResponse | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.data;
  }

  private _setCached(key: string, data: ApiResponse, ttlMs: number): void {
    this.cache.set(key, { expiresAt: Date.now() + ttlMs, data });
  }

  invalidateCache(prefix = ""): void {
    if (!prefix) {
      this.cache.clear();
      return;
    }
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
  }

  private async _request(
    method: string,
    endpoint: string,
    {
      query = null as Record<string, unknown> | null,
      body = null as Record<string, unknown> | null,
      idempotencyKey = null as string | null,
      timeoutMs = 30000,
    } = {}
  ): Promise<ApiResponse> {
    if (!this.apiKey) {
      return {
        ok: false,
        httpStatus: 503,
        code: "API_NOT_CONFIGURED",
        message: "APILARIM_API_KEY serverda sozlanmagan.",
      };
    }

    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = new URL(`${this.baseUrl}${cleanEndpoint}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && String(v).trim() !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-API-Key": this.apiKey,
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (body !== null) headers["Content-Type"] = "application/json";
    if (idempotencyKey) {
      headers["X-Idempotency-Key"] = String(idempotencyKey).slice(0, 128);
    }

    try {
      const resp = await fetch(url.toString(), {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const rawText = await resp.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        data = {
          ok: false,
          code: "INVALID_RESPONSE",
          message: "API javobi JSON formatida emas.",
        };
      }
      if ("ok" in data) {
        return { ...(data as ApiResponse), httpStatus: resp.status };
      }
      if (!resp.ok) {
        return {
          ok: false,
          httpStatus: resp.status,
          code: String(data.code || `HTTP_${resp.status}`),
          message: String(data.message || `API xatosi (${resp.status})`),
          raw: data,
        };
      }
      return { ok: true, httpStatus: resp.status, result: data };
    } catch (err) {
      const isAbort =
        (err as Error)?.name === "TimeoutError" ||
        (err as Error)?.name === "AbortError";
      return {
        ok: false,
        httpStatus: isAbort ? 504 : 502,
        code: isAbort ? "PROVIDER_TIMEOUT" : "NETWORK_ERROR",
        message: isAbort
          ? "API serveridan javob kelishi kechikdi."
          : "API serveriga ulanib bo‘lmadi.",
      };
    }
  }

  async getPricing(force = false): Promise<ApiResponse> {
    if (!force) {
      const cached = this._getCached("pricing");
      if (cached) return cached;
    }
    const resp = await this._request("GET", "/pricing");
    if (resp.ok) this._setCached("pricing", resp, 60_000);
    return resp;
  }

  getServicesStatus(): Promise<ApiResponse> {
    return this._request("GET", "/services/status");
  }

  getBalance(): Promise<ApiResponse> {
    return this._request("GET", "/balance");
  }

  getOrders(limit = 30): Promise<ApiResponse> {
    const cleanLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    return this._request("GET", "/orders", { query: { limit: cleanLimit } });
  }

  getOrder(orderId: string): Promise<ApiResponse> {
    return this._request("GET", `/order/${encodeURIComponent(orderId)}`);
  }

  getProjectStats(): Promise<ApiResponse> {
    return this._request("GET", "/project/stats");
  }

  getUserInfo(username: string): Promise<ApiResponse> {
    const clean = String(username || "").trim().replace(/^@+/, "");
    return this._request("POST", "/getInfo", { body: { username: clean } });
  }

  async buyStars({
    username,
    amount,
    salePriceUzs = null,
    idempotencyKey = null,
  }: {
    username: string;
    amount: number;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const clean = String(username || "").trim().replace(/^@+/, "");
    const payload: Record<string, unknown> = {
      username: clean,
      amount: Number(amount),
    };
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    const resp = await this._request("POST", "/stars/buy", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("stars"),
      timeoutMs: 120_000,
    });
    if (resp.ok) this.invalidateCache("balance");
    return resp;
  }

  buyPremium({
    username,
    duration,
    salePriceUzs = null,
    idempotencyKey = null,
  }: {
    username: string;
    duration: number;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const clean = String(username || "").trim().replace(/^@+/, "");
    const payload: Record<string, unknown> = {
      username: clean,
      duration: Number(duration),
    };
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    return this._request("POST", "/premium/buy", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("premium"),
      timeoutMs: 120_000,
    });
  }

  async getGifts(force = false): Promise<ApiResponse> {
    if (!force) {
      const cached = this._getCached("gifts");
      if (cached) return cached;
    }
    const resp = await this._request("GET", "/gifts");
    if (resp.ok) this._setCached("gifts", resp, 60_000);
    return resp;
  }

  buyGift({
    username,
    giftId,
    comment = "",
    anonymous = false,
    account = "user",
    salePriceUzs = null,
    idempotencyKey = null,
  }: {
    username: string;
    giftId: string;
    comment?: string;
    anonymous?: boolean;
    account?: string;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const clean = String(username || "").trim().replace(/^@+/, "");
    const payload: Record<string, unknown> = {
      username: clean,
      gift_id: String(giftId),
      anonymous: Boolean(anonymous),
      account: account || "user",
    };
    const trimmed = String(comment || "").trim();
    if (trimmed) payload.comment = trimmed.slice(0, 128);
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    return this._request("POST", "/gift/buy", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("gift"),
      timeoutMs: 120_000,
    });
  }

  async getRentCollections(force = false): Promise<ApiResponse> {
    if (!force) {
      const cached = this._getCached("rent_collections");
      if (cached) return cached;
    }
    const resp = await this._request("GET", "/rent/collections");
    if (resp.ok) this._setCached("rent_collections", resp, 120_000);
    return resp;
  }

  async getRentAttributes(collectionAddress: string): Promise<ApiResponse> {
    const key = `rent_attrs:${collectionAddress}`;
    const cached = this._getCached(key);
    if (cached) return cached;
    const resp = await this._request("GET", "/rent/attributes", {
      query: { collection_address: collectionAddress },
    });
    if (resp.ok) this._setCached(key, resp, 120_000);
    return resp;
  }

  getRentGifts(params: {
    collectionAddress?: string;
    model?: string;
    backdrop?: string;
    symbol?: string;
    sortBy?: string;
    search?: string;
    minDays?: string;
    maxDays?: string;
    limit?: number;
    cursor?: string;
  } = {}): Promise<ApiResponse> {
    return this._request("GET", "/rent/gifts", {
      query: {
        collection_address: params.collectionAddress || "",
        model: params.model || "",
        backdrop: params.backdrop || "",
        symbol: params.symbol || "",
        sort_by: params.sortBy || "price_per_day",
        search: params.search || "",
        min_days: params.minDays || "",
        max_days: params.maxDays || "",
        limit: Math.min(100, Math.max(1, Number(params.limit) || 24)),
        cursor: params.cursor || "",
      },
    });
  }

  getRentQuote({ nftAddress, days }: { nftAddress: string; days: number }): Promise<ApiResponse> {
    return this._request("GET", "/rent/quote", {
      query: { nft_address: nftAddress, days },
    });
  }

  buyRent({
    nftAddress,
    days,
    salePriceUzs = null,
    idempotencyKey = null,
  }: {
    nftAddress: string;
    days: number;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const payload: Record<string, unknown> = {
      nft_address: String(nftAddress).trim(),
      days: Number(days),
    };
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    return this._request("POST", "/rent/buy", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("rent"),
      timeoutMs: 180_000,
    });
  }

  extendRent({
    nftAddress = "",
    orderId = "",
    days,
    salePriceUzs = null as number | null,
    idempotencyKey = null as string | null,
  }: {
    nftAddress?: string;
    orderId?: string;
    days: number;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const payload: Record<string, unknown> = { days: Number(days) };
    if (nftAddress) payload.nft_address = String(nftAddress).trim();
    if (orderId) payload.order_id = String(orderId).trim();
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    return this._request("POST", "/rent/extend", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("rext"),
      timeoutMs: 180_000,
    });
  }

  getMyRentals(): Promise<ApiResponse> {
    return this._request("GET", "/rent/my");
  }

  tgConnect(customerId?: string): Promise<ApiResponse> {
    return this._request("POST", "/rent/tg/connect", {
      body: customerId ? { customer_id: String(customerId) } : {},
    });
  }

  tgStatus(customerId?: string): Promise<ApiResponse> {
    return this._request("GET", "/rent/tg/status", {
      query: customerId ? { customer_id: String(customerId) } : {},
    });
  }

  tgDisplay({ nftAddress, customerId }: { nftAddress: string; customerId?: string }): Promise<ApiResponse> {
    const body: Record<string, unknown> = { nft_address: String(nftAddress).trim() };
    if (customerId) body.customer_id = String(customerId);
    return this._request("POST", "/rent/tg/display", { body });
  }

  tgDisconnect(customerId?: string): Promise<ApiResponse> {
    return this._request("POST", "/rent/tg/disconnect", {
      body: customerId ? { customer_id: String(customerId) } : {},
    });
  }

  async getNftCollections(force = false): Promise<ApiResponse> {
    if (!force) {
      const cached = this._getCached("nft_collections");
      if (cached) return cached;
    }
    const resp = await this._request("GET", "/nft/collections");
    if (resp.ok) this._setCached("nft_collections", resp, 120_000);
    return resp;
  }

  getNftGifts(params: {
    collectionAddress?: string;
    sortBy?: string;
    search?: string;
    limit?: number;
    cursor?: string;
  } = {}): Promise<ApiResponse> {
    return this._request("GET", "/nft/gifts", {
      query: {
        collection_address: params.collectionAddress || "",
        sort_by: params.sortBy || "min_bid_asc",
        search: params.search || "",
        limit: Math.min(100, Math.max(1, Number(params.limit) || 30)),
        cursor: params.cursor || "",
      },
    });
  }

  getNftQuote(nftAddress: string): Promise<ApiResponse> {
    return this._request("GET", "/nft/quote", {
      query: { nft_address: String(nftAddress).trim() },
    });
  }

  buyNft({
    nftAddress,
    walletAddress = "",
    username = "",
    customerId = "",
    salePriceUzs = null,
    idempotencyKey = null,
  }: {
    nftAddress: string;
    walletAddress?: string;
    username?: string;
    customerId?: string;
    salePriceUzs?: number | null;
    idempotencyKey?: string | null;
  }): Promise<ApiResponse> {
    const payload: Record<string, unknown> = {
      nft_address: String(nftAddress).trim(),
    };
    if (walletAddress) payload.wallet_address = String(walletAddress).trim();
    if (username) payload.username = String(username).trim().replace(/^@+/, "");
    if (customerId) payload.customer_id = String(customerId).trim();
    if (salePriceUzs && Number(salePriceUzs) > 0) {
      payload.sale_price_uzs = Math.round(Number(salePriceUzs));
    }
    return this._request("POST", "/nft/buy", {
      body: payload,
      idempotencyKey: idempotencyKey || ApilarimService.makeIdempotencyKey("nftbuy"),
      timeoutMs: 180_000,
    });
  }

  getMyNfts(customerId = ""): Promise<ApiResponse> {
    return this._request("GET", "/nft/my", {
      query: customerId ? { customer_id: String(customerId) } : {},
    });
  }
}
