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

/**
 * Programs that are OFF until the member turns them on under Customize, so the default panel stays as it was. They are
 * stored in the same list with the opposite meaning: the key is present when the member has switched the program ON. No
 * database change was needed (the list only ever holds known keys), and an empty list is still "the defaults".
 */
export const OPT_IN_KEYS: readonly ProgramKey[] = ["dafWeekly", "yerushalmiYomi", "arukhHaShulchanYomi", "nine29"];

export interface ProgramPrefs {
  /** Programs the member has hidden, plus (opposite meaning) the OPT_IN_KEYS programs the member has switched on. Empty means the default panel. */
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

/** Whether the member has this program on (before the verified/gated status is applied). */
export function isProgramOn(prefs: ProgramPrefs, key: ProgramKey): boolean {
  return OPT_IN_KEYS.includes(key) ? prefs.hidden.includes(key) : !prefs.hidden.includes(key);
}

/** The member's choices after flipping one program. */
export function toggledPrefs(prefs: ProgramPrefs, key: ProgramKey): ProgramPrefs {
  const listed = prefs.hidden.includes(key);
  return { ...prefs, hidden: listed ? prefs.hidden.filter((k) => k !== key) : [...prefs.hidden, key] };
}

/** What the card shows: verified programs the member has on (all except hidden ones, plus the opt-in ones they switched on). Gated programs never show. */
export function shownPrograms(prefs: ProgramPrefs, status: Record<ProgramKey, "verified" | "gated">): Set<ProgramKey> {
  return new Set(PROGRAM_KEYS.filter((k) => status[k] === "verified" && isProgramOn(prefs, k)));
}
