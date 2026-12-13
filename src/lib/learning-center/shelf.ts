// My Shelf: the rules that do not need a database.
// Kept pure so they are tested without one; the database re-checks the same
// limits (migration 0054) and is the last line of defence.

export const SHELF_STATUSES = ["saved", "learning", "done"] as const;
export type ShelfStatus = (typeof SHELF_STATUSES)[number];

export const SHELF_KINDS = ["work", "resource", "pathway", "ref"] as const;
export type ShelfKind = (typeof SHELF_KINDS)[number];

/** Kept equal to the trigger and column check in migration 0054. */
export const MAX_SHELF_ITEMS = 500;
export const MAX_NOTE_LENGTH = 500;
export const SHELF_PAGE_SIZE = 20;

export interface ShelfRow {
  id: string;
  item_key: string;
  kind: ShelfKind;
  status: ShelfStatus;
  note: string;
  created_at: string;
  updated_at: string;
}

export function parseStatus(v: unknown): ShelfStatus | null {
  return typeof v === "string" && (SHELF_STATUSES as readonly string[]).includes(v) ? (v as ShelfStatus) : null;
}

export function parseKindFilter(v: unknown): ShelfKind | null {
  return typeof v === "string" && (SHELF_KINDS as readonly string[]).includes(v) ? (v as ShelfKind) : null;
}

/** Trim and bound a note. Returns null when it is too long (never silently cut). */
export function cleanNote(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n/g, "\n").trim();
  // Plain text only: no control characters other than line breaks.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s)) return null;
  return s.length <= MAX_NOTE_LENGTH ? s : null;
}

export function filterShelf(rows: readonly ShelfRow[], f: { status?: ShelfStatus | null; kind?: ShelfKind | null }): ShelfRow[] {
  return rows.filter((r) => (!f.status || r.status === f.status) && (!f.kind || r.kind === f.kind));
}

export function shelfCounts(rows: readonly ShelfRow[]): Record<ShelfStatus | "all", number> {
  const out = { all: rows.length, saved: 0, learning: 0, done: 0 };
  for (const r of rows) out[r.status] += 1;
  return out;
}

/** Newest activity first. */
export function recentFirst<T extends { updated_at: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
}

/** "Continue learning": what the member marked as in progress, most recent first. */
export function continueLearning(rows: readonly ShelfRow[], limit = 4): ShelfRow[] {
  return recentFirst(rows.filter((r) => r.status === "learning")).slice(0, limit);
}

export function parsePage(v: unknown): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}
