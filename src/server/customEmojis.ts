export interface CustomEmojiSpec {
  emojiId: string;
  fallback: string;
}

export const CUSTOM_EMOJIS: Record<string, CustomEmojiSpec> = {
  star: { emojiId: "5435957248314579621", fallback: "⭐" },
  stars: { emojiId: "5458799228719472718", fallback: "🌟" },
  gift: { emojiId: "5199749070830197566", fallback: "🎁" },
  diamond: { emojiId: "5471952986970267163", fallback: "💎" },
  money: { emojiId: "5375296873982604963", fallback: "💰" },
  money_wings: { emojiId: "5472030678633684592", fallback: "💸" },
  coin: { emojiId: "5379600444098093058", fallback: "🪙" },
  card: { emojiId: "5418115271267197333", fallback: "🪪" },
  user: { emojiId: "5373012449597335010", fallback: "👤" },
  users: { emojiId: "5372926953978341366", fallback: "👥" },
  handshake: { emojiId: "5357080225463149588", fallback: "🤝" },
  trophy: { emojiId: "5409008750893734809", fallback: "🏆" },
  crown: { emojiId: "5467406098367521267", fallback: "👑" },
  cart: { emojiId: "5431499171045581032", fallback: "🛒" },
  bag: { emojiId: "5373052667671093676", fallback: "🛍" },
  folder: { emojiId: "5357315181649076022", fallback: "📁" },
  check: { emojiId: "5427009714745517609", fallback: "✅" },
  cross: { emojiId: "5465665476971471368", fallback: "❌" },
  plus: { emojiId: "5226945370684140473", fallback: "➕" },
  edit: { emojiId: "5334673106202010226", fallback: "✏️" },
  memo: { emojiId: "5334882760735598374", fallback: "📝" },
  chart: { emojiId: "5431577498364158238", fallback: "📊" },
  chart_up: { emojiId: "5373001317042101552", fallback: "📈" },
  chart_down: { emojiId: "5361748661640372834", fallback: "📉" },
  refresh: { emojiId: "5264727218734524899", fallback: "🔄" },
  search: { emojiId: "5188217332748527444", fallback: "🔍" },
  hourglass: { emojiId: "5451732530048802485", fallback: "⏳" },
  hourglass_done: { emojiId: "5451646226975955576", fallback: "⌛" },
  sparkle: { emojiId: "5472164874886846699", fallback: "✨" },
  party: { emojiId: "5436040291507247633", fallback: "🎉" },
  fire: { emojiId: "5420315771991497307", fallback: "🔥" },
  bolt: { emojiId: "5312016608254762256", fallback: "⚡" },
  rocket: { emojiId: "5445284980978621387", fallback: "🚀" },
  target: { emojiId: "5350460637182993292", fallback: "🎯" },
  robot: { emojiId: "5372981976804366741", fallback: "🤖" },
  home: { emojiId: "5312486108309757006", fallback: "🏠" },
  briefcase: { emojiId: "5359785904535774578", fallback: "💼" },
  laptop: { emojiId: "5350554349074391003", fallback: "💻" },
  megaphone: { emojiId: "5309984423003823246", fallback: "📣" },
  speech: { emojiId: "5465300082628763143", fallback: "💬" },
  outbox: { emojiId: "5433614747381538714", fallback: "📤" },
  inbox: { emojiId: "5433811242135331842", fallback: "📥" },
  calendar: { emojiId: "5433614043006903194", fallback: "📆" },
  lock: { emojiId: "5472308992514464048", fallback: "🔐" },
  key: { emojiId: "5330115548900501467", fallback: "🔑" },
  warning: { emojiId: "5379748062124056162", fallback: "❗" },
  alert: { emojiId: "5377498341074542641", fallback: "‼️" },
  question: { emojiId: "5377316857231450742", fallback: "❓" },
  top: { emojiId: "5418085807791545980", fallback: "🔝" },
  bear: { emojiId: "5397915559037785261", fallback: "🧸" },
  heart_gift: { emojiId: "5465263910414195580", fallback: "💝" },
  rose: { emojiId: "5440911110838425969", fallback: "🌹" },
  cake: { emojiId: "5370999492914976897", fallback: "🎂" },
  ring: { emojiId: "5402100905883488232", fallback: "💍" },
  gold: { emojiId: "5280735858926822987", fallback: "🥇" },
  silver: { emojiId: "5283195573812340110", fallback: "🥈" },
  bronze: { emojiId: "5282750778409233531", fallback: "🥉" },
  write: { emojiId: "5238156910363950406", fallback: "✍️" },
  medal: { emojiId: "5238027455754680851", fallback: "🎖" },
  phone: { emojiId: "5407025283456835913", fallback: "📱" },
};

export const EFFECT_FIRE = "5104841245755180586";
export const EFFECT_HEART = "5044134455711629726";
export const EFFECT_THUMBS_UP = "5107584321108051014";
export const EFFECT_CELEBRATION = "5046509860389126442";

const TG_EMOJI_RE = /<tg-emoji\s+emoji-id="[^"]+">([\s\S]*?)<\/tg-emoji>/g;

export function ceId(key: string): string | undefined {
  return CUSTOM_EMOJIS[key]?.emojiId;
}

export function ce(key: string, fallback?: string): string {
  const spec = CUSTOM_EMOJIS[key];
  if (!spec) return fallback ?? "";
  const alt = fallback !== undefined ? fallback : spec.fallback;
  return `<tg-emoji emoji-id="${spec.emojiId}">${alt}</tg-emoji>`;
}

export function productEmojiKey(
  apiCode: string | null | undefined,
  category: string,
  title = ""
): string {
  const code = String(apiCode || "").toLowerCase();
  const mapping: Record<string, string> = {
    bear: "bear",
    heart: "heart_gift",
    rose: "rose",
    cake: "cake",
    rocket: "rocket",
    trophy: "trophy",
    ring: "ring",
    diamond: "diamond",
  };
  if (mapping[code]) return mapping[code];
  if (category === "premium" || code.startsWith("prem_")) return "diamond";
  if (category === "stars" || code.startsWith("stars_")) return "stars";
  if (category === "smm" || code.startsWith("smm_")) return "chart_up";
  if (title.includes("🧸")) return "bear";
  if (title.includes("💝")) return "heart_gift";
  if (title.includes("🌹")) return "rose";
  if (title.includes("🎂")) return "cake";
  if (title.includes("🚀")) return "rocket";
  if (title.includes("🏆")) return "trophy";
  if (title.includes("💍")) return "ring";
  if (title.includes("💎")) return "diamond";
  return "gift";
}

export function stripCustomEmojisHtml(text: string): string {
  return String(text || "").replace(TG_EMOJI_RE, "$1");
}

export function stripKeyboardCustomEmojis(
  markup: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!markup || typeof markup !== "object") return markup;
  const cleanBtn = (btn: any) => {
    if (!btn || typeof btn !== "object") return btn;
    const copy = { ...btn };
    delete copy.icon_custom_emoji_id;
    delete copy.style;
    return copy;
  };
  if (Array.isArray((markup as any).inline_keyboard)) {
    return {
      ...markup,
      inline_keyboard: (markup as any).inline_keyboard.map((row: any[]) =>
        Array.isArray(row) ? row.map(cleanBtn) : row
      ),
    };
  }
  if (Array.isArray((markup as any).keyboard)) {
    return {
      ...markup,
      keyboard: (markup as any).keyboard.map((row: any[]) =>
        Array.isArray(row) ? row.map(cleanBtn) : row
      ),
    };
  }
  return markup;
}
