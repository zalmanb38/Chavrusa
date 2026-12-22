// Which of Today's Learning programs a member wants to see. Stored as the programs they HIDE, so a program that
// becomes verified later appears for everyone who has not hidden it, and nobody's existing choices change.
// Pure and dependency-free: the API route, the page and the tests share it.

export const PROGRAM_KEYS = [
  "chumash",
  "tehillimMonthly",
  "tehillimWeekly",
  "tanya",
  "hayomYom",
  "rambam1",
  "rambam3",
  "seferHamitzvos",
  "dafYomi",
  "mishnahYomi",
  "dafWeekly",
  "yerushalmiYomi",
  "arukhHaShulchanYomi",
  "nine29",
] as const;
export type ProgramKey = (typeof PROGRAM_KEYS)[number];

export interface ProgramPrefs {
  /** Programs the member has hidden. Empty means every verified program shows. */
  hidden: ProgramKey[];
  /** false hides the whole Today's Learning card (a slim bar remains so it can be brought back). */
  visible: boolean;
}

export const DEFAULT_PROGRAM_PREFS: ProgramPrefs = { hidden: [], visible: true };

export type ProgramPrefsResult = { ok: true; value: ProgramPrefs } | { ok: false; error: string };

export function validateProgramPrefs(input: unknown): ProgramPrefsResult {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (typeof o.visible !== "boolean") return { ok: false, error: "bad_visible" };
  if (!Array.isArray(o.hidden) || o.hidden.length > PROGRAM_KEYS.length) return { ok: false, error: "bad_hidden" };
  const keys = o.hidden as unknown[];
  if (!keys.every((k) => (PROGRAM_KEYS as readonly unknown[]).includes(k))) return { ok: false, error: "bad_hidden" };
  if (new Set(keys).size !== keys.length) return { ok: false, error: "bad_hidden" };
  // Stored in the canonical order so equal choices are equal rows.
  const hidden = PROGRAM_KEYS.filter((k) => keys.includes(k));
  return { ok: true, value: { hidden, visible: o.visible } };
}

/** Rows read from the database: anything unexpected falls back to the defaults rather than hiding programs by accident. */
export function programPrefsFromRow(row: unknown): ProgramPrefs {
  const r = validateProgramPrefs({ hidden: (row as { hidden_programs?: unknown } | null)?.hidden_programs, visible: (row as { today_visible?: unknown } | null)?.today_visible });
  return r.ok ? r.value : DEFAULT_PROGRAM_PREFS;
}

/** What the card shows: verified programs, minus what the member hid. Gated programs never show, whatever the member chose. */
export function shownPrograms(prefs: ProgramPrefs, status: Record<ProgramKey, "verified" | "gated">): Set<ProgramKey> {
  return new Set(PROGRAM_KEYS.filter((k) => status[k] === "verified" && !prefs.hidden.includes(k)));
}
