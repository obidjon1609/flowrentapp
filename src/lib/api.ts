export interface BootstrapData {
  ok: boolean;
  user: {
    user_id: number;
    username: string | null;
    full_name: string;
    photo_url: string | null;
    is_premium: boolean;
    is_admin: boolean;
    balance: number;
    total_spent: number;
    referrals_count: number;
    pending_orders: number;
    active_rentals: number;
  };
  referral: {
    enabled: boolean;
    bonus_type: string;
    bonus_amount: number;
    link: string;
  };
  rates: {
    post_star_price_uzs: number;
    min_post_stars: number;
    stars_uzs_rate: number;
    ton_uzs_rate: number;
  };
  payment_methods: {
    balance: boolean;
    p2p_card: {
      enabled: boolean;
      card_number: string;
      card_holder: string;
    };
    telegram_stars: {
      enabled: boolean;
      rate_uzs: number;
    };
    ton: {
      enabled: boolean;
      wallet: string | null;
      rate_uzs: number;
    };
  };
  integrations: {
    apilarim_configured: boolean;
    apilarim_auto_fulfill: boolean;
    gifter_configured: boolean;
    auto_price_enabled: boolean;
  };
  products: CatalogProduct[];
  rent_nfts: RentNftItem[];
  pending_rental: SerializedRental | null;
  support_username: string;
  bot: {
    configured: boolean;
    connected: boolean;
    bot_username: string | null;
    bot_name: string | null;
    deep_link: string | null;
    webapp_deep_link: string | null;
    webapp_url: string | null;
    menu_synced: boolean;
    mode: string;
    last_error?: string;
  };
  theme: {
    timezone: string;
    local_time: string;
    local_date: string;
    season: string;
    season_label: string;
    day_phase: string;
    day_phase_label: string;
    suggested_scheme: "light" | "dark";
  };
}

export interface CatalogProduct {
  id: number;
  category: "gift" | "premium" | "stars" | "smm";
  api_code: string | null;
  title: string;
  price_uzs: number;
  is_active?: boolean;
}

export interface RentNftItem {
  id: number;
  title: string;
  nft_address: string;
  daily_price_nano: number;
  daily_price_ton: string;
  daily_price_uzs: number;
}

export interface SerializedOrder {
  order_uid: string;
  order_type: string;
  item_title: string;
  target: string;
  quantity: number;
  amount_uzs: number;
  payment_method: string;
  has_receipt: boolean;
  status: string;
  status_label: string;
  created_at: string;
  stars_amount: number;
  ton_amount: string | null;
  ton_url: string | null;
  ton_wallet: string | null;
  user_id?: number;
  username?: string | null;
  full_name?: string | null;
}

export interface SerializedRental {
  id: number;
  rental_uid: string;
  nft_id: number;
  nft_title: string;
  nft_address: string;
  duration_days: number;
  amount_nano: number;
  amount_ton: string;
  wallet_address: string;
  ton_url: string;
  has_tx: boolean;
  has_account_link: boolean;
  status: string;
  status_label: string;
  created_at: string;
  activated_at: string | null;
  expires_at: string | null;
}

export function getTelegramInitData(): string {
  try {
    const tg = (window as any).Telegram?.WebApp;
    return typeof tg?.initData === "string" ? tg.initData : "";
  } catch {
    return "";
  }
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const initData = getTelegramInitData();
  const headers = new Headers(options.headers || {});
  if (initData) {
    headers.set("X-Telegram-Init-Data", initData);
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(url, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data?.ok === false) {
    const msg =
      data?.error?.message ||
      data?.message ||
      `So‘rov xatosi (${resp.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function fmtUzs(amount: number | string | null | undefined): string {
  return `${Math.round(Number(amount || 0))
    .toLocaleString("en-US")
    .replaceAll(",", " ")} so‘m`;
}

export function fmtNum(amount: number | string | null | undefined): string {
  return Math.round(Number(amount || 0))
    .toLocaleString("en-US")
    .replaceAll(",", " ");
}
