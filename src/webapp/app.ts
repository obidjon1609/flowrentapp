type ViewId =
  | "stars"
  | "premium"
  | "gifts"
  | "rent"
  | "nft"
  | "orders"
  | "design"
  | "admin";

interface CustomConfig {
  configVersion: number;
  schemeMode: "light" | "dark" | "auto";
  theme: string;
  accent: string;
  glassStyle: "liquid" | "matte" | "solid";
  blurPx: number;
  radius: "sharp" | "standard" | "soft";
  font: "jakarta" | "system" | "mono";
  density: "compact" | "comfortable" | "large";
  showGlassObjects: boolean;
  reducedMotion: boolean;
  dockStyle: "floating" | "full" | "icons";
  gridMode: "triple" | "double" | "single";
  startView: string;
  modules: Record<string, boolean>;
  showBalance: boolean;
  showStarsPresets: boolean;
  autoFillSelf: boolean;
  haptics: boolean;
}

const tg: any = (window as any).Telegram?.WebApp || null;
if (tg) {
  try {
    tg.ready();
    tg.expand();
  } catch {
    // ignore outside Telegram WebView
  }
}

const CUSTOM_STORAGE_KEY = "fstars_custom_v1";

const THEME_LABELS: Record<string, string> = {
  creamy: "Creamy Liquid",
  ios_frost: "iOS Frost",
  emerald_jade: "Zumrad Jade",
  ocean_cobalt: "Okean Shisha",
  rose_velvet: "Atirgul Pearl",
  monochrome: "Minimal Ink",
};

const GLASS_LABELS: Record<string, string> = {
  liquid: "Liquid Glass",
  matte: "Matte Frost",
  solid: "Minimal Solid",
};

const DOCK_LABELS: Record<string, string> = {
  floating: "Suzuvchi navbar",
  full: "To‘liq navbar",
  icons: "Ikonkali dock",
};

const THEME_BG_MAP: Record<"light" | "dark", Record<string, string>> = {
  light: {
    creamy: "#FAF6F0",
    ios_frost: "#F2F5FA",
    emerald_jade: "#F1F7F4",
    ocean_cobalt: "#EEF5FB",
    rose_velvet: "#FBF3F5",
    monochrome: "#F6F6F7",
  },
  dark: {
    creamy: "#120F0D",
    ios_frost: "#070B14",
    emerald_jade: "#06110E",
    ocean_cobalt: "#050C17",
    rose_velvet: "#150A0F",
    monochrome: "#070709",
  },
};

function createDefaultCustom(): CustomConfig {
  return {
    configVersion: 2,
    schemeMode: "light",
    theme: "creamy",
    accent: "auto",
    glassStyle: "liquid",
    blurPx: 32,
    radius: "standard",
    font: "jakarta",
    density: "comfortable",
    showGlassObjects: true,
    reducedMotion: false,
    dockStyle: "floating",
    gridMode: "triple",
    startView: "stars",
    modules: {
      stars: true,
      premium: true,
      gifts: true,
      rent: true,
      nft: true,
    },
    showBalance: true,
    showStarsPresets: true,
    autoFillSelf: false,
    haptics: true,
  };
}

function loadCustomConfig(): CustomConfig {
  const def = createDefaultCustom();
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const merged: CustomConfig = {
      ...def,
      ...parsed,
      modules: { ...def.modules, ...(parsed.modules || {}) },
    };
    if (!parsed.configVersion || Number(parsed.configVersion) < 2) {
      merged.gridMode = "triple";
      merged.configVersion = 2;
    }
    return merged;
  } catch {
    return def;
  }
}

interface AppState {
  view: ViewId;
  user: Record<string, any> | null;
  local: Record<string, any> | null;
  apiBalance: Record<string, any> | null;
  pricing: {
    stars: { unit_uzs: number; min_amount: number; max_amount: number };
    premium: Array<{ months: number; price_uzs: number }>;
    nft_rent: { ton_rate_uzs: number; markup_percent: number };
    nft_buy: { ton_rate_uzs: number; markup_percent: number };
  };
  services: Record<string, any>;
  bot: Record<string, any> | null;
  starsMode: "account" | "post";
  starsAmount: number;
  starsPayMode: "auto" | "p2p_card";
  postStarsQty: number;
  postStarsPayMode: "balance" | "p2p_card";
  premiumMode: "premium" | "smm";
  premiumMonths: number;
  selectedSmmProductId: number | null;
  gifts: any[];
  giftsLoaded: boolean;
  giftFilter: "all" | "available";
  rentSubtab: "market" | "my" | "manual";
  rentLoaded: boolean;
  rentCollections: any[];
  rentCollectionAddress: string;
  rentModel: string;
  rentBackdrop: string;
  rentSearch: string;
  rentSort: string;
  rentGifts: any[];
  rentCursor: string;
  rentTotal: number;
  rentLoadingMore: boolean;
  myRentals: any[];
  selectedManualNftId: number | null;
  tgStatus: Record<string, any> | null;
  tgPollTimer: number | null;
  nftSubtab: "market" | "collections" | "my";
  nftLoaded: boolean;
  nftCollections: any[];
  nftCollectionAddress: string;
  nftCollectionSlug: string;
  nftSearch: string;
  nftSort: string;
  nftGifts: any[];
  nftCursor: string;
  nftTotal: number;
  nftLoadingMore: boolean;
  nftSource: string;
  nftPaidPlanRequired: boolean;
  nftNotice: string;
  nftColSearch: string;
  nftColSort: string;
  nftMyItems: any[];
  orders: any[];
  localOrders: any[];
  localRentals: any[];
  leaderboard: any[];
  adminTab: "overview" | "orders" | "products" | "rentals" | "cms" | "settings";
  adminOrderFilter: string;
  adminProdFilter: string;
  custom: CustomConfig;
}

const state: AppState = {
  view: "stars",
  user: null,
  local: null,
  apiBalance: null,
  pricing: {
    stars: { unit_uzs: 240, min_amount: 50, max_amount: 1_000_000 },
    premium: [
      { months: 3, price_uzs: 125_000 },
      { months: 6, price_uzs: 220_000 },
      { months: 12, price_uzs: 390_000 },
    ],
    nft_rent: { ton_rate_uzs: 35_000, markup_percent: 40 },
    nft_buy: { ton_rate_uzs: 35_000, markup_percent: 5 },
  },
  services: {},
  bot: null,
  starsMode: "account",
  starsAmount: 100,
  starsPayMode: "auto",
  postStarsQty: 100,
  postStarsPayMode: "balance",
  premiumMode: "premium",
  premiumMonths: 3,
  selectedSmmProductId: null,
  gifts: [],
  giftsLoaded: false,
  giftFilter: "all",
  rentSubtab: "market",
  rentLoaded: false,
  rentCollections: [],
  rentCollectionAddress: "",
  rentModel: "",
  rentBackdrop: "",
  rentSearch: "",
  rentSort: "price_per_day",
  rentGifts: [],
  rentCursor: "",
  rentTotal: 0,
  rentLoadingMore: false,
  myRentals: [],
  selectedManualNftId: null,
  tgStatus: null,
  tgPollTimer: null,
  nftSubtab: "market",
  nftLoaded: false,
  nftCollections: [],
  nftCollectionAddress: "",
  nftCollectionSlug: "",
  nftSearch: "",
  nftSort: "min_bid_asc",
  nftGifts: [],
  nftCursor: "",
  nftTotal: 0,
  nftLoadingMore: false,
  nftSource: "",
  nftPaidPlanRequired: false,
  nftNotice: "",
  nftColSearch: "",
  nftColSort: "on_sale",
  nftMyItems: [],
  orders: [],
  localOrders: [],
  localRentals: [],
  leaderboard: [],
  adminTab: "overview",
  adminOrderFilter: "",
  adminProdFilter: "all",
  custom: loadCustomConfig(),
};

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T | null =>
  document.querySelector(sel) as T | null;
const $$ = <T extends HTMLElement = HTMLElement>(sel: string): T[] =>
  Array.from(document.querySelectorAll(sel)) as T[];

function esc(val: unknown): string {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatUzs(num: unknown): string {
  const n = Math.round(Number(num) || 0);
  return `${n.toLocaleString("en-US").replaceAll(",", " ")} so‘m`;
}

function formatNum(num: unknown): string {
  return Math.round(Number(num) || 0)
    .toLocaleString("en-US")
    .replaceAll(",", " ");
}

function makeIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(16).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

function showToast(message: string, isError = false): void {
  const stack = $("#toast-stack");
  if (!stack) return;
  const item = document.createElement("div");
  item.className = `toast-item${isError ? " is-error" : ""}`;
  item.textContent = message;
  stack.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 3600);
}

