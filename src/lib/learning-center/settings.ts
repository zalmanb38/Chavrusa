// Private learning settings. One optional row per member; a missing row
// means these defaults, so nothing has to be written until they change one.

export const LEARNING_LOCATIONS = ["diaspora", "israel"] as const;
export type LearningLocation = (typeof LEARNING_LOCATIONS)[number];

export const WEEK_STARTS = ["sunday", "monday"] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export interface LearningSettings {
  timezone: string;
  location: LearningLocation;
  week_starts_on: WeekStart;
}

export const DEFAULT_SETTINGS: LearningSettings = {
  timezone: "UTC",
  location: "diaspora",
  week_starts_on: "sunday",
};

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length < 1 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz }).format(0);
    return true;
  } catch {
    return false;
  }
}

export type SettingsResult = { ok: true; value: LearningSettings } | { ok: false; error: string };

export function validateSettings(input: unknown): SettingsResult {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (!isValidTimeZone(o.timezone)) return { ok: false, error: "bad_timezone" };
  if (!(LEARNING_LOCATIONS as readonly unknown[]).includes(o.location)) return { ok: false, error: "bad_location" };
  if (!(WEEK_STARTS as readonly unknown[]).includes(o.week_starts_on)) return { ok: false, error: "bad_week_start" };
  return {
    ok: true,
    value: { timezone: o.timezone, location: o.location as LearningLocation, week_starts_on: o.week_starts_on as WeekStart },
  };
}

/** Time zones offered in the form; falls back to a short list on old runtimes. */
export function timeZoneChoices(current?: string): string[] {
  let all: string[] = [];
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    all = [];
  }
  if (all.length === 0) {
    all = ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Toronto", "America/Sao_Paulo", "Europe/London", "Europe/Paris", "Europe/Moscow", "Asia/Jerusalem", "Australia/Melbourne", "Africa/Johannesburg"];
  }
  if (!all.includes("UTC")) all = ["UTC", ...all];
  if (current && !all.includes(current)) all = [current, ...all];
  return all;
}
