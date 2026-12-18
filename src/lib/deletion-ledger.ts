import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * The deleted-account ledger: one tiny file per deleted account in a private Storage bucket (migration 0070).
 *
 * It exists for one purpose: after a database restore, to know which accounts had been deleted so they can be
 * removed again (scripts/reconcile-deleted-accounts.mjs). It lives in Storage, not in the database, because a
 * database restore would roll a database table back along with everything else.
 *
 * It holds only the account's id and two timestamps. No name, email or profile content, ever.
 *
 *   started_at    written BEFORE the account is deleted. If the deletion is then interrupted the file says so.
 *   completed_at  written after the account is gone.
 */
export const LEDGER_BUCKET = "deleted-account-ledger";

export type LedgerEntry = {
  v: 1;
  id: string;
  started_at: string;
  completed_at: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ledgerPath = (id: string) => `${id}.json`;

function body(entry: LedgerEntry) {
  return new Blob([JSON.stringify(entry)], { type: "application/json" });
}

function alreadyExists(error: { message?: string; statusCode?: string | number; status?: number }) {
  return (
    String(error.statusCode ?? error.status) === "409" ||
    /already exists|duplicate/i.test(error.message ?? "")
  );
}

/**
 * Records that this account is about to be deleted. Returns false if the record could not be made, in which case
 * the caller must NOT delete: no account is ever removed without a ledger entry. An entry that already exists is
 * success (a retry, or an account restored and deleted again): the original start time is kept.
 */
export async function recordDeletionIntent(admin: AdminClient, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const entry: LedgerEntry = { v: 1, id, started_at: new Date().toISOString(), completed_at: null };
  const { error } = await admin.storage
    .from(LEDGER_BUCKET)
    .upload(ledgerPath(id), body(entry), { contentType: "application/json", upsert: false });
  if (!error) return true;
  if (alreadyExists(error)) return true;
  console.error("Deletion ledger entry could not be written", error.message);
  return false;
}

async function readEntry(admin: AdminClient, id: string): Promise<LedgerEntry | null> {
  const { data, error } = await admin.storage.from(LEDGER_BUCKET).download(ledgerPath(id));
  if (error || !data) return null;
  try {
    const parsed = JSON.parse(await data.text()) as LedgerEntry;
    return parsed && parsed.v === 1 && parsed.id === id ? parsed : null;
  } catch {
    return null;
  }
}

/** Marks the entry complete once the account is gone. Best effort: the entry already says "deleted or interrupted". */
export async function markDeletionCompleted(admin: AdminClient, id: string): Promise<boolean> {
  const existing = await readEntry(admin, id);
  const entry: LedgerEntry = existing ?? { v: 1, id, started_at: new Date().toISOString(), completed_at: null };
  entry.completed_at = new Date().toISOString();
  const { error } = await admin.storage
    .from(LEDGER_BUCKET)
    .upload(ledgerPath(id), body(entry), { contentType: "application/json", upsert: true });
  if (error) {
    console.error("Deletion ledger entry not marked complete", error.message);
    return false;
  }
  return true;
}

/**
 * Removes a "started" entry after a deletion that definitely failed, so the ledger does not claim an intent that
 * did not happen. A completed entry is never removed. Best effort: a leftover "started" entry is reported by the
 * reconciliation script as an interrupted deletion and is never acted on without an operator's say-so.
 */
export async function withdrawDeletionIntent(admin: AdminClient, id: string): Promise<boolean> {
  const existing = await readEntry(admin, id);
  if (!existing || existing.completed_at) return false;
  const { error } = await admin.storage.from(LEDGER_BUCKET).remove([ledgerPath(id)]);
  if (error) {
    console.error("Deletion ledger entry not withdrawn", error.message);
    return false;
  }
  return true;
}