async function apiFetch<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (tg?.initData) {
    headers.set("X-Telegram-Init-Data", String(tg.initData));
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(url, { ...options, headers });
  let data: any = null;
  try {
    data = await resp.json();
  } catch {
    data = { ok: false, message: "Server javobini o‘qib bo‘lmadi." };
  }
  if (!resp.ok || !data?.ok) {
    const msg =
      data?.message ||
      data?.error?.message ||
      `So‘rov xatosi (${resp.status})`;
    const err = new Error(msg) as Error & {
      code?: string;
      status?: number;
      data?: any;
    };
    err.code = data?.code || data?.error?.code || "API_ERROR";
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

function isApilarimConfigured(): boolean {
  return Boolean(state.local?.integrations?.apilarim_configured);
}

// ----- Sliding Liquid Glass Glider -----
const gliderTimers = new WeakMap<HTMLElement, number>();

function moveGlider(
  container: HTMLElement | null,
  targetBtn: HTMLElement | null,
  withStretch = true
): void {
  if (!container || !targetBtn) return;
  const glider = container.querySelector<HTMLElement>(
    ".nav-glider, .seg-glider, .dock-glider"
  );
  if (!glider) return;
  const width = targetBtn.offsetWidth;
  const left = targetBtn.offsetLeft;
  if (width <= 0) return;

  const prevLeft = Number(glider.dataset.x || left);
  const moved = Math.abs(prevLeft - left) > 4;
  glider.dataset.x = String(left);
  glider.style.width = `${width}px`;
  glider.style.transform = `translate3d(${left}px, 0, 0)`;
  glider.classList.add("is-ready");

  const noMotion =
    state.custom?.reducedMotion ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (withStretch && moved && !noMotion) {
    window.clearTimeout(gliderTimers.get(glider));
    glider.style.scale = "1.12 0.92";
    gliderTimers.set(
      glider,
      window.setTimeout(() => {
        glider.style.scale = "1 1";
      }, 145)
    );
  }
}

function syncTrackGlider(container: HTMLElement | null, withStretch = true): void {
  if (!container) return;
  const active = container.querySelector<HTMLElement>(".is-active:not([hidden])");
  if (active) moveGlider(container, active, withStretch);
}

function syncAllGliders(withStretch = false): void {
  requestAnimationFrame(() => {
    syncTrackGlider($("#desktop-nav"), withStretch);
    syncTrackGlider($("#mobile-dock"), withStretch);
    $$(".segmented-control").forEach((ctrl) => syncTrackGlider(ctrl, withStretch));
  });
}

function attachTrackGliderEvents(
  container: HTMLElement | null,
  btnSelector: string
): void {
  if (!container) return;
  container.addEventListener("focusin", (e) => {
    const btn = (e.target as HTMLElement)?.closest<HTMLElement>(btnSelector);
    if (btn && container.contains(btn)) {
      moveGlider(container, btn, true);
    }
  });
  container.addEventListener("focusout", (e) => {
    const next = (e as FocusEvent).relatedTarget as HTMLElement | null;
    if (!next || !container.contains(next)) {
      syncTrackGlider(container, true);
    }
  });
}

function triggerHaptic(style = "light"): void {
  if (!state.custom?.haptics) return;
  try {
    tg?.HapticFeedback?.impactOccurred?.(style);
  } catch {
    // ignore outside Telegram
  }
}

function resolveScheme(schemeMode: string): "light" | "dark" {
  if (schemeMode === "dark") return "dark";
  if (schemeMode === "light") return "light";
  const h = new Date().getHours();
  const tgDark = tg?.colorScheme === "dark";
  return tgDark || h >= 19 || h < 6 ? "dark" : "light";
}

function isViewEnabled(viewName: string): boolean {
  if (viewName === "admin") return Boolean(state.user?.is_admin);
  if (["orders", "design"].includes(viewName)) return true;
  return state.custom.modules?.[viewName] !== false;
}

function getFirstEnabledView(): ViewId {
  const candidates: ViewId[] = ["stars", "premium", "gifts", "rent", "nft"];
  return candidates.find((v) => isViewEnabled(v)) || "orders";
}

function applyCustomization(save = true): void {
  const cfg = state.custom;
  const root = document.documentElement;
  const resolvedScheme = resolveScheme(cfg.schemeMode);

  root.setAttribute("data-scheme", resolvedScheme);
  root.setAttribute("data-theme", cfg.theme || "creamy");
  if (cfg.accent && cfg.accent !== "auto") {
    root.setAttribute("data-accent", cfg.accent);
  } else {
    root.removeAttribute("data-accent");
  }
  root.setAttribute("data-glass", cfg.glassStyle || "liquid");
  root.setAttribute("data-radius", cfg.radius || "standard");
  root.setAttribute("data-density", cfg.density || "comfortable");
  root.setAttribute("data-font", cfg.font || "jakarta");
  root.setAttribute("data-dock", cfg.dockStyle || "floating");
  root.setAttribute("data-grid", cfg.gridMode || "triple");
  root.setAttribute("data-objects", cfg.showGlassObjects === false ? "off" : "on");
  root.setAttribute("data-motion", cfg.reducedMotion ? "reduced" : "normal");
  root.style.setProperty("--glass-blur", `${Number(cfg.blurPx ?? 32)}px`);

  const bgHex =
    THEME_BG_MAP[resolvedScheme]?.[cfg.theme] ||
    (resolvedScheme === "dark" ? "#0B0D13" : "#FAF6F0");
  $("#meta-theme-color")?.setAttribute("content", bgHex);
  try {
    tg?.setHeaderColor?.(bgHex);
    tg?.setBackgroundColor?.(bgHex);
  } catch {
    // ignore outside Telegram
  }

  const schemeBtn = $("#btn-quick-scheme");
  if (schemeBtn) {
    const sun = schemeBtn.querySelector<HTMLElement>(".icon-sun");
    const moon = schemeBtn.querySelector<HTMLElement>(".icon-moon");
    if (sun) sun.hidden = resolvedScheme === "light";
    if (moon) moon.hidden = resolvedScheme === "dark";
  }
  const balBtn = $("#btn-top-balance");
  if (balBtn) balBtn.hidden = !cfg.showBalance;

  const presetsBlock = $("#stars-presets-block");
  if (presetsBlock) presetsBlock.hidden = !cfg.showStarsPresets;

  const mods = cfg.modules || {};
  ["stars", "premium", "gifts", "rent", "nft"].forEach((key) => {
    const enabled = mods[key] !== false;
    $$(`.desktop-nav .nav-segment[data-nav="${key}"]`).forEach((b) => {
      b.hidden = !enabled;
    });
  });

  ["stars", "premium", "gifts"].forEach((key) => {
    const enabled = mods[key] !== false;
    $$(`.mobile-dock .dock-btn[data-nav="${key}"]`).forEach((b) => {
      b.hidden = !enabled;
    });
  });

  const dockNftBtn = $("#dock-nft-btn");
  if (dockNftBtn) {
    const anyNft = mods.rent !== false || mods.nft !== false;
    dockNftBtn.hidden = !anyNft;
    dockNftBtn.dataset.nav = mods.rent !== false ? "rent" : "nft";
  }

  $("#mob-switch-rent")?.toggleAttribute("hidden", mods.rent === false);
  $("#mob-switch-nft")?.toggleAttribute("hidden", mods.nft === false);

  $$("#studio-scheme-tabs [data-scheme-mode]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.schemeMode === cfg.schemeMode)
  );
  $$("#studio-theme-grid [data-theme-id]").forEach((b) =>
    b.classList.toggle("is-selected", b.dataset.themeId === cfg.theme)
  );
  $$("#studio-accent-row [data-accent-id]").forEach((b) =>
    b.classList.toggle("is-selected", b.dataset.accentId === cfg.accent)
  );
  $$("#studio-glass-tabs [data-glass-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.glassStyle === cfg.glassStyle)
  );
  const blurSlider = $<HTMLInputElement>("#studio-blur-slider");
  if (blurSlider) blurSlider.value = String(cfg.blurPx ?? 32);
  const blurVal = $("#studio-blur-val");
  if (blurVal) blurVal.textContent = `${cfg.blurPx ?? 32} px`;
  $$("#studio-radius-tabs [data-radius-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.radiusStyle === cfg.radius)
  );
  $$("#studio-font-tabs [data-font-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.fontStyle === cfg.font)
  );
  $$("#studio-density-tabs [data-density-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.densityStyle === cfg.density)
  );
  $$("#studio-dock-tabs [data-dock-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.dockStyle === cfg.dockStyle)
  );
  $$("#studio-grid-tabs [data-grid-style]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.gridStyle === cfg.gridMode)
  );

  const startSel = $<HTMLSelectElement>("#studio-start-view");
  if (startSel) startSel.value = cfg.startView || "stars";

  const setCheck = (id: string, val: boolean) => {
    const el = $<HTMLInputElement>(id);
    if (el) el.checked = Boolean(val);
  };
  setCheck("#tog-glass-objects", cfg.showGlassObjects);
  setCheck("#tog-reduced-motion", cfg.reducedMotion);
  setCheck("#tog-mod-stars", mods.stars !== false);
  setCheck("#tog-mod-premium", mods.premium !== false);
  setCheck("#tog-mod-gifts", mods.gifts !== false);
  setCheck("#tog-mod-rent", mods.rent !== false);
  setCheck("#tog-mod-nft", mods.nft !== false);
  setCheck("#tog-show-balance", cfg.showBalance);
  setCheck("#tog-stars-presets", cfg.showStarsPresets);
  setCheck("#tog-auto-self", cfg.autoFillSelf);
  setCheck("#tog-haptics", cfg.haptics);

  const themeLabel = THEME_LABELS[cfg.theme] || "Creamy Liquid";
  const schemeLabel =
    cfg.schemeMode === "auto"
      ? `Avto (${resolvedScheme === "dark" ? "Tungi" : "Kungi"})`
      : resolvedScheme === "dark"
        ? "Tungi rejim"
        : "Kungi rejim";
  const activeCount = ["stars", "premium", "gifts", "rent", "nft"].filter(
    (k) => mods[k] !== false
  ).length;
  const summaryText = `${themeLabel} · ${schemeLabel}`;
  const subText = `${GLASS_LABELS[cfg.glassStyle] || "Liquid Glass"} · ${DOCK_LABELS[cfg.dockStyle] || "Suzuvchi navbar"} · ${activeCount}/5 bo‘lim faol`;
  if ($("#design-live-summary")) $("#design-live-summary")!.textContent = summaryText;
  if ($("#design-live-sub")) $("#design-live-sub")!.textContent = subText;
  if ($("#cabinet-design-summary")) $("#cabinet-design-summary")!.textContent = summaryText;
  if ($("#btn-studio-scheme-label")) {
    $("#btn-studio-scheme-label")!.textContent =
      resolvedScheme === "dark" ? "Kungi rejimga o‘tish" : "Tungi rejimga o‘tish";
  }

  if (save) {
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore storage quota
    }
  }

  if (!isViewEnabled(state.view)) {
    switchView(getFirstEnabledView());
  } else {
    syncAllGliders(false);
  }
}

// ----- Navigation -----
function switchView(nextView: string): void {
  const valid: ViewId[] = [
    "stars",
    "premium",
    "gifts",
    "rent",
    "nft",
    "orders",
    "design",
    "admin",
  ];
  let target: ViewId = valid.includes(nextView as ViewId)
    ? (nextView as ViewId)
    : "stars";
  if (!isViewEnabled(target)) {
    target = getFirstEnabledView();
  }
  state.view = target;
  triggerHaptic("light");

  try {
    const url = new URL(window.location.href);
    url.searchParams.set("view", target);
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore
  }

  $$(".view-section").forEach((sec) => {
    const active = sec.id === `view-${target}`;
    sec.hidden = !active;
    sec.classList.toggle("is-active", active);
  });

  $$(".desktop-nav .nav-segment").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.nav === target);
  });
  $("#btn-quick-design")?.classList.toggle("is-active", target === "design");
  $$(".mobile-dock .dock-btn").forEach((btn) => {
    const nav = btn.dataset.nav;
    const isNftDock =
      btn.id === "dock-nft-btn" && (target === "rent" || target === "nft");
    const isKabinetDock =
      nav === "orders" && (target === "orders" || target === "design" || target === "admin");
    btn.classList.toggle("is-active", nav === target || isNftDock || isKabinetDock);
  });

  const nftSwitcher = $("#mobile-nft-switcher");
  if (nftSwitcher) {
    const bothNft = isViewEnabled("rent") && isViewEnabled("nft");
    const showSwitcher = bothNft && (target === "rent" || target === "nft");
    nftSwitcher.hidden = !showSwitcher;
    $("#mob-switch-rent")?.classList.toggle("is-active", target === "rent");
    $("#mob-switch-nft")?.classList.toggle("is-active", target === "nft");
  }

  syncAllGliders(true);

  if (target === "gifts" && !state.giftsLoaded) {
    loadGifts();
  } else if (target === "rent") {
    if (!isApilarimConfigured() && state.rentSubtab === "market") {
      setRentSubtab("manual");
    } else if (!state.rentLoaded && isApilarimConfigured()) {
      loadRentMarketplace();
      loadMyRentals();
    } else {
      renderManualRentPane();
    }
  } else if (target === "nft" && !state.nftLoaded) {
    loadNftMarketplace();
  } else if (target === "orders") {
    loadOrdersAndCabinet();
  } else if (target === "admin") {
    loadAdminSection();
  }

  try {
    const homeView = isViewEnabled(state.custom.startView || "stars")
      ? (state.custom.startView as ViewId) || "stars"
      : getFirstEnabledView();
    if (tg?.BackButton) {
      if (target !== homeView) tg.BackButton.show();
      else tg.BackButton.hide();
    }
  } catch {
    // ignore
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resolveInitialView(): ViewId {
  const valid: ViewId[] = [
    "stars",
    "premium",
    "gifts",
    "rent",
    "nft",
    "orders",
    "design",
    "admin",
  ];
  const qView = new URLSearchParams(window.location.search).get("view") || "";
  const hashView = window.location.hash.replace(/^#/, "");
  const startParam = String(tg?.initDataUnsafe?.start_param || "")
    .trim()
    .toLowerCase();
  const candidate = [qView.trim().toLowerCase(), hashView.trim().toLowerCase(), startParam].find(
    (v) => valid.includes(v as ViewId)
  ) as ViewId | undefined;
  if (candidate && isViewEnabled(candidate)) {
    return candidate;
  }
  return (state.custom.startView as ViewId) || "stars";
}

// ----- Bootstrap & Balance -----
async function loadBootstrap(): Promise<void> {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const [localRes, v2Res] = await Promise.all([
      apiFetch<any>(`/api/bootstrap?tz=${encodeURIComponent(tz)}`).catch(() => null),
      apiFetch<any>(`/api/v2/bootstrap?tz=${encodeURIComponent(tz)}`).catch(() => null),
    ]);

    if (localRes?.ok) {
      state.local = localRes;
    }
    if (v2Res?.ok) {
      state.user = v2Res.user || localRes?.user || null;
      state.apiBalance = v2Res.api_balance || null;
      if (v2Res.pricing) {
        state.pricing = {
          stars: v2Res.pricing.stars || state.pricing.stars,
          premium:
            Array.isArray(v2Res.pricing.premium) && v2Res.pricing.premium.length
              ? v2Res.pricing.premium
              : state.pricing.premium,
          nft_rent: v2Res.pricing.nft_rent || state.pricing.nft_rent,
          nft_buy: v2Res.pricing.nft_buy || state.pricing.nft_buy,
        };
      }
      state.services = v2Res.services || {};
      state.bot = v2Res.bot || localRes?.bot || null;
    } else if (localRes?.ok) {
      state.user = localRes.user;
      state.bot = localRes.bot || null;
    }

    if (state.local?.user && state.user) {
      state.user.is_admin = Boolean(state.local.user.is_admin);
    }

    // Sync rates from SQLite when Apilarim v2 pricing isn't active
    if (!isApilarimConfigured() && state.local?.rates) {
      state.pricing.stars = {
        unit_uzs: Number(state.local.rates.stars_uzs_rate || 250),
        min_amount: 50,
        max_amount: 1_000_000,
      };
      const localPrem = (state.local.products || []).filter(
        (p: any) => p.category === "premium"
      );
      if (localPrem.length) {
        state.pricing.premium = localPrem.map((p: any) => {
          const match = String(p.title || "").match(/\d+/);
          return {
            id: p.id,
            months: match ? Number(match[0]) : 1,
            title: p.title,
            price_uzs: Number(p.price_uzs),
          };
        });
        if (
          !state.pricing.premium.some(
            (t) => Number(t.months) === state.premiumMonths
          )
        ) {
          state.premiumMonths = Number(state.pricing.premium[0].months);
        }
      }
    }

    const smmList = (state.local?.products || []).filter(
      (p: any) => p.category === "smm"
    );
    if (smmList.length && !state.selectedSmmProductId) {
      state.selectedSmmProductId = smmList[0].id;
    }
    const rentNfts = state.local?.rent_nfts || [];
    if (rentNfts.length && !state.selectedManualNftId) {
      state.selectedManualNftId = rentNfts[0].id;
    }

    // Show/hide Admin controls
    const isAdmin = Boolean(state.user?.is_admin);
    const adminNavBtn = $("#nav-admin-btn");
    if (adminNavBtn) adminNavBtn.hidden = !isAdmin;
    const cabAdminBtn = $("#btn-cabinet-admin");
    if (cabAdminBtn) cabAdminBtn.hidden = !isAdmin;

    if (state.custom.autoFillSelf && state.user?.username) {
      const su = $<HTMLInputElement>("#stars-username");
      const pu = $<HTMLInputElement>("#premium-username");
      if (su && !su.value) su.value = state.user.username;
      if (pu && !pu.value) pu.value = state.user.username;
    }

    renderTopBalance();
    renderStarsSection();
    renderPostStarsSection();
    renderPremiumSection();
    renderSmmSection();
    renderManualRentPane();
    renderCabinetProfile();
    renderBotStatusCard();

    const target = resolveInitialView();
    if (target !== state.view) {
      switchView(target);
    } else if (target === "admin") {
      loadAdminSection();
    } else if (target === "orders") {
      loadOrdersAndCabinet();
    }
  } catch (err) {
    showToast((err as Error).message, true);
  }
}

async function refreshBalance(): Promise<void> {
  try {
    const localRes = await apiFetch<any>("/api/bootstrap").catch(() => null);
    if (localRes?.ok) {
      state.local = localRes;
    }
    if (isApilarimConfigured()) {
      const data = await apiFetch<any>("/api/v2/balance").catch(() => null);
      if (data?.ok) state.apiBalance = data.result || null;
    }
    renderTopBalance();
    renderStarsSection();
    renderPostStarsSection();
    renderCabinetProfile();
  } catch {
    // silent
  }
}

function renderTopBalance(): void {
  const el = $("#top-balance-value");
  if (!el) return;
  if (state.apiBalance && typeof state.apiBalance.balance_uzs !== "undefined") {
    el.textContent = formatUzs(state.apiBalance.balance_uzs);
  } else if (state.local?.user && typeof state.local.user.balance !== "undefined") {
    el.textContent = formatUzs(state.local.user.balance);
  } else {
    el.textContent = "— so‘m";
  }
}

// ----- Local Order Checkout Sheet (Balans, Karta, TON, Stars XTR) -----
function openLocalCheckoutSheet(order: any, paymentPayload: any = null): void {
  const localBal = Number(state.local?.user?.balance || 0);
  const canPayBalance =
    order.status === "pending" &&
    order.order_type !== "topup" &&
    !order.has_receipt &&
    localBal >= Number(order.amount_uzs || 0);

  const cardNumber =
    paymentPayload?.card_number ||
    state.local?.payment_methods?.p2p_card?.card_number ||
    "8600 0000 0000 0000";
  const cardHolder =
    paymentPayload?.card_holder ||
    state.local?.payment_methods?.p2p_card?.card_holder ||
    "Admin Name";
  const starsEnabled = Boolean(state.local?.payment_methods?.telegram_stars?.enabled);
  const tonEnabled = Boolean(
    state.local?.payment_methods?.ton?.enabled && order.ton_url
  );

  openSheet(
    "Buyurtma to‘lovi",
    `
      <div class="sheet-box">
        <div class="sheet-box-head">
          <strong>${esc(order.item_title || order.order_type)}</strong>
          <strong class="tabular">${formatUzs(order.amount_uzs)}</strong>
        </div>
        <div class="field-meta mono">${esc(order.order_uid)} · ${esc(order.status_label)}</div>
        <div class="field-meta mono">Manzil: ${esc(order.target)}</div>
      </div>

      ${
        order.status === "pending" && !order.has_receipt
          ? `
        ${
          canPayBalance
            ? `<button type="button" class="btn-obsidian btn-full" id="sheet-pay-balance">Balansdan to‘lash (${formatUzs(localBal)})</button>`
            : ""
        }
        ${
          starsEnabled
            ? `<button type="button" class="btn-glass btn-full" id="sheet-pay-xtr">Telegram Stars orqali (${order.stars_amount} ⭐)</button>`
            : ""
        }
        ${
          tonEnabled
            ? `
          <div class="sheet-box">
            <div class="sheet-box-head">
              <strong>TON (Tonkeeper)</strong>
              <span class="mono tabular">${esc(order.ton_amount)} TON</span>
            </div>
            <div style="display:flex;gap:8px;">
              <a href="${esc(order.ton_url)}" target="_blank" rel="noopener noreferrer" class="btn-glass btn-sm" style="flex:1;text-decoration:none;">Tonkeeper’da ochish</a>
              <button type="button" class="btn-sm-obsidian" id="sheet-verify-ton">Tekshirish</button>
            </div>
          </div>`
            : ""
        }
        <div class="sheet-box">
          <div class="sheet-box-head">
            <strong>P2P Karta orqali to‘lov</strong>
            <button type="button" class="text-action-btn" id="sheet-copy-card">Nusxalash</button>
          </div>
          <div class="sheet-card-number">${esc(cardNumber)}</div>
          <div class="field-meta">Karta egasi: ${esc(cardHolder)}</div>
          <label class="field-label" for="sheet-receipt-file">To‘lov chekini yuklang (JPG, PNG, WEBP, PDF)</label>
          <div class="glass-file-row">
            <input id="sheet-receipt-file" class="glass-file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf">
            <button type="button" class="btn-sm-obsidian" id="sheet-upload-receipt">Chek yuborish</button>
          </div>
        </div>
      `
          : order.has_receipt && order.status === "pending"
            ? `<div class="sheet-box"><strong>Chek yuborilgan.</strong><span class="field-meta">Administrator tekshiruvini kuting.</span></div>`
            : `<div class="sheet-box"><strong>Holat: ${esc(order.status_label)}</strong></div>`
      }
    `
  );

  $("#sheet-copy-card")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(cardNumber);
      showToast("Karta raqami nusxalandi.");
    } catch {
      showToast("Nusxalab bo‘lmadi.", true);
    }
  });

  $("#sheet-pay-balance")?.addEventListener("click", async () => {
    const btn = $<HTMLButtonElement>("#sheet-pay-balance");
    if (btn) btn.disabled = true;
    try {
      await apiFetch(`/api/orders/${order.order_uid}/pay-balance`, {
        method: "POST",
      });
      closeSheet();
      showToast("Balansdan muvaffaqiyatli to‘landi!");
      await refreshBalance();
      if (state.view === "orders") loadOrdersAndCabinet();
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) btn.disabled = false;
    }
  });

  $("#sheet-verify-ton")?.addEventListener("click", async () => {
    try {
      const res = await apiFetch<any>(`/api/orders/${order.order_uid}/verify-ton`, {
        method: "POST",
      });
      if (res.verified) {
        closeSheet();
        showToast("TON to‘lovi tasdiqlandi!");
        await refreshBalance();
        if (state.view === "orders") loadOrdersAndCabinet();
      }
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  $("#sheet-pay-xtr")?.addEventListener("click", async () => {
    try {
      const res = await apiFetch<any>(
        `/api/orders/${order.order_uid}/stars-invoice`,
        { method: "POST" }
      );
      const link = res.payment?.invoice_link;
      if (link && tg?.openInvoice) {
        tg.openInvoice(link, async (st: string) => {
          if (st === "paid") {
            closeSheet();
            showToast("Telegram Stars orqali to‘lov qabul qilindi!");
            await refreshBalance();
          }
        });
      } else if (link) {
        showToast(`Invoice yaratildi: ${link}`);
      }
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  $("#sheet-upload-receipt")?.addEventListener("click", async () => {
    const fileInput = $<HTMLInputElement>("#sheet-receipt-file");
    const file = fileInput?.files?.[0];
    if (!file) {
      showToast("Iltimos, avval chek faylini tanlang.", true);
      return;
    }
    const btn = $<HTMLButtonElement>("#sheet-upload-receipt");
    if (btn) btn.disabled = true;
    try {
      const fd = new FormData();
      fd.append("receipt", file);
      await apiFetch(`/api/orders/${order.order_uid}/receipt`, {
        method: "POST",
        body: fd,
      });
      closeSheet();
      showToast("Chek qabul qilindi va moderatorlarga yuborildi!");
      await refreshBalance();
      if (state.view === "orders") loadOrdersAndCabinet();
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) btn.disabled = false;
    }
  });
}

// ----- Recipient Lookup Helper -----
async function lookupUsername(
  usernameRaw: string,
  previewEl: HTMLElement | null
): Promise<any> {
  if (!previewEl) return null;
  const clean = String(usernameRaw || "").trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{4,32}$/.test(clean)) {
    previewEl.hidden = false;
    previewEl.className = "recipient-preview is-error";
    previewEl.textContent = "To‘g‘ri Telegram @username kiriting (4–32 belgi).";
    return null;
  }
  if (!isApilarimConfigured()) {
    previewEl.hidden = false;
    previewEl.className = "recipient-preview";
    previewEl.innerHTML = `
      <div class="recipient-avatar" style="display:grid;place-items:center;font-weight:700;">${esc(clean[0].toUpperCase())}</div>
      <div class="recipient-info">
        <strong>@${esc(clean)}</strong>
        <span class="mono">Buyurtma uchun tayyor</span>
      </div>`;
    return { username: clean };
  }
  previewEl.hidden = false;
  previewEl.className = "recipient-preview";
  previewEl.innerHTML = `<span class="field-meta">Tekshirilmoqda...</span>`;
  try {
    const resp = await apiFetch<any>("/api/v2/getInfo", {
      method: "POST",
      body: JSON.stringify({ username: clean }),
    });
    const info = resp.result || {};
    const imgHtml = info.photo
      ? `<img class="recipient-avatar" src="${esc(info.photo)}" alt="">`
      : `<div class="recipient-avatar" style="display:grid;place-items:center;font-weight:700;">${esc(clean[0].toUpperCase())}</div>`;
    previewEl.innerHTML = `
      ${imgHtml}
      <div class="recipient-info">
        <strong>${esc(info.name || `@${clean}`)}${info.is_premium ? " ⭐" : ""}</strong>
        <span class="mono">@${esc(clean)}${info.is_premium ? " · Telegram Premium" : ""}</span>
      </div>
    `;
    return info;
  } catch (err) {
    previewEl.className = "recipient-preview is-error";
    previewEl.textContent = (err as Error).message;
    return null;
  }
}

// ----- SECTION 1: STARS & POST STARS -----
function renderStarsSection(): void {
  const starsCfg = state.pricing.stars || {
    unit_uzs: 240,
    min_amount: 50,
    max_amount: 1_000_000,
  };
  const unit = Number(starsCfg.unit_uzs || 240);
  const min = Number(starsCfg.min_amount || 50);
  const max = Number(starsCfg.max_amount || 1_000_000);
  if (state.starsAmount < min) state.starsAmount = min;
  if (state.starsAmount > max) state.starsAmount = max;

  if ($("#stars-unit-rate")) {
    $("#stars-unit-rate")!.textContent =
      state.starsMode === "post"
        ? `${formatUzs(state.local?.rates?.post_star_price_uzs || unit)} / 1 ⭐`
        : `${formatUzs(unit)} / 1 ⭐`;
  }
  if ($("#stars-limits-hint")) {
    $("#stars-limits-hint")!.textContent = `Min: ${formatNum(min)} ⭐ · Max: ${formatNum(max)} ⭐`;
  }
  const amtInput = $<HTMLInputElement>("#stars-amount-input");
  if (amtInput) {
    amtInput.min = String(min);
    amtInput.max = String(max);
    amtInput.value = String(state.starsAmount);
  }
  const slider = $<HTMLInputElement>("#stars-slider");
  if (slider) {
    slider.min = String(min);
    slider.value = String(Math.min(10000, state.starsAmount));
  }

  $$("#stars-presets .preset-tile").forEach((btn) => {
    const val = Number(btn.dataset.stars);
    btn.classList.toggle("is-selected", val === state.starsAmount);
    const priceEl = btn.querySelector("[data-preset-price]");
    if (priceEl) priceEl.textContent = formatUzs(val * unit);
  });

  const rawUser = String($<HTMLInputElement>("#stars-username")?.value || "")
    .trim()
    .replace(/^@+/, "");
  if ($("#stars-summary-user")) {
    $("#stars-summary-user")!.textContent = rawUser ? `@${rawUser}` : "@—";
  }
  if ($("#stars-summary-qty")) {
    $("#stars-summary-qty")!.textContent = `${formatNum(state.starsAmount)} ⭐`;
  }
  if ($("#stars-summary-unit")) {
    $("#stars-summary-unit")!.textContent = formatUzs(unit);
  }
  if ($("#stars-summary-total")) {
    $("#stars-summary-total")!.textContent = formatUzs(state.starsAmount * unit);
  }

  const localBal = Number(state.local?.user?.balance || 0);
  if ($("#stars-pay-bal-sub")) {
    $("#stars-pay-bal-sub")!.textContent = isApilarimConfigured()
      ? "API v2 darhol"
      : `Balans: ${formatUzs(localBal)}`;
  }
}

function renderPostStarsSection(): void {
  const unit = Number(state.local?.rates?.post_star_price_uzs || 240);
  const minStars = Number(state.local?.rates?.min_post_stars || 1);
  if ($("#post-stars-limits")) {
    $("#post-stars-limits")!.textContent = `Min: ${minStars} ⭐ · 1 ⭐ = ${formatUzs(unit)}`;
  }
  const qtyInput = $<HTMLInputElement>("#post-stars-qty");
  if (qtyInput) qtyInput.value = String(state.postStarsQty);
  $$("#post-stars-presets .preset-tile").forEach((b) => {
    b.classList.toggle("is-selected", Number(b.dataset.postStars) === state.postStarsQty);
  });
  if ($("#post-summary-qty")) {
    $("#post-summary-qty")!.textContent = `${formatNum(state.postStarsQty)} ⭐`;
  }
  if ($("#post-summary-unit")) {
    $("#post-summary-unit")!.textContent = formatUzs(unit);
  }
  if ($("#post-summary-total")) {
    $("#post-summary-total")!.textContent = formatUzs(state.postStarsQty * unit);
  }
  if ($("#post-pay-bal-sub")) {
    $("#post-pay-bal-sub")!.textContent = formatUzs(state.local?.user?.balance || 0);
  }
  if (state.starsMode === "post" && $("#stars-unit-rate")) {
    $("#stars-unit-rate")!.textContent = `${formatUzs(unit)} / 1 ⭐`;
  }
}

function findMatchingLocalProduct(category: string, targetQtyOrMonths: number): any {
  const items = (state.local?.products || []).filter(
    (p: any) => p.category === category
  );
  if (!items.length) return null;
  const exact = items.find((p: any) => {
    const m = String(p.title || "").match(/\d+/);
    return m && Number(m[0]) === targetQtyOrMonths;
  });
  return exact || items[0];
}

async function submitStarsOrder(): Promise<void> {
  const btn = $<HTMLButtonElement>("#btn-buy-stars");
  const username = String($<HTMLInputElement>("#stars-username")?.value || "")
    .trim()
    .replace(/^@+/, "");
  const min = Number(state.pricing.stars?.min_amount || 50);
  const amount = Number(state.starsAmount);

  if (!/^[A-Za-z0-9_]{4,32}$/.test(username)) {
    showToast("Iltimos, to‘g‘ri @username kiriting.", true);
    $("#stars-username")?.focus();
    return;
  }
  if (!Number.isInteger(amount) || amount < min) {
    showToast(`Minimal miqdor ${min} ⭐.`, true);
    return;
  }

  if (btn) btn.disabled = true;
  const prevHtml = btn?.innerHTML || "";
  if (btn) btn.textContent = "Yuborilmoqda...";

  try {
    if (state.starsPayMode === "auto" && isApilarimConfigured()) {
      const totalUzs = amount * Number(state.pricing.stars?.unit_uzs || 190);
      const resp = await apiFetch<any>("/api/v2/stars/buy", {
        method: "POST",
        body: JSON.stringify({
          username,
          amount,
          sale_price_uzs: totalUzs,
          idempotency_key: makeIdempotencyKey("stars"),
        }),
      });
      showToast(`@${username} ga ${formatNum(amount)} ⭐ muvaffaqiyatli yuborildi!`);
      if (typeof resp.result?.balance_uzs !== "undefined") {
        state.apiBalance = { ...(state.apiBalance || {}), balance_uzs: resp.result.balance_uzs };
        renderTopBalance();
      } else {
        await refreshBalance();
      }
    } else {
      const pkg = findMatchingLocalProduct("stars", amount);
      if (!pkg) {
        throw new Error("Katalogda mos Stars paketi topilmadi.");
      }
      const method = state.starsPayMode === "auto" ? "balance" : "p2p_card";
      const res = await apiFetch<any>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          order_type: "stars",
          product_id: pkg.id,
          target: `@${username}`,
          payment_method: method,
        }),
      });
      await refreshBalance();
      if (res.payment?.paid) {
        showToast(`${pkg.title} (@${username}) buyurtmasi qabul qilindi!`);
      } else {
        openLocalCheckoutSheet(res.order, res.payment);
      }
    }
  } catch (err) {
    showToast((err as Error).message, true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  }
}

