export type ProductCategory = "gift" | "premium" | "stars" | "smm";

export type OrderStatus =
  | "pending"
  | "processing"
  | "completed"
  | "partial"
  | "rejected"
  | "api_failed"
  | "review"
  | "cancelled";

export type RentalStatus =
  | "awaiting_payment"
  | "awaiting_review"
  | "awaiting_account_link"
  | "install_pending"
  | "active"
  | "removal_pending"
  | "completed"
  | "expired"
  | "cancelled";

export type PaymentMethod = "p2p_card" | "balance" | "telegram_stars" | "ton";

export interface UserRecord {
  user_id: number;
  username: string | null;
  full_name: string;
  balance: number;
  total_spent: number;
  referrer_id: number | null;
  referrals_count: number;
  register_bonus_paid: number;
  created_at: string;
}

export interface ProductRecord {
  id: number;
  category: ProductCategory;
  api_code: string | null;
  title: string;
  price_uzs: number;
  is_active: number;
}

export interface OrderRecord {
  id?: number;
  order_uid: string;
  user_id: number;
  order_type: string;
  target: string;
  quantity: number;
  amount_uzs: number;
  payment_method: string;
  receipt_file_id: string | null;
  receipt_unique_id: string | null;
  payment_tx: string | null;
  external_order_id: string | null;
  item_title: string | null;
  status: OrderStatus;
  processed_by: number | null;
  admin_messages_json: string | null;
  created_at: string;
}

export interface RentalNftRecord {
  id: number;
  title: string;
  nft_address: string;
  daily_price_nano: number;
  is_active: number;
  created_at: string;
}

export interface NftRentalRecord {
  id: number;
  rental_uid: string;
  user_id: number;
  nft_id: number;
  duration_days: number;
  amount_nano: number;
  wallet_address: string;
  payment_tx: string | null;
  account_link: string | null;
  status: RentalStatus;
  created_at: string;
  activated_at: string | null;
  expires_at: string | null;
  nft_title?: string;
  nft_address?: string;
  daily_price_nano?: number;
}

export interface BotTextRecord {
  key: string;
  category: "message" | "button";
  label: string;
  value: string;
}

export interface AuditLogRecord {
  id: number;
  admin_id: number;
  action: string;
  details: string;
  created_at: string;
}

export interface AuthUser {
  user_id: number;
  username: string | null;
  full_name: string;
  first_name: string;
  last_name: string;
  language_code: string;
  is_premium: boolean;
  photo_url: string | null;
  auth_date: number;
  is_dev_fallback: boolean;
}

export interface BotPublicStatus {
  configured: boolean;
  connected: boolean;
  bot_username: string | null;
  bot_name: string | null;
  deep_link: string | null;
  webapp_deep_link: string | null;
  webapp_url: string | null;
  menu_synced: boolean;
  mode: "unconfigured" | "polling" | "webhook" | "error";
  last_error?: string;
}
