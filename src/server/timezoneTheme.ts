const DEFAULT_TZ_NAME = "Asia/Tashkent";

const SEASON_META = {
  winter: { label: "Qish", tagline: "Qishki mavsum" },
  spring: { label: "Bahor", tagline: "Bahorgi mavsum" },
  summer: { label: "Yoz", tagline: "Yozgi mavsum" },
  autumn: { label: "Kuz", tagline: "Kuzgi mavsum" },
} as const;

const DAY_PHASE_META = {
  dawn: { label: "Tong", scheme: "light" as const },
  day: { label: "Kunduz", scheme: "light" as const },
  dusk: { label: "Oqshom", scheme: "dark" as const },
  night: { label: "Tun", scheme: "dark" as const },
};

function safeTimezone(tzName: string | null | undefined): string {
  const candidate = String(tzName || "").trim();
  if (candidate && candidate.length <= 64 && candidate.includes("/")) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      // ignore invalid timezone
    }
  }
  return DEFAULT_TZ_NAME;
}

export function seasonForMonth(month: number): keyof typeof SEASON_META {
  if ([12, 1, 2].includes(month)) return "winter";
  if ([3, 4, 5].includes(month)) return "spring";
  if ([6, 7, 8].includes(month)) return "summer";
  return "autumn";
}

export function dayPhaseForHour(hour: number): keyof typeof DAY_PHASE_META {
  if (hour >= 5 && hour < 10) return "dawn";
  if (hour >= 10 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "dusk";
  return "night";
}

export function resolveTimezoneTheme(tzName: string | null = null, now = new Date()) {
  const resolvedName = safeTimezone(tzName);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolvedName,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  const hour = Number(parts.hour === "24" ? 0 : parts.hour);
  const minute = Number(parts.minute);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const year = Number(parts.year);

  const season = seasonForMonth(month);
  const dayPhase = dayPhaseForHour(hour);
  const sMeta = SEASON_META[season];
  const pMeta = DAY_PHASE_META[dayPhase];

  return {
    timezone: resolvedName,
    local_time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    local_date: `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`,
    season,
    season_label: sMeta.label,
    season_tagline: sMeta.tagline,
    day_phase: dayPhase,
    day_phase_label: pMeta.label,
    suggested_scheme: pMeta.scheme,
  };
}