async function submitPostStarsOrder(): Promise<void> {
  const btn = $<HTMLButtonElement>("#btn-buy-post-stars");
  const link = String($<HTMLInputElement>("#post-stars-link")?.value || "").trim();
  if (!link) {
    showToast("Iltimos, ommaviy post havolasini kiriting.", true);
    $("#post-stars-link")?.focus();
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch<any>("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        order_type: "post_stars",
        link,
        quantity: state.postStarsQty,
        payment_method: state.postStarsPayMode,
      }),
    });
    await refreshBalance();
    if (res.payment?.paid) {
      showToast(`Buyurtma ${res.order.order_uid} yaratildi va to‘landi!`);
    } else {
      openLocalCheckoutSheet(res.order, res.payment);
    }
  } catch (err) {
    showToast((err as Error).message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ----- SECTION 2: PREMIUM & SMM -----
function renderPremiumSection(): void {
  const grid = $("#premium-tiers-grid");
  if (!grid) return;
  const tiers = state.pricing.premium || [];
  const baseMonthly = tiers.length
    ? Number(tiers[0].price_uzs) / Math.max(1, Number(tiers[0].months))
    : 50000;

  grid.innerHTML = tiers
    .map((tier: any) => {
      const months = Number(tier.months);
      const price = Number(tier.price_uzs);
      const monthly = Math.round(price / Math.max(1, months));
      const savePct =
        baseMonthly > 0
          ? Math.max(0, Math.round((1 - monthly / baseMonthly) * 100))
          : 0;
      const selected = state.premiumMonths === months;
      return `
        <button type="button" class="premium-tier-card${selected ? " is-selected" : ""}" data-months="${months}">
          <div class="tier-header">
            <strong class="tier-duration">${esc(tier.title || `${months} oylik Premium`)}</strong>
            ${savePct > 0 ? `<span class="field-meta tabular">−${savePct}% tejam</span>` : ""}
          </div>
          <ul class="tier-perks">
            <li>Tezkor yuklash va 4 GB fayllar</li>
            <li>Ovozli xabarlarni matnga o‘girish</li>
            <li>Reklamasiz va profil nishoni</li>
          </ul>
          <div class="tier-footer">
            <strong class="tier-price tabular">${formatUzs(price)}</strong>
            <span class="tier-monthly tabular">${formatUzs(monthly)}/oy</span>
          </div>
        </button>
      `;
    })
    .join("");

  const activeTier: any =
    tiers.find((t) => Number(t.months) === state.premiumMonths) || tiers[0];
  if (activeTier) {
    if ($("#premium-selected-label")) {
      $("#premium-selected-label")!.textContent = `Tanlangan tarif: ${activeTier.title || `${activeTier.months} oylik Premium`}`;
    }
    if ($("#premium-selected-price")) {
      $("#premium-selected-price")!.textContent = formatUzs(activeTier.price_uzs);
    }
  }

  grid.querySelectorAll<HTMLElement>(".premium-tier-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.premiumMonths = Number(card.dataset.months);
      renderPremiumSection();
    });
  });
}

function renderSmmSection(): void {
  const grid = $("#smm-products-grid");
  if (!grid) return;
  const smmItems = (state.local?.products || []).filter(
    (p: any) => p.category === "smm"
  );
  if (!smmItems.length) {
    grid.innerHTML = `<div class="glass-card empty-state">SMM xizmatlari hozircha mavjud emas.</div>`;
    return;
  }
  if (!state.selectedSmmProductId || !smmItems.some((x: any) => x.id === state.selectedSmmProductId)) {
    state.selectedSmmProductId = smmItems[0].id;
  }
  grid.innerHTML = smmItems
    .map((item: any) => {
      const selected = item.id === state.selectedSmmProductId;
      return `
        <button type="button" class="premium-tier-card${selected ? " is-selected" : ""}" data-smm-id="${item.id}">
          <div class="tier-header">
            <strong class="tier-duration">${esc(item.title)}</strong>
          </div>
          <ul class="tier-perks">
            <li>Ommaviy kanal yoki post uchun</li>
            <li>Tezkor va barqaror yetkazish</li>
          </ul>
          <div class="tier-footer">
            <strong class="tier-price tabular">${formatUzs(item.price_uzs)}</strong>
            <span class="tier-monthly">SMM</span>
          </div>
        </button>
      `;
    })
    .join("");

  const active = smmItems.find((x: any) => x.id === state.selectedSmmProductId) || smmItems[0];
  if (active) {
    if ($("#smm-selected-label")) $("#smm-selected-label")!.textContent = active.title;
    if ($("#smm-selected-price")) $("#smm-selected-price")!.textContent = formatUzs(active.price_uzs);
  }

  grid.querySelectorAll<HTMLElement>("[data-smm-id]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedSmmProductId = Number(card.dataset.smmId);
      renderSmmSection();
    });
  });
}

async function submitPremiumOrder(): Promise<void> {
  const btn = $<HTMLButtonElement>("#btn-buy-premium");
  const username = String($<HTMLInputElement>("#premium-username")?.value || "")
    .trim()
    .replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{4,32}$/.test(username)) {
    showToast("Iltimos, to‘g‘ri @username kiriting.", true);
    $("#premium-username")?.focus();
    return;
  }
  const activeTier: any = (state.pricing.premium || []).find(
    (t) => Number(t.months) === state.premiumMonths
  );
  const payMode = $<HTMLSelectElement>("#premium-pay-method")?.value || "auto";

  if (btn) btn.disabled = true;
  const prevText = btn?.textContent || "";
  if (btn) btn.textContent = "Faollashtirilmoqda...";

  try {
    if (payMode === "auto" && isApilarimConfigured()) {
      const resp = await apiFetch<any>("/api/v2/premium/buy", {
        method: "POST",
        body: JSON.stringify({
          username,
          duration: state.premiumMonths,
          sale_price_uzs: activeTier ? activeTier.price_uzs : undefined,
          idempotency_key: makeIdempotencyKey("prem"),
        }),
      });
      showToast(`@${username} uchun ${state.premiumMonths} oylik Premium yuborildi!`);
      if (typeof resp.result?.balance_uzs !== "undefined") {
        state.apiBalance = { ...(state.apiBalance || {}), balance_uzs: resp.result.balance_uzs };
        renderTopBalance();
      } else {
        await refreshBalance();
      }
    } else {
      const pkg = findMatchingLocalProduct("premium", state.premiumMonths);
      if (!pkg) throw new Error("Katalogda mos Premium tarifi topilmadi.");
      const res = await apiFetch<any>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          order_type: "premium",
          product_id: pkg.id,
          target: `@${username}`,
          payment_method: payMode === "auto" ? "balance" : "p2p_card",
        }),
      });
      await refreshBalance();
      if (res.payment?.paid) {
        showToast(`${pkg.title} (@${username}) buyurtmasi qabul qilindi!`);
      } else {
        openLocalCheckoutSheet(res.order, res.payment);
      }
    }
  } catch (err) {
    showToast((err as Error).message, true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  }
}

