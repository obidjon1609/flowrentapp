import "dotenv/config";

export interface AppConfig {
  botToken: string;
  adminIds: number[];
  primaryAdminId: number;
  dbPath: string;
  webappHost: string;
  webappPort: number;
  webappUrl: string;
  webappDevMode: boolean;
  devUserId: number;
  botUsePolling: string;
  telegramWebhookSecret: string;
  apilarimApiUrl: string;
  apilarimApiKey: string;
  gifterApiUrl: string;
  gifterApiKey: string;
  tonApiUrl: string;
  tonApiKey: string;
}

function parseAdminIds(raw: string): number[] {
  const result: number[] = [];
  for (const part of String(raw || "").split(",")) {
    const clean = part.trim();
    if (/^\d+$/.test(clean)) {
      const n = Number(clean);
      if (!result.includes(n)) result.push(n);
    }
  }
  return result;
}

export function loadConfig(): AppConfig {
  const adminIds = parseAdminIds(process.env.ADMIN_IDS || "");
  const rawWebappUrl =
    process.env.WEBAPP_URL ||
    process.env.RAILWAY_STATIC_URL ||
    process.env.APP_URL ||
    "";
  let webappUrl = rawWebappUrl.trim().replace(/\/+$/, "");
  if (webappUrl && !webappUrl.startsWith("http://") && !webappUrl.startsWith("https://")) {
    webappUrl = `https://${webappUrl}`;
  }

  const rawPort = Number(process.env.PORT || process.env.WEBAPP_PORT || 3000);
  const webappPort = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;
  const devModeRaw = (process.env.WEBAPP_DEV_MODE || "1").trim().toLowerCase();
  const webappDevMode = ["1", "true", "yes", "on"].includes(devModeRaw);

  const rawDevUid = Number(process.env.WEBAPP_DEV_USER_ID || 999999999);
  const devUserId = Number.isFinite(rawDevUid) && rawDevUid > 0 ? rawDevUid : 999999999;

  return {
    botToken: (process.env.BOT_TOKEN || "").trim(),
    adminIds,
    primaryAdminId: adminIds[0] || 0,
    dbPath: (process.env.DB_PATH || "data/fstars.db").trim(),
    webappHost: (process.env.WEBAPP_HOST || "0.0.0.0").trim(),
    webappPort,
    webappUrl,
    webappDevMode,
    devUserId,
    botUsePolling: (process.env.BOT_USE_POLLING || "").trim().toLowerCase(),
    telegramWebhookSecret: (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim(),
    apilarimApiUrl: (process.env.APILARIM_API_URL || "https://apilarim.uz/api/v2").trim().replace(/\/+$/, ""),
    apilarimApiKey: (process.env.APILARIM_API_KEY || "").trim(),
    gifterApiUrl: (process.env.GIFTER_API_URL || "").trim().replace(/\/+$/, ""),
    gifterApiKey: (process.env.GIFTER_API_KEY || "").trim(),
    tonApiUrl: (process.env.TON_API_URL || "https://tonapi.io/v2").trim().replace(/\/+$/, ""),
    tonApiKey: (process.env.TON_API_KEY || "").trim(),
  };
}