async function submitSmmOrder(): Promise<void> {
  const btn = $<HTMLButtonElement>("#btn-buy-smm");
  const target = String($<HTMLInputElement>("#smm-target-input")?.value || "").trim();
  const payMethod = $<HTMLSelectElement>("#smm-pay-method")?.value || "balance";
  if (!target) {
    showToast("Kanal @username yoki post havolasini kiriting.", true);
    $("#smm-target-input")?.focus();
    return;
  }
  if (!state.selectedSmmProductId) return;
  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch<any>("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        order_type: "smm",
        product_id: state.selectedSmmProductId,
        target,
        payment_method: payMethod,
      }),
    });
    await refreshBalance();
    if (res.payment?.paid) {
      showToast(`SMM buyurtma ${res.order.order_uid} yaratildi!`);
    } else {
      openLocalCheckoutSheet(res.order, res.payment);
    }
  } catch (err) {
    showToast((err as Error).message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ----- SECTION 3: ODDIY GIFTLAR -----
async function loadGifts(): Promise<void> {
  const grid = $("#gifts-grid");
  if (!grid) return;
  grid.innerHTML = Array.from({ length: 8 }, () => `<div class="skeleton-card"></div>`).join("");

  if (isApilarimConfigured()) {
    try {
      const data = await apiFetch<any>("/api/v2/gifts");
      state.gifts = Array.isArray(data.result) ? data.result : data.result?.gifts || [];
      state.giftsLoaded = true;
      renderGiftsGrid();
      return;
    } catch {
      // fall through to local catalog
    }
  }

  const localGifts = (state.local?.products || []).filter((p: any) => p.category === "gift");
  state.gifts = localGifts.map((g: any) => ({
    local_product_id: g.id,
    title: g.title,
    emoji: String(g.title || "🎁").split(" ")[0],
    price_uzs: Number(g.price_uzs),
    purchasable: true,
    is_local: true,
  }));
  state.giftsLoaded = true;
  renderGiftsGrid();
}

function renderGiftsGrid(): void {
  const grid = $("#gifts-grid");
  if (!grid) return;
  const list =
    state.giftFilter === "available"
      ? state.gifts.filter((g) => g.purchasable)
      : state.gifts;
  if (!list.length) {
    grid.innerHTML = `<div class="glass-card empty-state">Hozircha bu filtrda giftlar topilmadi.</div>`;
    return;
  }

  grid.innerHTML = list
    .map((gift, idx) => {
      const soldOut = gift.purchasable === false;
      const meta = gift.limited_count
        ? `${formatNum(gift.available_count || 0)} / ${formatNum(gift.limited_count)} dona`
        : gift.is_local
          ? "Do‘kon katalogi"
          : "Telegram Gift";
      return `
        <article class="product-card${soldOut ? " is-disabled" : ""}">
          <div class="product-media">
            ${
              gift.image_url
                ? `<img src="${esc(gift.image_url)}" alt="${esc(gift.title)}" loading="lazy">`
                : `<div class="gift-emoji-stage">${esc(gift.emoji || "🎁")}</div>`
            }
          </div>
          <div class="product-body">
            <span class="product-meta-line">${esc(meta)}</span>
            <h3 class="product-title">${esc(gift.title)}</h3>
            <div class="product-price-row">
              <strong class="product-price tabular">${formatUzs(gift.price_uzs)}</strong>
              ${gift.stars ? `<span class="product-subprice tabular">${formatNum(gift.stars)} ⭐</span>` : ""}
            </div>
            <button type="button" class="product-action-btn" data-gift-idx="${idx}" ${soldOut ? "disabled" : ""}>
              ${soldOut ? "Tugagan" : "Sovg‘a yuborish"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll<HTMLElement>("[data-gift-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gift = list[Number(btn.dataset.giftIdx)];
      if (gift) openGiftBuySheet(gift);
    });
  });
}

function openGiftBuySheet(gift: any): void {
  const defaultUsername = state.user?.username || "";
  if (gift.is_local) {
    openSheet(
      gift.title,
      `
        <div class="sheet-hero-preview">
          <div class="sheet-emoji-box">${esc(gift.emoji || "🎁")}</div>
          <div class="recipient-info">
            <strong>${esc(gift.title)}</strong>
            <span class="tabular">${formatUzs(gift.price_uzs)}</span>
          </div>
        </div>
        <div class="field-block">
          <div class="field-top">
            <label for="sheet-gift-username" class="field-label">Qabul qiluvchi (@username)</label>
            ${defaultUsername ? `<button type="button" class="text-action-btn" id="sheet-gift-self">O‘zimga</button>` : ""}
          </div>
          <div class="glass-input-wrap">
            <span class="input-prefix">@</span>
            <input id="sheet-gift-username" class="glass-input" type="text" value="${esc(defaultUsername)}" placeholder="username">
          </div>
        </div>
        <div class="field-block">
          <span class="field-label">To‘lov usuli</span>
          <select id="sheet-gift-pay" class="glass-select">
            <option value="balance">Ichki balans (${formatUzs(state.local?.user?.balance || 0)})</option>
            <option value="p2p_card">Karta / TON / Telegram Stars XTR</option>
          </select>
        </div>
        <button type="button" class="btn-obsidian btn-full" id="sheet-gift-submit">
          <span>Yuborish · ${formatUzs(gift.price_uzs)}</span>
        </button>
      `
    );
    $("#sheet-gift-self")?.addEventListener("click", () => {
      const inp = $<HTMLInputElement>("#sheet-gift-username");
      if (inp) inp.value = defaultUsername;
    });
    $("#sheet-gift-submit")?.addEventListener("click", async () => {
      const btn = $<HTMLButtonElement>("#sheet-gift-submit");
      const username = String($<HTMLInputElement>("#sheet-gift-username")?.value || "")
        .trim()
        .replace(/^@+/, "");
      const method = $<HTMLSelectElement>("#sheet-gift-pay")?.value || "balance";
      if (!/^[A-Za-z0-9_]{4,32}$/.test(username)) {
        showToast("To‘g‘ri @username kiriting.", true);
        return;
      }
      if (btn) btn.disabled = true;
      try {
        const res = await apiFetch<any>("/api/orders", {
          method: "POST",
          body: JSON.stringify({
            order_type: "gift",
            product_id: gift.local_product_id,
            target: `@${username}`,
            payment_method: method,
          }),
        });
        closeSheet();
        await refreshBalance();
        if (res.payment?.paid) {
          showToast(`"${gift.title}" @${username} ga rasmiylashtirildi!`);
        } else {
          openLocalCheckoutSheet(res.order, res.payment);
        }
      } catch (err) {
        showToast((err as Error).message, true);
        if (btn) btn.disabled = false;
      }
    });
    return;
  }

  openSheet(
    gift.title,
    `
      <div class="sheet-hero-preview">
        ${gift.image_url ? `<img src="${esc(gift.image_url)}" alt="${esc(gift.title)}">` : `<div class="sheet-emoji-box">${esc(gift.emoji || "🎁")}</div>`}
        <div class="recipient-info">
          <strong>${esc(gift.title)}</strong>
          <span class="tabular">${formatUzs(gift.price_uzs)} · ${formatNum(gift.stars)} ⭐</span>
        </div>
      </div>
      <div class="field-block">
        <div class="field-top">
          <label for="sheet-gift-username" class="field-label">Qabul qiluvchi (@username)</label>
          ${defaultUsername ? `<button type="button" class="text-action-btn" id="sheet-gift-self">O‘zimga</button>` : ""}
        </div>
        <div class="glass-input-wrap">
          <span class="input-prefix">@</span>
          <input id="sheet-gift-username" class="glass-input" type="text" value="${esc(defaultUsername)}" placeholder="username">
        </div>
      </div>
      <div class="field-block">
        <div class="field-top">
          <label for="sheet-gift-comment" class="field-label">Tabrik izohi (ixtiyoriy)</label>
          <span class="field-meta">Max 128 belgi</span>
        </div>
        <div class="glass-input-wrap">
          <input id="sheet-gift-comment" class="glass-input" type="text" maxlength="128" placeholder="Tabriklayman!">
        </div>
      </div>
      <label class="switch-row">
        <div>
          <strong style="font-size:14px;display:block;">Anonim yuborish</strong>
          <span class="field-meta">Yuboruvchi ismi qabul qiluvchiga ko‘rinmaydi</span>
        </div>
        <input id="sheet-gift-anon" class="ios-switch" type="checkbox">
      </label>
      <button type="button" class="btn-obsidian btn-full" id="sheet-gift-submit">
        <span>Yuborish · ${formatUzs(gift.price_uzs)}</span>
      </button>
    `
  );
  $("#sheet-gift-self")?.addEventListener("click", () => {
    const inp = $<HTMLInputElement>("#sheet-gift-username");
    if (inp) inp.value = defaultUsername;
  });
  $("#sheet-gift-submit")?.addEventListener("click", async () => {
    const btn = $<HTMLButtonElement>("#sheet-gift-submit");
    const username = String($<HTMLInputElement>("#sheet-gift-username")?.value || "")
      .trim()
      .replace(/^@+/, "");
    const comment = String($<HTMLInputElement>("#sheet-gift-comment")?.value || "").trim();
    const anonymous = Boolean($<HTMLInputElement>("#sheet-gift-anon")?.checked);
    if (!/^[A-Za-z0-9_]{4,32}$/.test(username)) {
      showToast("To‘g‘ri @username kiriting.", true);
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Yuborilmoqda...";
    }
    try {
      const resp = await apiFetch<any>("/api/v2/gift/buy", {
        method: "POST",
        body: JSON.stringify({
          username,
          gift_id: gift.gift_id,
          comment,
          anonymous,
          sale_price_uzs: gift.price_uzs,
          idempotency_key: makeIdempotencyKey("gift"),
        }),
      });
      closeSheet();
      showToast(`"${gift.title}" @${username} ga yuborildi!`);
      if (typeof resp.result?.balance_uzs !== "undefined") {
        state.apiBalance = { ...(state.apiBalance || {}), balance_uzs: resp.result.balance_uzs };
        renderTopBalance();
      } else {
        refreshBalance();
      }
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) {
        btn.disabled = false;
        btn.textContent = `Yuborish · ${formatUzs(gift.price_uzs)}`;
      }
    }
  });
}

// ----- SECTION 4: NFT GIFT IJARA (API V2 + DO'KON INVENTARI) -----
function setRentSubtab(sub: "market" | "my" | "manual"): void {
  state.rentSubtab = sub;
  $$("#rent-subview-tabs [data-rent-tab]").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.rentTab === sub)
  );
  syncTrackGlider($("#rent-subview-tabs"), true);
  if ($("#rent-market-pane")) $("#rent-market-pane")!.hidden = sub !== "market";
  if ($("#rent-my-pane")) $("#rent-my-pane")!.hidden = sub !== "my";
  if ($("#rent-manual-pane")) $("#rent-manual-pane")!.hidden = sub !== "manual";
}

async function loadRentMarketplace(): Promise<void> {
  if (!isApilarimConfigured()) {
    const grid = $("#rent-gifts-grid");
    if (grid) {
      grid.innerHTML = `<div class="glass-card empty-state" style="grid-column:1/-1;">Avtomatik API ijarasi uchun <code>APILARIM_API_KEY</code> sozlanmagan. Hozircha <strong>Do‘kon Inventari</strong> bo‘limidan TON orqali ijaraga olishingiz mumkin.</div>`;
    }
    state.rentLoaded = true;
    return;
  }
  await Promise.all([loadRentCollections(), loadRentGifts(true)]);
  state.rentLoaded = true;
}

async function loadRentCollections(): Promise<void> {
  try {
    const data = await apiFetch<any>("/api/v2/rent/collections");
    state.rentCollections = data.result?.collections || [];
    renderRentCollectionsStrip();
  } catch {
    // ignore
  }
}

function renderRentCollectionsStrip(): void {
  const strip = $("#rent-collections-strip");
  if (!strip) return;
  const allChip = `
    <button type="button" class="collection-chip${state.rentCollectionAddress === "" ? " is-active" : ""}" data-rent-col="">
      <div class="collection-chip-copy">
        <strong>Barcha kolleksiyalar</strong>
        <span>${formatNum(state.rentCollections.length)} ta</span>
      </div>
    </button>
  `;
  const chips = state.rentCollections.slice(0, 40).map((c) => {
    const active = state.rentCollectionAddress === c.address;
    return `
      <button type="button" class="collection-chip${active ? " is-active" : ""}" data-rent-col="${esc(c.address)}">
        ${c.preview_url ? `<img src="${esc(c.preview_url)}" alt="" loading="lazy">` : ""}
        <div class="collection-chip-copy">
          <strong>${esc(c.name)}</strong>
          <span class="tabular">${formatUzs(c.rent_floor_uzs)}/kun · ${formatNum(c.for_rent)} ta</span>
        </div>
      </button>
    `;
  });
  strip.innerHTML = allChip + chips.join("");
  strip.querySelectorAll<HTMLElement>("[data-rent-col]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.rentCollectionAddress = btn.dataset.rentCol || "";
      state.rentModel = "";
      state.rentBackdrop = "";
      renderRentCollectionsStrip();
      await loadRentAttributes(state.rentCollectionAddress);
      loadRentGifts(true);
    });
  });
}

async function loadRentAttributes(collectionAddress: string): Promise<void> {
  const modelSel = $<HTMLSelectElement>("#rent-model-filter");
  const backdropSel = $<HTMLSelectElement>("#rent-backdrop-filter");
  if (!modelSel || !backdropSel) return;
  if (!collectionAddress) {
    modelSel.hidden = true;
    backdropSel.hidden = true;
    modelSel.innerHTML = `<option value="">Barcha modellar</option>`;
    backdropSel.innerHTML = `<option value="">Barcha fonlar</option>`;
    return;
  }
  try {
    const data = await apiFetch<any>(
      `/api/v2/rent/attributes?collection_address=${encodeURIComponent(collectionAddress)}`
    );
    const res = data.result || {};
    const models = res.models || res.Model || [];
    const backdrops = res.backdrops || res.Backdrop || [];
    if (models.length) {
      modelSel.hidden = false;
      modelSel.innerHTML =
        `<option value="">Barcha modellar</option>` +
        models.map((m: any) => `<option value="${esc(m.value || m)}">${esc(m.value || m)}</option>`).join("");
    } else {
      modelSel.hidden = true;
    }
    if (backdrops.length) {
      backdropSel.hidden = false;
      backdropSel.innerHTML =
        `<option value="">Barcha fonlar</option>` +
        backdrops.map((b: any) => `<option value="${esc(b.value || b)}">${esc(b.value || b)}</option>`).join("");
    } else {
      backdropSel.hidden = true;
    }
  } catch {
    modelSel.hidden = true;
    backdropSel.hidden = true;
  }
}

function updateScrollSentinel(
  prefix: string,
  { loading = false, hasMore = false, count = 0, total = 0 } = {}
): void {
  const sentinel = $(`#${prefix}-scroll-sentinel`);
  const spinner = $(`#${prefix}-scroll-spinner`);
  const statusEl = $(`#${prefix}-scroll-status`);
  const moreBtn = $(`#btn-${prefix}-load-more`);
  if (!sentinel) return;
  if (count === 0 && !loading) {
    sentinel.hidden = true;
    return;
  }
  sentinel.hidden = false;
  if (loading) {
    if (spinner) spinner.hidden = false;
    if (statusEl) statusEl.textContent = "Yuklanmoqda...";
    if (moreBtn) moreBtn.hidden = true;
  } else if (hasMore) {
    if (spinner) spinner.hidden = true;
    if (statusEl) {
      statusEl.textContent =
        total > 0
          ? `${formatNum(count)} / ${formatNum(total)} ta ko‘rsatilmoqda`
          : `${formatNum(count)} ta yuklandi`;
    }
    if (moreBtn) moreBtn.hidden = false;
  } else {
    if (spinner) spinner.hidden = true;
    if (statusEl) {
      statusEl.textContent = `Barcha NFTlar ko‘rsatildi (${formatNum(count)} ta)`;
    }
    if (moreBtn) moreBtn.hidden = true;
  }
}

let infiniteObserver: IntersectionObserver | null = null;
function maybeAutoFetchVisibleSentinel(sentinelEl: HTMLElement | null): void {
  if (!sentinelEl || sentinelEl.hidden) return;
  const rect = sentinelEl.getBoundingClientRect();
  if (rect.top <= window.innerHeight + 420 && rect.bottom >= -100) {
    if (
      sentinelEl.id === "rent-scroll-sentinel" &&
      state.view === "rent" &&
      state.rentSubtab === "market" &&
      state.rentCursor &&
      !state.rentLoadingMore
    ) {
      loadRentGifts(false);
    } else if (
      sentinelEl.id === "nft-scroll-sentinel" &&
      state.view === "nft" &&
      state.nftSubtab === "market" &&
      state.nftCursor &&
      !state.nftLoadingMore
    ) {
      loadNftMarketplace(false);
    }
  }
}

function setupInfiniteScroll(): void {
  if (typeof IntersectionObserver === "undefined") return;
  if (infiniteObserver) infiniteObserver.disconnect();
  infiniteObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        if (
          entry.target.id === "rent-scroll-sentinel" &&
          state.view === "rent" &&
          state.rentSubtab === "market" &&
          state.rentCursor &&
          !state.rentLoadingMore
        ) {
          loadRentGifts(false);
        } else if (
          entry.target.id === "nft-scroll-sentinel" &&
          state.view === "nft" &&
          state.nftSubtab === "market" &&
          state.nftCursor &&
          !state.nftLoadingMore
        ) {
          loadNftMarketplace(false);
        }
      });
    },
    { root: null, rootMargin: "420px 0px", threshold: 0.01 }
  );
  const rentSentinel = $("#rent-scroll-sentinel");
  const nftSentinel = $("#nft-scroll-sentinel");
  if (rentSentinel) infiniteObserver.observe(rentSentinel);
  if (nftSentinel) infiniteObserver.observe(nftSentinel);
}

async function loadRentGifts(reset = true): Promise<void> {
  const grid = $("#rent-gifts-grid");
  if (!grid || !isApilarimConfigured()) return;
  if (!reset && (state.rentLoadingMore || !state.rentCursor)) return;
  if (reset) {
    state.rentCursor = "";
    state.rentTotal = 0;
    state.rentGifts = [];
    grid.innerHTML = Array.from({ length: 9 }, () => `<div class="skeleton-card"></div>`).join("");
    updateScrollSentinel("rent", { loading: false, hasMore: false, count: 0 });
  } else {
    updateScrollSentinel("rent", {
      loading: true,
      hasMore: true,
      count: state.rentGifts.length,
      total: state.rentTotal,
    });
  }
  const params = new URLSearchParams({ sort_by: state.rentSort, limit: "24" });
  if (state.rentCollectionAddress) params.set("collection_address", state.rentCollectionAddress);
  if (state.rentModel) params.set("model", state.rentModel);
  if (state.rentBackdrop) params.set("backdrop", state.rentBackdrop);
  if (state.rentSearch) params.set("search", state.rentSearch);
  if (!reset && state.rentCursor) params.set("cursor", state.rentCursor);

  state.rentLoadingMore = true;
  try {
    const data = await apiFetch<any>(`/api/v2/rent/gifts?${params.toString()}`);
    const items = data.result?.items || [];
    state.rentCursor = data.result?.cursor || "";
    if (typeof data.result?.total_for_rent === "number") {
      state.rentTotal = data.result.total_for_rent;
    } else if (typeof data.result?.total === "number") {
      state.rentTotal = data.result.total;
    }
    state.rentGifts = reset ? items : [...state.rentGifts, ...items];
    renderRentGiftsGrid();
    updateScrollSentinel("rent", {
      loading: false,
      hasMore: Boolean(state.rentCursor),
      count: state.rentGifts.length,
      total: state.rentTotal,
    });
    requestAnimationFrame(() => maybeAutoFetchVisibleSentinel($("#rent-scroll-sentinel")));
  } catch (err) {
    if (reset) {
      grid.innerHTML = `<div class="glass-card empty-state">${esc((err as Error).message)}</div>`;
      updateScrollSentinel("rent", { loading: false, hasMore: false, count: 0 });
    } else {
      showToast((err as Error).message, true);
    }
  } finally {
    state.rentLoadingMore = false;
  }
}

function renderRentGiftsGrid(): void {
  const grid = $("#rent-gifts-grid");
  if (!grid) return;
  if (!state.rentGifts.length) {
    grid.innerHTML = `<div class="glass-card empty-state">Tanlangan filtrlar bo‘yicha ijaraga NFT topilmadi.</div>`;
    return;
  }
  grid.innerHTML = state.rentGifts
    .map((item) => {
      const meta =
        [item.model, item.backdrop].filter(Boolean).join(" · ") || "Collectible NFT";
      return `
        <article class="product-card">
          <div class="product-media">
            ${
              item.preview_url
                ? `<img src="${esc(item.preview_url)}" alt="${esc(item.nft_name)}" loading="lazy">`
                : `<div class="gift-emoji-stage">🎁</div>`
            }
          </div>
          <div class="product-body">
            <span class="product-meta-line">${esc(meta)}</span>
            <h3 class="product-title">${esc(item.nft_name)}</h3>
            <div class="product-price-row">
              <strong class="product-price tabular">${formatUzs(item.price_per_day_uzs)}/kun</strong>
              <span class="product-subprice tabular">${item.min_days}–${item.max_days} kun</span>
            </div>
            <span class="field-meta tabular">Min. jami: ${formatUzs(item.min_price_uzs)}</span>
            <button type="button" class="product-action-btn" data-rent-addr="${esc(item.nft_address)}">
              Ijaraga olish
            </button>
          </div>
        </article>
      `;
    })
    .join("");
  grid.querySelectorAll<HTMLElement>("[data-rent-addr]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.rentGifts.find((x) => x.nft_address === btn.dataset.rentAddr);
      if (item) openRentSheet(item);
    });
  });
}

function openRentSheet(item: any): void {
  let selectedDays = Number(item.min_days || 3);
  const minDays = Number(item.min_days || 1);
  const maxDays = Number(item.max_days || 30);

  openSheet(
    "NFT Gift Ijarasi",
    `
      <div class="sheet-hero-preview">
        ${item.preview_url ? `<img src="${esc(item.preview_url)}" alt="${esc(item.nft_name)}">` : `<div class="sheet-emoji-box">🎁</div>`}
        <div class="recipient-info">
          <strong>${esc(item.nft_name)}</strong>
          <span>${esc([item.model, item.backdrop, item.symbol].filter(Boolean).join(" · "))}</span>
          <span class="mono" style="font-size:11px;">${esc(item.nft_address.slice(0, 14))}…${esc(item.nft_address.slice(-6))}</span>
        </div>
      </div>
      <div class="field-block">
        <div class="field-top">
          <span class="field-label">Ijara muddati</span>
          <span class="field-meta tabular">${minDays}–${maxDays} kun</span>
        </div>
        <div class="amount-stepper-row">
          <button type="button" class="stepper-circle" id="rent-days-minus">−</button>
          <div class="amount-display-wrap">
            <strong class="amount-hero-input tabular" id="rent-days-val" style="width:auto;">${selectedDays}</strong>
            <span class="amount-unit" style="font-size:15px;font-weight:700;">kun</span>
          </div>
          <button type="button" class="stepper-circle" id="rent-days-plus">+</button>
        </div>
        <input id="rent-days-slider" class="ios-slider" type="range" min="${minDays}" max="${maxDays}" value="${selectedDays}">
      </div>
      <dl class="summary-list" id="rent-quote-breakdown">
        <div class="summary-row"><dt>Ijara to‘lovi</dt><dd class="tabular">Hisoblanmoqda...</dd></div>
        <div class="summary-row"><dt>TON tarmoq gazi</dt><dd class="tabular">${formatUzs(item.gas_uzs)}</dd></div>
        <div class="summary-row"><dt>Jami narx</dt><dd class="tabular"><strong>${formatUzs(item.min_price_uzs)}</strong></dd></div>
      </dl>
      <button type="button" class="btn-obsidian btn-full" id="sheet-rent-buy">Ijaraga olish</button>
    `
  );

  let quoteTimer: number | null = null;
  async function refreshQuote(): Promise<void> {
    if ($("#rent-days-val")) $("#rent-days-val")!.textContent = String(selectedDays);
    const sld = $<HTMLInputElement>("#rent-days-slider");
    if (sld) sld.value = String(selectedDays);
    try {
      const resp = await apiFetch<any>(
        `/api/v2/rent/quote?nft_address=${encodeURIComponent(item.nft_address)}&days=${selectedDays}`
      );
      const q = resp.result?.quote;
      if (q && $("#rent-quote-breakdown")) {
        $("#rent-quote-breakdown")!.innerHTML = `
          <div class="summary-row"><dt>${q.days} kunlik ijara (${formatUzs(q.daily_uzs)}/kun)</dt><dd class="tabular">${formatUzs(q.rent_uzs)}</dd></div>
          <div class="summary-row"><dt>TON tarmoq gazi (${q.gas_ton} TON)</dt><dd class="tabular">${formatUzs(q.gas_uzs)}</dd></div>
          <div class="summary-row"><dt>Jami to‘lov</dt><dd class="tabular"><strong>${formatUzs(q.cost_uzs)}</strong></dd></div>
        `;
        if ($("#sheet-rent-buy")) {
          $("#sheet-rent-buy")!.textContent = `Ijaraga olish · ${formatUzs(q.cost_uzs)}`;
        }
      }
    } catch {
      // keep optimistic
    }
  }
  function updateDays(next: number): void {
    selectedDays = Math.min(maxDays, Math.max(minDays, Math.trunc(next) || minDays));
    if ($("#rent-days-val")) $("#rent-days-val")!.textContent = String(selectedDays);
    const sld = $<HTMLInputElement>("#rent-days-slider");
    if (sld) sld.value = String(selectedDays);
    if (quoteTimer) window.clearTimeout(quoteTimer);
    quoteTimer = window.setTimeout(refreshQuote, 180);
  }
  $("#rent-days-minus")?.addEventListener("click", () => updateDays(selectedDays - 1));
  $("#rent-days-plus")?.addEventListener("click", () => updateDays(selectedDays + 1));
  $("#rent-days-slider")?.addEventListener("input", (e) =>
    updateDays(Number((e.target as HTMLInputElement).value))
  );
  refreshQuote();

  $("#sheet-rent-buy")?.addEventListener("click", async () => {
    const btn = $<HTMLButtonElement>("#sheet-rent-buy");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Tranzaksiya yuborilmoqda...";
    }
    try {
      const resp = await apiFetch<any>("/api/v2/rent/buy", {
        method: "POST",
        body: JSON.stringify({
          nft_address: item.nft_address,
          days: selectedDays,
          idempotency_key: makeIdempotencyKey("rent"),
        }),
      });
      closeSheet();
      showToast(`${item.nft_name} (${selectedDays} kun) ijaraga olindi!`);
      if (typeof resp.result?.balance_uzs !== "undefined") {
        state.apiBalance = { ...(state.apiBalance || {}), balance_uzs: resp.result.balance_uzs };
        renderTopBalance();
      }
      loadMyRentals();
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) btn.disabled = false;
      refreshQuote();
    }
  });
}

async function loadMyRentals(): Promise<void> {
  if (!isApilarimConfigured()) {
    renderMyRentals();
    return;
  }
  try {
    const [rentRes, tgRes] = await Promise.all([
      apiFetch<any>("/api/v2/rent/my"),
      apiFetch<any>("/api/v2/rent/tg/status").catch(() => ({ ok: false })),
    ]);
    state.myRentals = rentRes.result?.items || [];
    if (tgRes.ok && tgRes.result) {
      state.tgStatus = tgRes.result;
    }
    if ($("#rent-my-count")) $("#rent-my-count")!.textContent = String(state.myRentals.length);
    if ($("#cabinet-active-rentals")) {
      $("#cabinet-active-rentals")!.textContent = String(
        state.myRentals.length + Number(state.local?.user?.active_rentals || 0)
      );
    }
    renderMyRentals();
  } catch {
    renderMyRentals();
  }
}

function renderMyRentals(): void {
  const listEl = $("#rent-my-list");
  const tgActions = $("#tg-connect-actions");
  if (tgActions) {
    const st = state.tgStatus || {};
    if (st.connected || st.status === "confirmed") {
      tgActions.innerHTML = `
        <span class="order-status-text">Telegram ulangan</span>
        <button type="button" class="btn-glass btn-sm" id="btn-tg-disconnect">Uzish</button>
      `;
      $("#btn-tg-disconnect")?.addEventListener("click", async () => {
        await apiFetch("/api/v2/rent/tg/disconnect", {
          method: "POST",
          body: JSON.stringify({}),
        });
        state.tgStatus = { connected: false };
        renderMyRentals();
        showToast("Telegram profil sessiyasi uzildi.");
      });
    } else {
      tgActions.innerHTML = `<button type="button" class="btn-obsidian" id="btn-tg-connect">Telegram ulash</button>`;
      $("#btn-tg-connect")?.addEventListener("click", handleTgConnect);
    }
  }
  if (!listEl) return;
  if (!state.myRentals.length) {
    listEl.innerHTML = `<div class="glass-card empty-state">Hozircha faol NFT Gift ijaralaringiz yo‘q.</div>`;
    return;
  }
  listEl.innerHTML = state.myRentals
    .map((r) => {
      const remHours = Math.max(0, Math.round(Number(r.remaining_hours || 0)));
      const remDays = Math.floor(remHours / 24);
      const remRestHours = remHours % 24;
      return `
        <div class="glass-card rental-row-card">
          <div class="rental-row-main">
            ${r.preview_url ? `<img class="rental-thumb" src="${esc(r.preview_url)}" alt="">` : ""}
            <div class="rental-meta">
              <strong>${esc(r.nft_name)}</strong>
              <span class="tabular">Qolgan vaqt: ${remDays} kun ${remRestHours} soat · Tugashi: ${esc(r.end_date || "")}</span>
              <span class="field-meta tabular">Xarajat: ${formatUzs(r.cost_uzs)} · +1 kun: ${formatUzs(r.extend_daily_uzs)}</span>
            </div>
          </div>
          <div class="rental-row-actions">
            <button type="button" class="btn-glass btn-sm" data-display-nft="${esc(r.nft_address)}">Profilga chiqarish</button>
            <button type="button" class="btn-obsidian btn-sm" data-extend-nft="${esc(r.nft_address)}" data-extend-max="${Number(r.extend_max_days || 30)}">+ Uzaytirish</button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll<HTMLElement>("[data-display-nft]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      (btn as HTMLButtonElement).disabled = true;
      try {
        await apiFetch("/api/v2/rent/tg/display", {
          method: "POST",
          body: JSON.stringify({ nft_address: btn.dataset.displayNft }),
        });
        showToast("NFT Gift Telegram profilingizga chiqarildi!");
      } catch (err) {
        showToast((err as Error).message, true);
      } finally {
        (btn as HTMLButtonElement).disabled = false;
      }
    });
  });
  listEl.querySelectorAll<HTMLElement>("[data-extend-nft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.myRentals.find((x) => x.nft_address === btn.dataset.extendNft);
      if (item) openExtendSheet(item);
    });
  });
}

async function handleTgConnect(): Promise<void> {
  if (!isApilarimConfigured()) {
    showToast("Avtomatik Telegram ulash uchun APILARIM_API_KEY kerak.", true);
    return;
  }
  try {
    const resp = await apiFetch<any>("/api/v2/rent/tg/connect", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const link = resp.result?.link || resp.result?.auth_url || resp.result?.url || "";
    if (link) {
      openSheet(
        "Telegram Profilni Ulash",
        `
          <p class="card-sub">Quyidagi havola orqali Telegram hisobingizni tasdiqlang. Tasdiqlangach oyna avtomatik yangilanadi.</p>
          <a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="btn-obsidian btn-full" style="text-decoration:none;">
            Telegram’da tasdiqlash
          </a>
          <p class="field-meta" id="tg-poll-status" style="text-align:center;">Tasdiqlash kutilmoqda...</p>
        `
      );
      if (state.tgPollTimer) window.clearInterval(state.tgPollTimer);
      state.tgPollTimer = window.setInterval(async () => {
        try {
          const st = await apiFetch<any>("/api/v2/rent/tg/status");
          if (st.result?.connected || st.result?.status === "confirmed") {
            if (state.tgPollTimer) window.clearInterval(state.tgPollTimer);
            state.tgStatus = st.result;
            closeSheet();
            renderMyRentals();
            showToast("Telegram profil muvaffaqiyatli ulandi!");
          }
        } catch {
          // keep polling
        }
      }, 3000);
    } else {
      showToast("Ulanish havolasi olinmadi.", true);
    }
  } catch (err) {
    showToast((err as Error).message, true);
  }
}

function openExtendSheet(rental: any): void {
  const days = 3;
  const maxDays = Math.max(1, Number(rental.extend_max_days || 30));
  openSheet(
    "Ijarani uzaytirish",
    `
      <div class="sheet-hero-preview">
        ${rental.preview_url ? `<img src="${esc(rental.preview_url)}" alt="">` : `<div class="sheet-emoji-box">🎁</div>`}
        <div class="recipient-info">
          <strong>${esc(rental.nft_name)}</strong>
          <span class="tabular">1 kunlik qo‘shimcha: ${formatUzs(rental.extend_daily_uzs)} + gaz ${formatUzs(rental.extend_gas_uzs)}</span>
        </div>
      </div>
      <div class="field-block">
        <label for="extend-days-input" class="field-label">Necha kunga uzaytirasiz? (1–${maxDays} kun)</label>
        <div class="glass-input-wrap">
          <input id="extend-days-input" class="glass-input tabular" type="number" min="1" max="${maxDays}" value="${days}">
        </div>
      </div>
      <button type="button" class="btn-obsidian btn-full" id="sheet-extend-submit">Uzaytirishni tasdiqlash</button>
    `
  );
  $("#sheet-extend-submit")?.addEventListener("click", async () => {
    const btn = $<HTMLButtonElement>("#sheet-extend-submit");
    const d = Number($<HTMLInputElement>("#extend-days-input")?.value);
    if (!Number.isInteger(d) || d < 1 || d > maxDays) {
      showToast(`Kunlar soni 1 dan ${maxDays} gacha bo‘lishi kerak.`, true);
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Uzaytirilmoqda...";
    }
    try {
      await apiFetch("/api/v2/rent/extend", {
        method: "POST",
        body: JSON.stringify({
          nft_address: rental.nft_address,
          days: d,
          idempotency_key: makeIdempotencyKey("rext"),
        }),
      });
      closeSheet();
      showToast(`${rental.nft_name} yana ${d} kunga uzaytirildi!`);
      loadMyRentals();
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Uzaytirishni tasdiqlash";
      }
    }
  });
}

// Manual Store Inventory Rent (fstars v1)
function renderManualRentPane(): void {
  const pendingBox = $("#manual-pending-rental-box");
  const listEl = $("#manual-nfts-list");
  if (!listEl || !pendingBox) return;

  const pr = state.local?.pending_rental;
  if (pr) {
    let bodyHtml = "";
    if (pr.status === "awaiting_payment") {
      bodyHtml = `
        <div class="sheet-box" style="margin-top:10px;">
          <div class="field-meta">Hamyon: <span class="mono">${esc(pr.wallet_address)}</span></div>
          <div class="field-meta">Izoh (Memo): <strong class="mono">${esc(pr.rental_uid)}</strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <a href="${esc(pr.ton_url)}" target="_blank" rel="noopener noreferrer" class="btn-obsidian btn-sm" style="text-decoration:none;">Tonkeeper’da to‘lash</a>
            <button type="button" class="btn-glass btn-sm" id="btn-manual-verify-ton">Avto tekshirish</button>
            <button type="button" class="btn-sm-danger" id="btn-manual-cancel-rent">Bekor qilish</button>
          </div>
          <div class="glass-file-row">
            <input id="manual-tx-input" class="glass-input" type="text" placeholder="TX hash yoki tonviewer.com havolasi" style="flex:1;min-width:180px;">
            <button type="button" class="btn-sm-obsidian" id="btn-manual-submit-tx">TX yuborish</button>
          </div>
        </div>
      `;
    } else if (pr.status === "awaiting_account_link") {
      bodyHtml = `
        <div class="sheet-box" style="margin-top:10px;">
          <label class="field-label" for="manual-tc-input">Fragment ulash uchun <code>tc://</code> havolasini kiriting</label>
          <div class="glass-file-row">
            <input id="manual-tc-input" class="glass-input mono" type="text" placeholder="tc://?v=2&..." style="flex:1;">
            <button type="button" class="btn-sm-obsidian" id="btn-manual-submit-tc">Yuborish</button>
          </div>
        </div>
      `;
    }
    pendingBox.innerHTML = `
      <div class="glass-card">
        <div class="sheet-box-head">
          <div>
            <strong>Jarayondagi ijara: ${esc(pr.nft_title)}</strong>
            <div class="field-meta mono">${esc(pr.rental_uid)} · ${esc(pr.status_label)}</div>
          </div>
          <strong class="tabular">${esc(pr.amount_ton)} TON · ${pr.duration_days} kun</strong>
        </div>
        ${bodyHtml}
      </div>
    `;
    $("#btn-manual-verify-ton")?.addEventListener("click", async () => {
      try {
        const res = await apiFetch<any>(`/api/rentals/${pr.id}/verify-ton`, { method: "POST" });
        if (res.verified) {
          showToast("TON to‘lovi topildi!");
          await refreshBalance();
          renderManualRentPane();
        }
      } catch (err) {
        showToast((err as Error).message, true);
      }
    });
    $("#btn-manual-cancel-rent")?.addEventListener("click", async () => {
      try {
        await apiFetch(`/api/rentals/${pr.id}/cancel`, { method: "POST" });
        showToast("Ijara bekor qilindi.");
        await refreshBalance();
        renderManualRentPane();
      } catch (err) {
        showToast((err as Error).message, true);
      }
    });
    $("#btn-manual-submit-tx")?.addEventListener("click", async () => {
      const tx = String($<HTMLInputElement>("#manual-tx-input")?.value || "").trim();
      try {
        await apiFetch(`/api/rentals/${pr.id}/submit-tx`, {
          method: "POST",
          body: JSON.stringify({ payment_tx: tx }),
        });
        showToast("Tranzaksiya adminga yuborildi!");
        await refreshBalance();
        renderManualRentPane();
      } catch (err) {
        showToast((err as Error).message, true);
      }
    });
    $("#btn-manual-submit-tc")?.addEventListener("click", async () => {
      const link = String($<HTMLInputElement>("#manual-tc-input")?.value || "").trim();
      try {
        await apiFetch(`/api/rentals/${pr.id}/account-link`, {
          method: "POST",
          body: JSON.stringify({ account_link: link }),
        });
        showToast("tc:// havolasi adminga yuborildi!");
        await refreshBalance();
        renderManualRentPane();
      } catch (err) {
        showToast((err as Error).message, true);
      }
    });
  } else {
    pendingBox.innerHTML = "";
  }

  const nfts = state.local?.rent_nfts || [];
  if (!nfts.length) {
    listEl.innerHTML = `<div class="glass-card empty-state">Hozircha do‘kon inventarida bo‘sh NFT’lar yo‘q.</div>`;
    return;
  }
  if (!state.selectedManualNftId || !nfts.some((n: any) => n.id === state.selectedManualNftId)) {
    state.selectedManualNftId = nfts[0].id;
  }

  listEl.innerHTML = nfts
    .map((n: any) => {
      const selected = n.id === state.selectedManualNftId;
      return `
        <button type="button" class="premium-tier-card${selected ? " is-selected" : ""}" data-manual-nft="${n.id}" style="text-align:left;">
          <div class="tier-header">
            <strong class="tier-duration">${esc(n.title)}</strong>
            <span class="tabular"><strong>${esc(n.daily_price_ton)} TON/kun</strong></span>
          </div>
          <div class="field-meta mono">${esc(n.nft_address.slice(0, 14))}…${esc(n.nft_address.slice(-8))} · ≈ ${formatUzs(n.daily_price_uzs)}</div>
        </button>
      `;
    })
    .join("");

  const selNft = nfts.find((n: any) => n.id === state.selectedManualNftId) || nfts[0];
  const days = Math.max(1, Number($<HTMLInputElement>("#manual-rent-days")?.value || 3));
  if (selNft) {
    if ($("#manual-rent-selected-title")) $("#manual-rent-selected-title")!.textContent = selNft.title;
    const totalTon = (Number(selNft.daily_price_ton) * days).toFixed(4).replace(/\.?0+$/, "");
    if ($("#manual-rent-total-ton")) $("#manual-rent-total-ton")!.textContent = `${totalTon} TON`;
  }
  const createBtn = $<HTMLButtonElement>("#btn-manual-rent-create");
  if (createBtn) createBtn.disabled = Boolean(pr);

  listEl.querySelectorAll<HTMLElement>("[data-manual-nft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedManualNftId = Number(btn.dataset.manualNft);
      renderManualRentPane();
    });
  });
}

// ----- SECTION 5: NFT GIFT SOTUV -----
async function loadNftMarketplace(reset = true): Promise<void> {
  const grid = $("#nft-gifts-grid");
  if (!reset && (state.nftLoadingMore || !state.nftCursor)) return;
  if (reset) {
    state.nftCursor = "";
    state.nftTotal = 0;
    state.nftGifts = [];
    if (grid) {
      grid.innerHTML = Array.from({ length: 9 }, () => `<div class="skeleton-card"></div>`).join("");
    }
    updateScrollSentinel("nft", { loading: false, hasMore: false, count: 0 });
  } else {
    updateScrollSentinel("nft", {
      loading: true,
      hasMore: true,
      count: state.nftGifts.length,
      total: state.nftTotal,
    });
  }
  const params = new URLSearchParams({ sort_by: state.nftSort, limit: "24" });
  if (state.nftCollectionAddress) params.set("collection_address", state.nftCollectionAddress);
  if (state.nftCollectionSlug) params.set("collection_slug", state.nftCollectionSlug);
  if (state.nftSearch) params.set("search", state.nftSearch);
  if (!reset && state.nftCursor) params.set("cursor", state.nftCursor);

  state.nftLoadingMore = true;
  try {
    const data = await apiFetch<any>(`/api/v2/nft/gifts?${params.toString()}`);
    const items = data.result?.items || [];
    state.nftCursor = data.result?.cursor || "";
    if (typeof data.result?.total === "number") {
      state.nftTotal = data.result.total;
    }
    state.nftGifts = reset ? items : [...state.nftGifts, ...items];
    state.nftSource = data.source || state.nftSource;
    state.nftPaidPlanRequired = Boolean(data.paid_plan_required);
    state.nftNotice = data.notice || state.nftNotice;
    state.nftLoaded = true;
    if (reset) {
      if (Array.isArray(data.collections) && data.collections.length) {
        state.nftCollections = data.collections;
      }
      renderNftNotice();
      renderNftCollectionsStrip();
      renderNftAllCollections();
    }
    renderNftGiftsGrid();
    updateScrollSentinel("nft", {
      loading: false,
      hasMore: Boolean(state.nftCursor),
      count: state.nftGifts.length,
      total: state.nftTotal,
    });
    requestAnimationFrame(() => maybeAutoFetchVisibleSentinel($("#nft-scroll-sentinel")));
  } catch (err) {
    if (reset) {
      if (grid) {
        grid.innerHTML = `<div class="glass-card empty-state">${esc((err as Error).message)}</div>`;
      }
      updateScrollSentinel("nft", { loading: false, hasMore: false, count: 0 });
    } else {
      showToast((err as Error).message, true);
    }
  } finally {
    state.nftLoadingMore = false;
  }
}

function renderNftNotice(): void {
  const banner = $("#nft-provider-notice");
  if (!banner) return;
  if (state.nftPaidPlanRequired) {
    banner.hidden = false;
    $("#nft-notice-title")!.textContent = "Jonli Fragment katalogi + NFT bozori";
    $("#nft-notice-desc")!.textContent =
      "ApilarimBot Marketapp Paid tarifi ulanganda to‘g‘ridan-to‘g‘ri onchain sotuvlar faollashadi; hozir jonli Fragment bozor narxlari ko‘rsatilmoqda.";
  } else {
    banner.hidden = true;
  }
}

function renderNftCollectionsStrip(): void {
  const strip = $("#nft-collections-strip");
  if (!strip) return;
  const allBtn = `
    <button type="button" class="collection-chip${state.nftCollectionAddress === "" ? " is-active" : ""}" data-nft-col="" data-nft-slug="">
      <div class="collection-chip-copy">
        <strong>Barcha kolleksiyalar</strong>
        <span>${formatNum(state.nftCollections.length)} ta</span>
      </div>
    </button>
  `;
  const chips = state.nftCollections.slice(0, 40).map((c) => {
    const slug = String(c.name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace(/s$/, "");
    const active = state.nftCollectionAddress === c.address;
    return `
      <button type="button" class="collection-chip${active ? " is-active" : ""}" data-nft-col="${esc(c.address)}" data-nft-slug="${esc(slug)}">
        ${c.preview_url ? `<img src="${esc(c.preview_url)}" alt="" loading="lazy">` : ""}
        <div class="collection-chip-copy">
          <strong>${esc(c.name)}</strong>
          <span class="tabular">Floor: ${formatUzs(c.floor_uzs)} · ${formatNum(c.on_sale_onchain)} ta</span>
        </div>
      </button>
    `;
  });
  strip.innerHTML = allBtn + chips.join("");
  strip.querySelectorAll<HTMLElement>("[data-nft-col]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.nftCollectionAddress = btn.dataset.nftCol || "";
      state.nftCollectionSlug = btn.dataset.nftSlug || "";
      loadNftMarketplace();
    });
  });
}

function renderNftGiftsGrid(): void {
  const grid = $("#nft-gifts-grid");
  if (!grid) return;
  if (!state.nftGifts.length) {
    grid.innerHTML = `<div class="glass-card empty-state">Bu filtr bo‘yicha sotuvdagi NFT giftlar topilmadi.</div>`;
    return;
  }
  grid.innerHTML = state.nftGifts
    .map((item, idx) => {
      const title = item.nft_name || item.title || "NFT Gift";
      const priceUzs = item.price_uzs || item.cost_uzs || 0;
      const priceTon = item.price_ton || 0;
      const meta = item.collection || item.model || "Collectible NFT";
      return `
        <article class="product-card">
          <div class="product-media">
            ${
              item.preview_url
                ? `<img src="${esc(item.preview_url)}" alt="${esc(title)}" loading="lazy">`
                : `<div class="gift-emoji-stage">💎</div>`
            }
          </div>
          <div class="product-body">
            <span class="product-meta-line">${esc(meta)}</span>
            <h3 class="product-title">${esc(title)}</h3>
            <div class="product-price-row">
              <strong class="product-price tabular">${formatUzs(priceUzs)}</strong>
              ${priceTon ? `<span class="product-subprice tabular">${priceTon} TON</span>` : ""}
            </div>
            <button type="button" class="product-action-btn" data-nft-idx="${idx}">
              Sotib olish
            </button>
          </div>
        </article>
      `;
    })
    .join("");
  grid.querySelectorAll<HTMLElement>("[data-nft-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.nftGifts[Number(btn.dataset.nftIdx)];
      if (item) openNftBuySheet(item);
    });
  });
}

function renderNftAllCollections(): void {
  const grid = $("#nft-collections-all-grid");
  if (!grid) return;
  const q = state.nftColSearch.toLowerCase().trim();
  const list = state.nftCollections.filter(
    (c) => !q || String(c.name || "").toLowerCase().includes(q)
  );
  if (state.nftColSort === "floor_asc") {
    list.sort((a, b) => Number(a.floor_uzs || 0) - Number(b.floor_uzs || 0));
  } else if (state.nftColSort === "floor_desc") {
    list.sort((a, b) => Number(b.floor_uzs || 0) - Number(a.floor_uzs || 0));
  } else {
    list.sort((a, b) => Number(b.on_sale_onchain || 0) - Number(a.on_sale_onchain || 0));
  }
  if (!list.length) {
    grid.innerHTML = `<div class="glass-card empty-state">Kolleksiya topilmadi.</div>`;
    return;
  }
  grid.innerHTML = list
    .map(
      (c) => `
      <article class="product-card">
        <div class="product-media">
          ${c.preview_url ? `<img src="${esc(c.preview_url)}" alt="${esc(c.name)}" loading="lazy">` : `<div class="gift-emoji-stage">💎</div>`}
        </div>
        <div class="product-body">
          <span class="product-meta-line tabular">${formatNum(c.on_sale_onchain)} sotuvda · ${formatNum(c.for_rent)} ijara</span>
          <h3 class="product-title">${esc(c.name)}</h3>
          <div class="product-price-row">
            <strong class="product-price tabular">${formatUzs(c.floor_uzs)}</strong>
            <span class="product-subprice tabular">${c.floor_ton} TON</span>
          </div>
          <button type="button" class="product-action-btn" data-jump-rent="${esc(c.address)}">
            Ijara katalogida ko‘rish
          </button>
        </div>
      </article>
    `
    )
    .join("");
  grid.querySelectorAll<HTMLElement>("[data-jump-rent]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.rentCollectionAddress = btn.dataset.jumpRent || "";
      switchView("rent");
      renderRentCollectionsStrip();
      await loadRentAttributes(state.rentCollectionAddress);
      loadRentGifts(true);
    });
  });
}

function openNftBuySheet(item: any = null): void {
  const title = item?.nft_name || "NFT Gift sotib olish";
  const presetAddr = item?.nft_address || "";
  const priceLabel = item?.price_uzs ? formatUzs(item.price_uzs) : "Jonli API narxi";
  openSheet(
    title,
    `
      ${
        item
          ? `<div class="sheet-hero-preview">
               ${item.preview_url ? `<img src="${esc(item.preview_url)}" alt="">` : `<div class="sheet-emoji-box">💎</div>`}
               <div class="recipient-info">
                 <strong>${esc(title)}</strong>
                 <span class="tabular">${esc(priceLabel)}${item.price_ton ? ` · ${item.price_ton} TON` : ""}</span>
               </div>
             </div>`
          : ""
      }
      <div class="field-block">
        <label for="sheet-nft-addr" class="field-label">NFT TON manzili (nft_address)</label>
        <div class="glass-input-wrap">
          <input id="sheet-nft-addr" class="glass-input mono" type="text" value="${esc(presetAddr)}" placeholder="EQ...">
        </div>
        ${item?.fragment_url ? `<a href="${esc(item.fragment_url)}" target="_blank" rel="noopener noreferrer" class="text-action-btn" style="padding-left:0;">Fragment sahifasida ko‘rish →</a>` : ""}
      </div>
      <div class="field-block">
        <label for="sheet-nft-wallet" class="field-label">Qabul qiluvchi TON hamyoni (UQ... / EQ...)</label>
        <div class="glass-input-wrap">
          <input id="sheet-nft-wallet" class="glass-input mono" type="text" placeholder="UQ... yoki @username pastda">
        </div>
      </div>
      <div class="field-block">
        <label for="sheet-nft-username" class="field-label">Yoki Telegram @username (ixtiyoriy)</label>
        <div class="glass-input-wrap">
          <span class="input-prefix">@</span>
          <input id="sheet-nft-username" class="glass-input" type="text" placeholder="username">
        </div>
      </div>
      <button type="button" class="btn-obsidian btn-full" id="sheet-nft-submit">Xaridni tasdiqlash</button>
    `
  );
  $("#sheet-nft-submit")?.addEventListener("click", async () => {
    const btn = $<HTMLButtonElement>("#sheet-nft-submit");
    const nftAddress = String($<HTMLInputElement>("#sheet-nft-addr")?.value || "").trim();
    const walletAddress = String($<HTMLInputElement>("#sheet-nft-wallet")?.value || "").trim();
    const username = String($<HTMLInputElement>("#sheet-nft-username")?.value || "")
      .trim()
      .replace(/^@+/, "");
    if (!nftAddress) {
      showToast("NFT manzilini (EQ...) kiriting.", true);
      return;
    }
    if (!walletAddress && !username) {
      showToast("TON hamyon manzili yoki @username kiriting.", true);
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Xarid bajarilmoqda...";
    }
    try {
      await apiFetch("/api/v2/nft/buy", {
        method: "POST",
        body: JSON.stringify({
          nft_address: nftAddress,
          wallet_address: walletAddress,
          username,
          idempotency_key: makeIdempotencyKey("nftbuy"),
        }),
      });
      closeSheet();
      showToast("NFT Gift xaridi muvaffaqiyatli amalga oshirildi!");
      refreshBalance();
    } catch (err) {
      showToast((err as Error).message, true);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Xaridni tasdiqlash";
      }
    }
  });
}

async function loadMyNfts(): Promise<void> {
  const grid = $("#nft-my-grid");
  if (!grid) return;
  if (!isApilarimConfigured()) {
    grid.innerHTML = `<div class="glass-card empty-state" style="grid-column:1/-1;">Sotib olingan NFT giftlar ro‘yxati Apilarim v2 API ulanganda ko‘rsatiladi.</div>`;
    return;
  }
  grid.innerHTML = Array.from({ length: 4 }, () => `<div class="skeleton-card"></div>`).join("");
  try {
    const data = await apiFetch<any>("/api/v2/nft/my");
    state.nftMyItems = data.result?.items || [];
    if (!state.nftMyItems.length) {
      grid.innerHTML = `<div class="glass-card empty-state">Hozircha sotib olingan NFT giftlaringiz yo‘q.</div>`;
      return;
    }
    grid.innerHTML = state.nftMyItems
      .map(
        (n) => `
        <article class="product-card">
          <div class="product-media">
            ${n.preview_url ? `<img src="${esc(n.preview_url)}" alt="">` : `<div class="gift-emoji-stage">💎</div>`}
          </div>
          <div class="product-body">
            <span class="product-meta-line">${esc(n.status || "Muvaffaqiyatli")}</span>
            <h3 class="product-title">${esc(n.nft_name || n.nft_address)}</h3>
            <div class="product-price-row">
              <strong class="product-price tabular">${formatUzs(n.cost_uzs || 0)}</strong>
            </div>
          </div>
        </article>
      `
      )
      .join("");
  } catch (err) {
    grid.innerHTML = `<div class="glass-card empty-state">${esc((err as Error).message)}</div>`;
  }
}

// ----- SECTION 6: KABINET & BUYURTMALAR -----
function renderCabinetProfile(): void {
  const u = state.user || {};
  const name = u.full_name || "Foydalanuvchi";
  const uname = u.username ? `@${u.username}` : `ID ${u.user_id || "—"}`;
  if ($("#profile-fullname")) $("#profile-fullname")!.textContent = name;
  if ($("#profile-username")) $("#profile-username")!.textContent = uname;
  const av = $("#profile-avatar");
  if (av) {
    if (u.photo_url) {
      av.innerHTML = `<img src="${esc(u.photo_url)}" alt="">`;
    } else {
      av.textContent = name[0]?.toUpperCase() || "F";
    }
  }
  if ($("#cabinet-local-balance")) {
    $("#cabinet-local-balance")!.textContent = formatUzs(state.local?.user?.balance || 0);
  }
  const bal = state.apiBalance;
  if ($("#cabinet-api-balance")) {
    $("#cabinet-api-balance")!.textContent = bal ? formatUzs(bal.balance_uzs) : "— so‘m";
  }
  if ($("#cabinet-active-rentals")) {
    $("#cabinet-active-rentals")!.textContent = String(
      Number(state.local?.user?.active_rentals || 0) + state.myRentals.length
    );
  }

  const refCard = $("#cabinet-referral-card");
  if (refCard && state.local?.referral) {
    refCard.hidden = !state.local.referral.enabled;
    if ($("#cabinet-ref-desc")) {
      $("#cabinet-ref-desc")!.textContent =
        state.local.referral.bonus_type === "purchase"
          ? `Do‘stingizning har bir xarididan ${state.local.referral.bonus_amount}% bonus oling.`
          : `Har bir taklif uchun ${formatUzs(state.local.referral.bonus_amount)} bonus oling.`;
    }
    if ($("#cabinet-ref-link")) {
      $("#cabinet-ref-link")!.textContent = state.local.referral.link || "—";
    }
  }
}

function renderBotStatusCard(): void {
  const titleEl = $("#bot-card-title");
  const subEl = $("#bot-card-subtitle");
  const badgeEl = $("#bot-card-badge");
  const actionsEl = $("#bot-card-actions");
  if (!titleEl || !subEl || !badgeEl || !actionsEl) return;

  const bot = state.bot;
  const inTelegram = Boolean(tg?.initData);
  actionsEl.innerHTML = "";
  actionsEl.hidden = true;

  if (bot?.connected && bot.bot_username) {
    titleEl.textContent = bot.bot_name || "FStars Bot";
    subEl.textContent = `@${bot.bot_username}${bot.menu_synced ? " · Menyu tugmasi faol" : ""}`;
    badgeEl.textContent = "Faol";
    if (bot.deep_link && /^https:\/\/t\.me\/[A-Za-z0-9_]+$/i.test(bot.deep_link)) {
      const link = document.createElement("a");
      link.href = bot.deep_link;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "btn-glass btn-sm";
      link.style.textDecoration = "none";
      link.textContent = "Botni ochish";
      link.addEventListener("click", (e) => {
        if (tg?.openTelegramLink) {
          e.preventDefault();
          tg.openTelegramLink(bot.deep_link);
        }
      });
      actionsEl.appendChild(link);
      actionsEl.hidden = false;
    }
  } else if (inTelegram) {
    titleEl.textContent = "Telegram Mini App faol";
    subEl.textContent = "Ilova to‘g‘ridan-to‘g‘ri Telegram ichida ishlamoqda.";
    badgeEl.textContent = "Mini App";
  } else {
    titleEl.textContent = "Telegram Bot ulanishi";
    subEl.textContent =
      "BOT_TOKEN sozlangach /start, menyu tugmasi va xabarnomalar avtomatik faollashadi.";
    badgeEl.textContent = "Tayyor";
  }
}

function renderLeaderboard(): void {
  const el = $("#cabinet-leaderboard-list");
  if (!el) return;
  if (!state.leaderboard.length) {
    el.innerHTML = `<span class="field-meta">Hozircha xaridorlar reytingi shakllanmagan.</span>`;
    return;
  }
  el.innerHTML = state.leaderboard
    .map(
      (row) => `
      <div class="leaderboard-row${row.is_me ? " is-me" : ""}">
        <div>
          <span class="mono field-meta">#${row.rank}</span>
          <strong style="margin-left:6px;">${esc(row.full_name)}</strong>
        </div>
        <span class="mono tabular">${formatUzs(row.total_spent)}</span>
      </div>
    `
    )
    .join("");
}

async function loadOrdersAndCabinet(): Promise<void> {
  renderCabinetProfile();
  renderBotStatusCard();
  const listEl = $("#orders-list");
  if (!listEl) return;
  listEl.innerHTML = `<div class="empty-state">Yuklanmoqda...</div>`;
  try {
    const [localOrdRes, lbRes, v2OrdRes] = await Promise.all([
      apiFetch<any>("/api/orders"),
      apiFetch<any>("/api/leaderboard").catch(() => ({ items: [] })),
      isApilarimConfigured()
        ? apiFetch<any>("/api/v2/orders").catch(() => ({ orders: [] }))
        : Promise.resolve({ orders: [] }),
    ]);

    state.localOrders = localOrdRes.orders || [];
    state.localRentals = localOrdRes.rentals || [];
    state.leaderboard = lbRes.items || [];
    state.orders = v2OrdRes.orders || [];
    renderLeaderboard();
    renderCabinetProfile();

    const totalCount = state.localOrders.length + state.orders.length;
    if ($("#orders-total-count")) {
      $("#orders-total-count")!.textContent = `${totalCount} ta`;
    }

    if (!totalCount) {
      listEl.innerHTML = `<div class="empty-state">Hali buyurtmalar mavjud emas.</div>`;
      return;
    }

    const localHtml = state.localOrders
      .map((o) => {
        const isOk = o.status === "completed";
        const isFail = ["rejected", "api_failed", "cancelled"].includes(o.status);
        return `
          <div class="order-row">
            <div class="order-row-left">
              <strong>${esc(o.item_title)} — ${esc(o.target)}</strong>
              <span class="mono">${esc(o.created_at || "")} · ${esc(o.order_uid)}</span>
            </div>
            <div class="order-row-right">
              <strong class="tabular">${formatUzs(o.amount_uzs)}</strong>
              <span class="order-status-text${isFail ? " is-failed" : ""}">${isOk ? "Bajarildi" : esc(o.status_label)}</span>
              ${
                o.status === "pending"
                  ? `<div class="order-inline-actions">
                       <button type="button" class="text-action-btn" data-pay-local="${esc(o.order_uid)}">To‘lash</button>
                       ${!o.has_receipt ? `<button type="button" class="text-danger-btn" data-cancel-local="${esc(o.order_uid)}">Bekor</button>` : ""}
                     </div>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    const v2Html = state.orders
      .map((o) => {
        const detail =
          o.params?.nft_name ||
          (o.params?.username ? `@${o.params.username}` : "") ||
          o.order_id;
        const isOk = ["success", "done", "completed", "active"].includes(String(o.status));
        return `
          <div class="order-row">
            <div class="order-row-left">
              <strong>API v2: ${esc(o.type || "Buyurtma")} — ${esc(detail)}</strong>
              <span class="mono">${esc(o.created_at || "")} · #${esc(String(o.order_id || "").slice(-8))}</span>
            </div>
            <div class="order-row-right">
              <strong class="tabular">${formatUzs(o.cost_uzs)}</strong>
              <span class="order-status-text${isOk ? "" : " is-failed"}">${isOk ? "Bajarildi" : esc(o.status)}</span>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.innerHTML = localHtml + v2Html;

    listEl.querySelectorAll<HTMLElement>("[data-pay-local]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ord = state.localOrders.find((x) => x.order_uid === btn.dataset.payLocal);
        if (ord) openLocalCheckoutSheet(ord);
      });
    });
    listEl.querySelectorAll<HTMLElement>("[data-cancel-local]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/orders/${btn.dataset.cancelLocal}/cancel`, {
            method: "POST",
          });
          showToast("Buyurtma bekor qilindi.");
          await refreshBalance();
          loadOrdersAndCabinet();
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    });
  } catch (err) {
    listEl.innerHTML = `<div class="empty-state">${esc((err as Error).message)}</div>`;
  }
}

function openTopupSheet(): void {
  openSheet(
    "Hisobni to‘ldirish",
    `
      <div class="field-block">
        <label for="sheet-topup-amt" class="field-label">Summa (so‘m, min 1 000)</label>
        <div class="glass-input-wrap">
          <input id="sheet-topup-amt" class="glass-input tabular" type="number" min="1000" value="50000">
        </div>
      </div>
      <div class="field-block">
        <label for="sheet-topup-method" class="field-label">To‘lov usuli</label>
        <select id="sheet-topup-method" class="glass-select">
          <option value="p2p_card">P2P Karta (Chek yuklash)</option>
          ${state.local?.payment_methods?.ton?.enabled ? `<option value="ton">TON (Tonkeeper)</option>` : ""}
          ${state.local?.payment_methods?.telegram_stars?.enabled ? `<option value="telegram_stars">Telegram Stars (XTR)</option>` : ""}
        </select>
      </div>
      <button type="button" class="btn-obsidian btn-full" id="sheet-topup-submit">To‘lov oynasini ochish</button>
    `
  );
  $("#sheet-topup-submit")?.addEventListener("click", async () => {
    const amt = Number($<HTMLInputElement>("#sheet-topup-amt")?.value || 0);
    const method = $<HTMLSelectElement>("#sheet-topup-method")?.value || "p2p_card";
    try {
      const res = await apiFetch<any>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          order_type: "topup",
          amount_uzs: amt,
          payment_method: method,
        }),
      });
      await refreshBalance();
      openLocalCheckoutSheet(res.order, res.payment);
      if (state.view === "orders") loadOrdersAndCabinet();
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });
}

// ----- SECTION 8: ADMIN KONSOLI -----
async function loadAdminSection(): Promise<void> {
  const body = $("#admin-panel-body");
  if (!body || !state.user?.is_admin) return;
  body.innerHTML = `<div class="glass-card empty-state">Yuklanmoqda...</div>`;

  try {
    if (state.adminTab === "overview") {
      const res = await apiFetch<any>("/api/admin/overview");
      const ov = res.overview || {};
      body.innerHTML = `
        <div class="admin-kpi-grid" style="margin-bottom:16px;">
          <div class="glass-card admin-kpi-card">
            <span>Jami tushum</span>
            <strong class="tabular">${formatUzs(ov.total_revenue || 0)}</strong>
            <span class="field-meta">Bugun: ${formatUzs(ov.today_revenue || 0)}</span>
          </div>
          <div class="glass-card admin-kpi-card">
            <span>Jami buyurtmalar</span>
            <strong class="tabular">${formatNum(ov.total_orders || 0)} ta</strong>
            <span class="field-meta">Bugun: ${formatNum(ov.today_orders || 0)} ta</span>
          </div>
          <div class="glass-card admin-kpi-card">
            <span>Foydalanuvchilar</span>
            <strong class="tabular">${formatNum(ov.users_count || 0)}</strong>
            <span class="field-meta">Mahsulot: ${ov.products_active || 0} / ${ov.products_total || 0}</span>
          </div>
          <div class="glass-card admin-kpi-card">
            <span>NFT Ijara navbati</span>
            <strong class="tabular">${formatNum(ov.pending_rentals || 0)} ta</strong>
            <span class="field-meta">Inventar: ${ov.nfts_total || 0} NFT</span>
          </div>
        </div>
        <div class="glass-card cabinet-sub-card">
          <h2 class="card-heading">Telegram Bot va SQLite Zaxira</h2>
          <div class="field-meta">Bot holati: ${state.bot?.connected ? `@${esc(state.bot.bot_username)} (${esc(state.bot.mode)})` : "Token kiritilmagan"} · Gifter: ${state.local?.integrations?.gifter_configured ? "Faol" : "Sozlanmagan"} · Apilarim v2: ${isApilarimConfigured() ? "Faol" : "Sozlanmagan"}</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn-obsidian btn-sm" id="adm-btn-sync-bot">Telegram Botni Sinxronlash</button>
            <button type="button" class="btn-glass btn-sm" id="adm-btn-backup">SQLite Zaxira (.db)</button>
          </div>
        </div>
      `;
      $("#adm-btn-sync-bot")?.addEventListener("click", async () => {
        try {
          await apiFetch("/api/v2/bot/sync", { method: "POST" });
          showToast("Telegram bot buyruqlari va menyu tugmasi sinxronlandi!");
          loadBootstrap();
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
      $("#adm-btn-backup")?.addEventListener("click", async () => {
        try {
          const headers: Record<string, string> = {};
          if (tg?.initData) headers["X-Telegram-Init-Data"] = String(tg.initData);
          const resp = await fetch("/api/admin/backup", { headers });
          if (!resp.ok) throw new Error("Zaxira yuklab bo‘lmadi.");
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `fstars_backup_${new Date().toISOString().slice(0, 10)}.db`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          showToast("SQLite zaxira nusxasi yuklab olindi!");
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    } else if (state.adminTab === "orders") {
      const qs = state.adminOrderFilter
        ? `?status=${encodeURIComponent(state.adminOrderFilter)}`
        : "";
      const res = await apiFetch<any>(`/api/admin/orders${qs}`);
      const orders = res.orders || [];
      body.innerHTML = `
        <div class="glass-card orders-panel">
          <div class="orders-panel-header">
            <h2 class="card-heading">Buyurtmalar (${orders.length})</h2>
            <select id="adm-order-filter" class="glass-select">
              <option value="">Barchasi</option>
              <option value="pending"${state.adminOrderFilter === "pending" ? " selected" : ""}>pending</option>
              <option value="processing"${state.adminOrderFilter === "processing" ? " selected" : ""}>processing</option>
              <option value="completed"${state.adminOrderFilter === "completed" ? " selected" : ""}>completed</option>
              <option value="rejected"${state.adminOrderFilter === "rejected" ? " selected" : ""}>rejected</option>
            </select>
          </div>
          <div class="orders-list">
            ${
              orders.length
                ? orders
                    .map(
                      (o: any) => `
                <div class="order-row">
                  <div class="order-row-left">
                    <strong>${esc(o.order_uid)} · ${esc(o.item_title)}</strong>
                    <span class="mono">${esc(o.full_name || o.user_id)} · ${esc(o.target)}</span>
                  </div>
                  <div class="order-row-right">
                    <strong class="tabular">${formatUzs(o.amount_uzs)}</strong>
                    <span class="field-meta">${esc(o.status_label)}</span>
                    <div class="admin-row-actions">
                      ${
                        o.status === "pending"
                          ? `<button type="button" class="btn-sm-obsidian" data-adm-ord="${esc(o.order_uid)}" data-act="approve">Tasdiqlash</button>
                             <button type="button" class="btn-sm-danger" data-adm-ord="${esc(o.order_uid)}" data-act="reject">Rad etish</button>`
                          : ""
                      }
                      ${
                        o.status === "processing"
                          ? `<button type="button" class="btn-sm-obsidian" data-adm-ord="${esc(o.order_uid)}" data-act="complete">Yakunlash</button>`
                          : ""
                      }
                    </div>
                  </div>
                </div>`
                    )
                    .join("")
                : `<div class="empty-state">Buyurtmalar topilmadi.</div>`
            }
          </div>
        </div>
      `;
      $("#adm-order-filter")?.addEventListener("change", (e) => {
        state.adminOrderFilter = (e.target as HTMLSelectElement).value;
        loadAdminSection();
      });
      body.querySelectorAll<HTMLElement>("[data-adm-ord]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(
              `/api/admin/orders/${btn.dataset.admOrd}/${btn.dataset.act}`,
              { method: "POST" }
            );
            showToast("Buyurtma yangilandi!");
            loadAdminSection();
            refreshBalance();
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
    } else if (state.adminTab === "products") {
      const res = await apiFetch<any>("/api/admin/products");
      const all = res.products || [];
      const list =
        state.adminProdFilter === "all"
          ? all
          : all.filter((p: any) => p.category === state.adminProdFilter);
      body.innerHTML = `
        <div class="admin-two-col">
          <div class="glass-card orders-panel">
            <div class="orders-panel-header">
              <h2 class="card-heading">Mahsulotlar (${list.length})</h2>
              <select id="adm-prod-filter" class="glass-select">
                <option value="all"${state.adminProdFilter === "all" ? " selected" : ""}>Hammasi</option>
                <option value="smm"${state.adminProdFilter === "smm" ? " selected" : ""}>SMM</option>
                <option value="gift"${state.adminProdFilter === "gift" ? " selected" : ""}>Gift</option>
                <option value="premium"${state.adminProdFilter === "premium" ? " selected" : ""}>Premium</option>
                <option value="stars"${state.adminProdFilter === "stars" ? " selected" : ""}>Stars</option>
              </select>
            </div>
            <div class="orders-list">
              ${list
                .map(
                  (p: any) => `
                <div class="order-row">
                  <div class="order-row-left">
                    <strong>${esc(p.title)}</strong>
                    <span class="mono">${esc(p.category)} · #${p.id}${p.api_code ? ` · ${esc(p.api_code)}` : ""}</span>
                  </div>
                  <div class="admin-row-actions">
                    <input type="number" class="glass-input tabular" data-prod-price-input="${p.id}" value="${p.price_uzs}" style="width:105px;padding:6px 10px;border:1px solid var(--border-hairline);border-radius:10px;background:var(--glass-well);">
                    <button type="button" class="btn-glass btn-sm" data-prod-save="${p.id}">Saqlash</button>
                    <button type="button" class="${p.is_active ? "btn-sm-obsidian" : "btn-sm-danger"}" data-prod-toggle="${p.id}">${p.is_active ? "Faol" : "O‘chiq"}</button>
                  </div>
                </div>`
                )
                .join("")}
            </div>
          </div>
          <div class="glass-card cabinet-sub-card">
            <h2 class="card-heading">Yangi mahsulot</h2>
            <select id="adm-new-cat" class="glass-select">
              <option value="smm">SMM va Kanal</option>
              <option value="gift">Gift</option>
              <option value="premium">Telegram Premium</option>
              <option value="stars">Stars</option>
            </select>
            <input id="adm-new-title" class="glass-input" placeholder="Nomi" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <input id="adm-new-price" type="number" class="glass-input tabular" value="15000" placeholder="Narxi (so‘m)" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <input id="adm-new-code" class="glass-input mono" placeholder="API kodi (ixtiyoriy)" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <button type="button" class="btn-obsidian btn-full" id="adm-btn-add-prod">Katalogga qo‘shish</button>
          </div>
        </div>
      `;
      $("#adm-prod-filter")?.addEventListener("change", (e) => {
        state.adminProdFilter = (e.target as HTMLSelectElement).value;
        loadAdminSection();
      });
      body.querySelectorAll<HTMLElement>("[data-prod-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.prodSave;
          const inp = $<HTMLInputElement>(`[data-prod-price-input="${id}"]`);
          try {
            await apiFetch(`/api/admin/products/${id}/price`, {
              method: "POST",
              body: JSON.stringify({ price_uzs: Number(inp?.value || 0) }),
            });
            showToast("Narx saqlandi.");
            refreshBalance();
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
      body.querySelectorAll<HTMLElement>("[data-prod-toggle]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/admin/products/${btn.dataset.prodToggle}/toggle`, {
              method: "POST",
            });
            loadAdminSection();
            refreshBalance();
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
      $("#adm-btn-add-prod")?.addEventListener("click", async () => {
        try {
          await apiFetch("/api/admin/products", {
            method: "POST",
            body: JSON.stringify({
              category: $<HTMLSelectElement>("#adm-new-cat")?.value,
              title: $<HTMLInputElement>("#adm-new-title")?.value.trim(),
              price_uzs: Number($<HTMLInputElement>("#adm-new-price")?.value || 0),
              api_code: $<HTMLInputElement>("#adm-new-code")?.value.trim() || null,
            }),
          });
          showToast("Mahsulot qo‘shildi!");
          loadAdminSection();
          refreshBalance();
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    } else if (state.adminTab === "rentals") {
      const [rRes, nRes] = await Promise.all([
        apiFetch<any>("/api/admin/rentals"),
        apiFetch<any>("/api/admin/nfts"),
      ]);
      const rentals = rRes.rentals || [];
      const nfts = nRes.nfts || [];
      body.innerHTML = `
        <div class="glass-card orders-panel" style="margin-bottom:16px;">
          <h2 class="card-heading">Moderatsiyadagi Ijaralar (${rentals.length})</h2>
          <div class="orders-list">
            ${
              rentals.length
                ? rentals
                    .map(
                      (r: any) => `
              <div class="order-row">
                <div class="order-row-left">
                  <strong>${esc(r.nft_title)} (${r.duration_days} kun · ${r.amount_ton} TON)</strong>
                  <span class="mono">${esc(r.rental_uid)} · ${esc(r.status_label)}</span>
                </div>
                <div class="admin-row-actions">
                  ${r.status === "awaiting_review" ? `<button type="button" class="btn-sm-obsidian" data-adm-rent="${r.id}" data-act="approve">TX Tasdiqlash</button>` : ""}
                  ${r.status === "install_pending" ? `<button type="button" class="btn-sm-obsidian" data-adm-rent="${r.id}" data-act="activate">Faollashtirish</button>` : ""}
                  ${r.status === "removal_pending" ? `<button type="button" class="btn-sm-obsidian" data-adm-rent="${r.id}" data-act="remove_done">Yakunlash</button>` : ""}
                </div>
              </div>`
                    )
                    .join("")
                : `<div class="empty-state">Moderatsiya kutayotgan ijaralar yo‘q.</div>`
            }
          </div>
        </div>
        <div class="admin-two-col">
          <div class="glass-card orders-panel">
            <h2 class="card-heading">NFT Inventar (${nfts.length})</h2>
            <div class="orders-list">
              ${nfts
                .map(
                  (n: any) => `
                <div class="order-row">
                  <div class="order-row-left">
                    <strong>${esc(n.title)}</strong>
                    <span class="mono">${esc(n.nft_address.slice(0, 12))}… · ${n.busy ? "Band" : "Bo‘sh"}</span>
                  </div>
                  <div class="admin-row-actions">
                    <span class="mono tabular">${esc(n.daily_price_ton)} TON/kun</span>
                    <button type="button" class="${n.is_active ? "btn-sm-obsidian" : "btn-sm-danger"}" data-adm-nft-tog="${n.id}">${n.is_active ? "Faol" : "O‘chiq"}</button>
                  </div>
                </div>`
                )
                .join("")}
            </div>
          </div>
          <div class="glass-card cabinet-sub-card">
            <h2 class="card-heading">Yangi NFT qo‘shish</h2>
            <input id="adm-nft-title" class="glass-input" placeholder="NFT nomi" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <input id="adm-nft-addr" class="glass-input mono" placeholder="TON manzil (EQ...)" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <input id="adm-nft-price" class="glass-input tabular" value="0.5" placeholder="Kunlik narx TON" style="padding:10px 12px;border:1px solid var(--border-hairline);border-radius:12px;background:var(--glass-well);">
            <button type="button" class="btn-obsidian btn-full" id="adm-btn-add-nft">Inventarga qo‘shish</button>
          </div>
        </div>
      `;
      body.querySelectorAll<HTMLElement>("[data-adm-rent]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/admin/rentals/${btn.dataset.admRent}/${btn.dataset.act}`, {
              method: "POST",
            });
            showToast("Ijara yangilandi!");
            loadAdminSection();
            refreshBalance();
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
      body.querySelectorAll<HTMLElement>("[data-adm-nft-tog]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await apiFetch(`/api/admin/nfts/${btn.dataset.admNftTog}/toggle`, { method: "POST" });
          loadAdminSection();
          refreshBalance();
        });
      });
      $("#adm-btn-add-nft")?.addEventListener("click", async () => {
        try {
          await apiFetch("/api/admin/nfts", {
            method: "POST",
            body: JSON.stringify({
              title: $<HTMLInputElement>("#adm-nft-title")?.value.trim(),
              nft_address: $<HTMLInputElement>("#adm-nft-addr")?.value.trim(),
              daily_price_ton: $<HTMLInputElement>("#adm-nft-price")?.value.trim(),
            }),
          });
          showToast("NFT inventarga qo‘shildi!");
          loadAdminSection();
          refreshBalance();
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    } else if (state.adminTab === "cms") {
      const res = await apiFetch<any>("/api/admin/texts");
      const texts = res.texts || [];
      body.innerHTML = `
        <div class="admin-cms-grid">
          ${texts
            .map(
              (t: any) => `
            <div class="glass-card cabinet-sub-card">
              <div class="sheet-box-head">
                <strong>${esc(t.label)}</strong>
                <span class="field-meta mono">${esc(t.key)}</span>
              </div>
              <textarea class="glass-textarea" data-cms-val="${esc(t.key)}">${esc(t.value)}</textarea>
              <div class="admin-row-actions">
                <button type="button" class="btn-glass btn-sm" data-cms-reset="${esc(t.key)}">Asliga</button>
                <button type="button" class="btn-sm-obsidian" data-cms-save="${esc(t.key)}">Saqlash</button>
              </div>
            </div>`
            )
            .join("")}
        </div>
      `;
      body.querySelectorAll<HTMLElement>("[data-cms-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const key = btn.dataset.cmsSave!;
          const ta = $<HTMLTextAreaElement>(`[data-cms-val="${key}"]`);
          try {
            await apiFetch(`/api/admin/texts/${encodeURIComponent(key)}`, {
              method: "POST",
              body: JSON.stringify({ value: ta?.value || "" }),
            });
            showToast("Matn saqlandi!");
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
      body.querySelectorAll<HTMLElement>("[data-cms-reset]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const key = btn.dataset.cmsReset!;
          await apiFetch(`/api/admin/texts/${encodeURIComponent(key)}/reset`, {
            method: "POST",
          });
          showToast("Asl holatiga qaytarildi!");
          loadAdminSection();
        });
      });
    } else if (state.adminTab === "settings") {
      const res = await apiFetch<any>("/api/admin/settings");
      const s = res.settings || {};
      const fields = [
        ["card_number", "Karta raqami"],
        ["card_holder", "Karta egasi"],
        ["ton_wallet", "TON hamyon"],
        ["rent_ton_wallet", "Ijara TON hamyon"],
        ["support_username", "Support @username"],
        ["post_star_price_uzs", "Post Star narxi (so‘m)"],
        ["min_post_stars", "Min Post Stars"],
        ["stars_uzs_rate", "1 XTR kursi (so‘m)"],
        ["ton_uzs_rate", "1 TON kursi (so‘m)"],
        ["price_markup_percent", "Avto ustama (%)"],
        ["ref_bonus_amount", "Referal bonusi"],
      ];
      body.innerHTML = `
        <div class="glass-card cabinet-sub-card">
          <h2 class="card-heading">Tizim va Tarif Sozlamalari</h2>
          <div class="admin-settings-grid">
            ${fields
              .map(
                ([k, lbl]) => `
              <div class="field-block">
                <label class="field-label">${esc(lbl)}</label>
                <div class="glass-input-wrap">
                  <input class="glass-input mono" data-set-key="${k}" value="${esc(s[k] ?? "")}">
                </div>
              </div>`
              )
              .join("")}
          </div>
          <div class="studio-switches-stack">
            ${[
              ["ref_enabled", "Referal tizimi faol"],
              ["auto_price_enabled", "Gifter 5 daqiqalik narx sinxroni"],
              ["ton_auto_verify", "TON avtomatik tekshirish"],
              ["apilarim_auto_fulfill", "Apilarim v2 orqali avto yuborish"],
            ]
              .map(
                ([k, lbl]) => `
              <label class="switch-row">
                <div class="switch-row-copy"><strong>${esc(lbl)}</strong></div>
                <input type="checkbox" class="ios-switch" data-set-bool="${k}" ${s[k] === "1" ? "checked" : ""}>
              </label>`
              )
              .join("")}
          </div>
          <button type="button" class="btn-obsidian" id="adm-save-settings">Sozlamalarni saqlash</button>
        </div>
      `;
      $("#adm-save-settings")?.addEventListener("click", async () => {
        const values: Record<string, string> = {};
        body.querySelectorAll<HTMLInputElement>("[data-set-key]").forEach((inp) => {
          values[inp.dataset.setKey!] = inp.value;
        });
        body.querySelectorAll<HTMLInputElement>("[data-set-bool]").forEach((chk) => {
          values[chk.dataset.setBool!] = chk.checked ? "1" : "0";
        });
        try {
          await apiFetch("/api/admin/settings", {
            method: "POST",
            body: JSON.stringify({ values }),
          });
          showToast("Barcha sozlamalar saqlandi!");
          refreshBalance();
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    }
  } catch (err) {
    body.innerHTML = `<div class="glass-card empty-state">${esc((err as Error).message)}</div>`;
  }
}

// ----- Sheet Dialog Helpers -----
function openSheet(title: string, htmlContent: string): void {
  const dlg = $<HTMLDialogElement>("#action-sheet");
  if (!dlg) return;
  if ($("#sheet-title")) $("#sheet-title")!.textContent = title;
  if ($("#sheet-body")) $("#sheet-body")!.innerHTML = htmlContent;
  if (!dlg.open) dlg.showModal();
}

function closeSheet(): void {
  const dlg = $<HTMLDialogElement>("#action-sheet");
  if (state.tgPollTimer) window.clearInterval(state.tgPollTimer);
  if (dlg?.open) dlg.close();
}

// ----- Event Listeners -----
function bindEvents(): void {
  $$("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (el.dataset.nav) switchView(el.dataset.nav);
    });
  });

  $("#btn-top-balance")?.addEventListener("click", () => switchView("orders"));
  $("#btn-sheet-close")?.addEventListener("click", closeSheet);
  const actionSheet = $<HTMLDialogElement>("#action-sheet");
  if (actionSheet) {
    actionSheet.addEventListener("close", () => {
      if (state.tgPollTimer) window.clearInterval(state.tgPollTimer);
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      let pressedOutside = false;
      actionSheet.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e, actionSheet);
      });
      actionSheet.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e, actionSheet)) closeSheet();
      });
    }
  }

  // Stars mode tabs (Account vs Post Stars)
  $$("#stars-mode-tabs [data-stars-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.starsMode = btn.dataset.starsMode === "post" ? "post" : "account";
      $$("#stars-mode-tabs [data-stars-mode]").forEach((b) =>
        b.classList.toggle("is-active", b === btn)
      );
      syncTrackGlider($("#stars-mode-tabs"), true);
      if ($("#stars-account-pane")) {
        $("#stars-account-pane")!.hidden = state.starsMode !== "account";
      }
      if ($("#stars-post-pane")) {
        $("#stars-post-pane")!.hidden = state.starsMode !== "post";
      }
      renderStarsSection();
      renderPostStarsSection();
    });
  });

  // Account Stars controls
  $("#btn-stars-self")?.addEventListener("click", () => {
    const inp = $<HTMLInputElement>("#stars-username");
    if (state.user?.username && inp) {
      inp.value = state.user.username;
      renderStarsSection();
      lookupUsername(state.user.username, $("#stars-recipient-preview"));
    } else {
      showToast("Sizda Telegram @username o‘rnatilmagan.", true);
    }
  });
  $("#btn-stars-lookup")?.addEventListener("click", () => {
    const inp = $<HTMLInputElement>("#stars-username");
    lookupUsername(inp?.value || "", $("#stars-recipient-preview"));
  });
  $("#stars-username")?.addEventListener("input", renderStarsSection);
  $("#stars-amount-input")?.addEventListener("input", (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      state.starsAmount = Math.max(1, Math.trunc(val));
      renderStarsSection();
    }
  });
  $("#stars-slider")?.addEventListener("input", (e) => {
    state.starsAmount = Number((e.target as HTMLInputElement).value);
    renderStarsSection();
  });
  $("#btn-stars-minus")?.addEventListener("click", () => {
    state.starsAmount = Math.max(50, state.starsAmount - 50);
    renderStarsSection();
  });
  $("#btn-stars-plus")?.addEventListener("click", () => {
    state.starsAmount = Math.min(1_000_000, state.starsAmount + 50);
    renderStarsSection();
  });
  $$("#stars-presets .preset-tile").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.starsAmount = Number(btn.dataset.stars);
      renderStarsSection();
    });
  });
  $$("[data-stars-pay]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.starsPayMode = btn.dataset.starsPay === "p2p_card" ? "p2p_card" : "auto";
      $$("[data-stars-pay]").forEach((b) => b.classList.toggle("is-selected", b === btn));
    });
  });
  $("#btn-buy-stars")?.addEventListener("click", submitStarsOrder);

  // Post Stars controls
  $("#post-stars-qty")?.addEventListener("input", (e) => {
    state.postStarsQty = Math.max(1, Number((e.target as HTMLInputElement).value) || 1);
    renderPostStarsSection();
  });
  $$("#post-stars-presets [data-post-stars]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.postStarsQty = Number(btn.dataset.postStars || 100);
      renderPostStarsSection();
    });
  });
  $$("[data-post-pay]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.postStarsPayMode = btn.dataset.postPay === "p2p_card" ? "p2p_card" : "balance";
      $$("[data-post-pay]").forEach((b) => b.classList.toggle("is-selected", b === btn));
    });
  });
  $("#btn-buy-post-stars")?.addEventListener("click", submitPostStarsOrder);

  // Premium & SMM controls
  $$("#premium-mode-tabs [data-prem-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.premiumMode = btn.dataset.premMode === "smm" ? "smm" : "premium";
      $$("#premium-mode-tabs [data-prem-mode]").forEach((b) =>
        b.classList.toggle("is-active", b === btn)
      );
      syncTrackGlider($("#premium-mode-tabs"), true);
      if ($("#premium-main-pane")) {
        $("#premium-main-pane")!.hidden = state.premiumMode !== "premium";
      }
      if ($("#smm-main-pane")) {
        $("#smm-main-pane")!.hidden = state.premiumMode !== "smm";
      }
    });
  });
  $("#btn-premium-self")?.addEventListener("click", () => {
    const inp = $<HTMLInputElement>("#premium-username");
    if (state.user?.username && inp) {
      inp.value = state.user.username;
      lookupUsername(state.user.username, $("#premium-recipient-preview"));
    } else {
      showToast("Sizda Telegram @username o‘rnatilmagan.", true);
    }
  });
  $("#btn-premium-lookup")?.addEventListener("click", () => {
    const inp = $<HTMLInputElement>("#premium-username");
    lookupUsername(inp?.value || "", $("#premium-recipient-preview"));
  });
  $("#btn-buy-premium")?.addEventListener("click", submitPremiumOrder);
  $("#btn-buy-smm")?.addEventListener("click", submitSmmOrder);

  // Gifts filter
  $$("#gifts-filter-tabs [data-gift-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.giftFilter = btn.dataset.giftFilter === "available" ? "available" : "all";
      $$("#gifts-filter-tabs [data-gift-filter]").forEach((b) =>
        b.classList.toggle("is-active", b === btn)
      );
      syncTrackGlider($("#gifts-filter-tabs"), true);
      renderGiftsGrid();
    });
  });

  // Rent controls
  $$("#rent-subview-tabs [data-rent-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn.dataset.rentTab || "market") as "market" | "my" | "manual";
      setRentSubtab(tab);
      if (tab === "my") loadMyRentals();
      if (tab === "manual") renderManualRentPane();
    });
  });
  let rentSearchTimer: number | null = null;
  $("#rent-search")?.addEventListener("input", (e) => {
    state.rentSearch = (e.target as HTMLInputElement).value.trim();
    if (rentSearchTimer) window.clearTimeout(rentSearchTimer);
    rentSearchTimer = window.setTimeout(() => loadRentGifts(true), 320);
  });
  $("#rent-sort")?.addEventListener("change", (e) => {
    state.rentSort = (e.target as HTMLSelectElement).value;
    loadRentGifts(true);
  });
  $("#rent-model-filter")?.addEventListener("change", (e) => {
    state.rentModel = (e.target as HTMLSelectElement).value;
    loadRentGifts(true);
  });
  $("#rent-backdrop-filter")?.addEventListener("change", (e) => {
    state.rentBackdrop = (e.target as HTMLSelectElement).value;
    loadRentGifts(true);
  });
  $("#btn-rent-load-more")?.addEventListener("click", () => loadRentGifts(false));
  $("#manual-rent-days")?.addEventListener("input", renderManualRentPane);
  $("#btn-manual-rent-create")?.addEventListener("click", async () => {
    if (!state.selectedManualNftId) return;
    const days = Math.max(1, Number($<HTMLInputElement>("#manual-rent-days")?.value || 3));
    try {
      await apiFetch("/api/rentals", {
        method: "POST",
        body: JSON.stringify({
          nft_id: state.selectedManualNftId,
          duration_days: days,
        }),
      });
      showToast("NFT ijara buyurtmasi yaratildi!");
      await refreshBalance();
      renderManualRentPane();
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  // NFT Buy controls
  $$("#nft-subview-tabs [data-nft-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn.dataset.nftTab || "market") as "market" | "collections" | "my";
      state.nftSubtab = tab;
      $$("#nft-subview-tabs [data-nft-tab]").forEach((b) =>
        b.classList.toggle("is-active", b === btn)
      );
      syncTrackGlider($("#nft-subview-tabs"), true);
      if ($("#nft-market-pane")) $("#nft-market-pane")!.hidden = tab !== "market";
      if ($("#nft-collections-pane")) $("#nft-collections-pane")!.hidden = tab !== "collections";
      if ($("#nft-my-pane")) $("#nft-my-pane")!.hidden = tab !== "my";
      if (tab === "my") loadMyNfts();
    });
  });
  let nftSearchTimer: number | null = null;
  $("#nft-search")?.addEventListener("input", (e) => {
    state.nftSearch = (e.target as HTMLInputElement).value.trim();
    if (nftSearchTimer) window.clearTimeout(nftSearchTimer);
    nftSearchTimer = window.setTimeout(() => loadNftMarketplace(true), 320);
  });
  $("#nft-sort")?.addEventListener("change", (e) => {
    state.nftSort = (e.target as HTMLSelectElement).value;
    loadNftMarketplace(true);
  });
  $("#btn-nft-load-more")?.addEventListener("click", () => loadNftMarketplace(false));
  $("#nft-col-search")?.addEventListener("input", (e) => {
    state.nftColSearch = (e.target as HTMLInputElement).value;
    renderNftAllCollections();
  });
  $("#nft-col-sort")?.addEventListener("change", (e) => {
    state.nftColSort = (e.target as HTMLSelectElement).value;
    renderNftAllCollections();
  });
  $("#btn-nft-direct-buy")?.addEventListener("click", () => openNftBuySheet(null));

  // Cabinet actions
  $("#btn-refresh-orders")?.addEventListener("click", loadOrdersAndCabinet);
  $("#btn-open-topup")?.addEventListener("click", openTopupSheet);
  $("#btn-copy-ref")?.addEventListener("click", async () => {
    const link = state.local?.referral?.link || "";
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      showToast("Referal havolasi nusxalandi!");
    } catch {
      showToast("Nusxalab bo‘lmadi.", true);
    }
  });

  // Admin subview tabs
  $$("#admin-subview-tabs [data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.adminTab = (btn.dataset.adminTab || "overview") as AppState["adminTab"];
      $$("#admin-subview-tabs [data-admin-tab]").forEach((b) =>
        b.classList.toggle("is-active", b === btn)
      );
      syncTrackGlider($("#admin-subview-tabs"), true);
      loadAdminSection();
    });
  });

  // ----- Design & Customization Studio Bindings -----
  function toggleQuickScheme(): void {
    const curr = resolveScheme(state.custom.schemeMode);
    state.custom.schemeMode = curr === "dark" ? "light" : "dark";
    triggerHaptic("medium");
    applyCustomization(true);
  }
  $("#btn-quick-scheme")?.addEventListener("click", toggleQuickScheme);
  $("#btn-studio-toggle-scheme")?.addEventListener("click", toggleQuickScheme);
  $$("#studio-scheme-tabs [data-scheme-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.schemeMode = (btn.dataset.schemeMode || "light") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-theme-grid [data-theme-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.theme = btn.dataset.themeId || "creamy";
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-accent-row [data-accent-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.accent = btn.dataset.accentId || "auto";
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-glass-tabs [data-glass-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.glassStyle = (btn.dataset.glassStyle || "liquid") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $("#studio-blur-slider")?.addEventListener("input", (e) => {
    state.custom.blurPx = Number((e.target as HTMLInputElement).value);
    applyCustomization(true);
  });
  $$("#studio-radius-tabs [data-radius-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.radius = (btn.dataset.radiusStyle || "standard") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-font-tabs [data-font-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.font = (btn.dataset.fontStyle || "jakarta") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-density-tabs [data-density-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.density = (btn.dataset.densityStyle || "comfortable") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-dock-tabs [data-dock-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.dockStyle = (btn.dataset.dockStyle || "floating") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $$("#studio-grid-tabs [data-grid-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.custom.gridMode = (btn.dataset.gridStyle || "triple") as any;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });
  $("#studio-start-view")?.addEventListener("change", (e) => {
    state.custom.startView = (e.target as HTMLSelectElement).value;
    triggerHaptic("light");
    applyCustomization(true);
  });
  $("#tog-glass-objects")?.addEventListener("change", (e) => {
    state.custom.showGlassObjects = Boolean((e.target as HTMLInputElement).checked);
    applyCustomization(true);
  });
  $("#tog-reduced-motion")?.addEventListener("change", (e) => {
    state.custom.reducedMotion = Boolean((e.target as HTMLInputElement).checked);
    applyCustomization(true);
  });
  $("#tog-show-balance")?.addEventListener("change", (e) => {
    state.custom.showBalance = Boolean((e.target as HTMLInputElement).checked);
    applyCustomization(true);
  });
  $("#tog-stars-presets")?.addEventListener("change", (e) => {
    state.custom.showStarsPresets = Boolean((e.target as HTMLInputElement).checked);
    applyCustomization(true);
  });
  $("#tog-auto-self")?.addEventListener("change", (e) => {
    state.custom.autoFillSelf = Boolean((e.target as HTMLInputElement).checked);
    if (state.custom.autoFillSelf && state.user?.username) {
      const su = $<HTMLInputElement>("#stars-username");
      const pu = $<HTMLInputElement>("#premium-username");
      if (su && !su.value) su.value = state.user.username;
      if (pu && !pu.value) pu.value = state.user.username;
      renderStarsSection();
    }
    applyCustomization(true);
  });
  $("#tog-haptics")?.addEventListener("change", (e) => {
    state.custom.haptics = Boolean((e.target as HTMLInputElement).checked);
    applyCustomization(true);
    if (state.custom.haptics) triggerHaptic("medium");
  });

  [
    ["#tog-mod-stars", "stars"],
    ["#tog-mod-premium", "premium"],
    ["#tog-mod-gifts", "gifts"],
    ["#tog-mod-rent", "rent"],
    ["#tog-mod-nft", "nft"],
  ].forEach(([sel, modKey]) => {
    $(sel)?.addEventListener("change", (e) => {
      const chk = e.target as HTMLInputElement;
      const nextVal = Boolean(chk.checked);
      const mods = { ...state.custom.modules, [modKey]: nextVal };
      const activeCount = ["stars", "premium", "gifts", "rent", "nft"].filter(
        (k) => mods[k] !== false
      ).length;
      if (activeCount === 0) {
        chk.checked = true;
        showToast("Kamida bitta xizmat bo‘limi faol bo‘lishi kerak.", true);
        return;
      }
      state.custom.modules[modKey] = nextVal;
      triggerHaptic("light");
      applyCustomization(true);
    });
  });

  $("#btn-reset-design")?.addEventListener("click", () => {
    state.custom = createDefaultCustom();
    triggerHaptic("medium");
    applyCustomization(true);
    showToast("Barcha dizayn va funksiya sozlamalari standartga qaytarildi.");
  });

  attachTrackGliderEvents($("#desktop-nav"), ".nav-segment");
  attachTrackGliderEvents($("#mobile-dock"), ".dock-btn");
  $$(".segmented-control").forEach((ctrl) => attachTrackGliderEvents(ctrl, ".seg-btn"));
  window.addEventListener("resize", () => syncAllGliders(false));
  (document as any).fonts?.ready?.then(() => syncAllGliders(false));

  try {
    tg?.BackButton?.onClick?.(() => {
      const dlg = $<HTMLDialogElement>("#action-sheet");
      if (dlg?.open) {
        closeSheet();
        return;
      }
      const homeView = isViewEnabled(state.custom.startView || "stars")
        ? (state.custom.startView as ViewId) || "stars"
        : getFirstEnabledView();
      switchView(homeView);
    });
  } catch {
    // ignore outside Telegram
  }
}

bindEvents();
setupInfiniteScroll();
applyCustomization(false);
renderBotStatusCard();
switchView(resolveInitialView());
loadBootstrap();
