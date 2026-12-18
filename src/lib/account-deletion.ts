import type { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/photos";
import {
  markDeletionCompleted,
  recordDeletionIntent,
  withdrawDeletionIntent,
} from "@/lib/deletion-ledger";

type AdminClient = ReturnType<typeof createAdminClient>;

export type DeleteResult =
  | {
      ok: true;
      /** Photo files still present after the login was deleted. */
      leftoverPaths: string[];
      /** True when those paths are held in the queue for a retry. */
      queued: boolean;
    }
  | {
      ok: false;
      error:
        | "photo_lookup_failed"
        | "cleanup_record_failed"
        | "cleanup_record_unavailable"
        | "ledger_unavailable"
        | "delete_failed";
    };

/** The table does not exist (Postgres 42P01, or PostgREST's schema cache). */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /schema cache|does not exist/i.test(error.message ?? "")
  );
}

/**
 * Removes a member's login, which cascades their profile, contact details,
 * photo row, requests, messages, sessions, preferences and verification
 * records, and then the photo files the cascade cannot reach.
 *
 * One function for the admin button and for a member's own deletion, so
 * the two cannot drift apart on what "gone" means.
 *
 * The record of what must be cleaned up is made BEFORE anything is
 * destroyed, because deleting the login cascades profile_photos away and
 * the paths would be unrecoverable:
 *  1. Read the photo paths. An error aborts: nothing has changed.
 *  2. Write the paths to photo_cleanup_queue. An error aborts, a missing
 *     table included.
 *  3. Record the deletion in the deleted-account ledger (deletion-ledger.ts).
 *     An error aborts: no account is ever deleted without a ledger entry, because
 *     the ledger is what stops a database restore from reviving it.
 *  4. Delete the login. If that fails, the queue rows just written and the
 *     ledger entry are withdrawn, and retryPhotoCleanup refuses to touch any file that a
 *     profile_photos row still points at, so a failed deletion can never
 *     lead to a live member's photo being removed.
 *  5. Mark the ledger entry complete, then remove the files (with one retry) and clear the queue rows of the
 *     ones that went. Whatever is left stays queued and is logged.
 * Every step is idempotent: running the whole thing again, or the retry,
 * converges on the same end state.
 */
export async function deleteMemberAccount(
  admin: AdminClient,
  userId: string,
): Promise<DeleteResult> {
  const { data: photos, error: lookupError } = await admin
    .from("profile_photos")
    .select("storage_path")
    .eq("id", userId);

  if (lookupError) {
    console.error("Account delete aborted: photo lookup failed", lookupError.message);
    return { ok: false, error: "photo_lookup_failed" };
  }

  const paths = (photos ?? [])
    .map((photo) => photo.storage_path)
    .filter((path): path is string => Boolean(path));

  let queued = false;

  if (paths.length > 0) {
    const { error: queueError } = await admin
      .from("photo_cleanup_queue")
      .upsert(
        paths.map((storage_path) => ({ storage_path, reason: "account_deleted" })),
        { onConflict: "storage_path", ignoreDuplicates: true },
      );

    if (queueError) {
      console.error(
        "Account delete aborted: could not record photo files for cleanup",
        queueError.message,
      );
      return {
        ok: false,
        error: isMissingTable(queueError)
          ? "cleanup_record_unavailable"
          : "cleanup_record_failed",
      };
    } else {
      queued = true;
    }
  }

  if (!(await recordDeletionIntent(admin, userId))) {
    console.error("Account delete aborted: could not record the deletion in the ledger");
    if (queued) await withdrawQueue(admin, paths);
    return { ok: false, error: "ledger_unavailable" };
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);

  if (deleteError) {
    console.error("Account delete failed", deleteError);
    await withdrawDeletionIntent(admin, userId);
    if (queued) {
      const { error: withdrawError } = await admin
        .from("photo_cleanup_queue")
        .delete()
        .in("storage_path", paths);
      if (withdrawError) {
        // Harmless: retryPhotoCleanup skips paths a live photo row owns.
        console.error("Could not withdraw cleanup records", withdrawError.message);
      }
    }
    return { ok: false, error: "delete_failed" };
  }

  await markDeletionCompleted(admin, userId);

  const leftoverPaths = await removePhotoFiles(admin, paths);

  if (queued) {
    const done = paths.filter((path) => !leftoverPaths.includes(path));
    if (done.length > 0) {
      const { error: clearError } = await admin
        .from("photo_cleanup_queue")
        .delete()
        .in("storage_path", done);
      if (clearError) {
        // The files are gone; a later retry finds nothing to remove and
        // clears the rows then.
        console.error("Cleanup records not cleared", clearError.message);
      }
    }
  }

  if (leftoverPaths.length > 0) {
    console.error(
      "ACCOUNT_DELETE_ORPHANED_PHOTO_FILES " +
        JSON.stringify({ bucket: PHOTO_BUCKET, paths: leftoverPaths, queued }),
    );
  }

  return { ok: true, leftoverPaths, queued: queued && leftoverPaths.length > 0 };
}

/** Withdraws queue rows written for a deletion that did not go ahead. Harmless if it fails (see retryPhotoCleanup). */
async function withdrawQueue(admin: AdminClient, paths: string[]) {
  const { error } = await admin.from("photo_cleanup_queue").delete().in("storage_path", paths);
  if (error) console.error("Could not withdraw cleanup records", error.message);
}

/** Removes the files, once more on failure. Returns what is still there. */
async function removePhotoFiles(
  admin: AdminClient,
  paths: string[],
): Promise<string[]> {
  if (paths.length === 0) return [];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const { error } = await admin.storage.from(PHOTO_BUCKET).remove(paths);
    if (!error) return [];
    console.error(`Photo cleanup after delete failed (attempt ${attempt})`, error);
  }

  return paths;
}

export type RetryResult =
  /** The queue was read: `removed` files went, `remaining` are still queued. */
  | { status: "ok"; removed: number; skippedLive: number; remaining: number }
  /** The queue could not be read, which is NOT the same as it being empty. */
  | { status: "unavailable"; reason: "queue_missing" | "queue_unreadable" | "check_failed" };

/**
 * Finishes a cleanup that did not complete. Safe to run repeatedly and from
 * two places at once: removing a file that is already gone succeeds, and
 * clearing a row that is already cleared matches nothing.
 *
 * Never reports "nothing to do" when it simply could not look: a failed
 * read comes back as `unavailable`, so a caller or an operator cannot
 * mistake a broken queue for an empty one.
 */
export async function retryPhotoCleanup(admin: AdminClient): Promise<RetryResult> {
  const { data, error } = await admin
    .from("photo_cleanup_queue")
    .select("storage_path");

  if (error) {
    console.error("Photo cleanup queue unreadable", error.message);
    return {
      status: "unavailable",
      reason: isMissingTable(error) ? "queue_missing" : "queue_unreadable",
    };
  }
  if (!data) return { status: "unavailable", reason: "queue_unreadable" };

  const queuedPaths = data.map((row) => row.storage_path as string);
  if (queuedPaths.length === 0) {
    return { status: "ok", removed: 0, skippedLive: 0, remaining: 0 };
  }

  // A path a profile_photos row still points at belongs to a live member
  // (a deletion that failed after queueing). Its queue row is dropped; the
  // file is left alone.
  const { data: live, error: liveError } = await admin
    .from("profile_photos")
    .select("storage_path")
    .in("storage_path", queuedPaths);

  if (liveError || !live) {
    console.error("Photo cleanup retry: ownership check failed", liveError?.message);
    return { status: "unavailable", reason: "check_failed" };
  }

  const livePaths = new Set(live.map((row) => row.storage_path as string));
  const removable = queuedPaths.filter((path) => !livePaths.has(path));

  if (livePaths.size > 0) {
    const { error: dropError } = await admin
      .from("photo_cleanup_queue")
      .delete()
      .in("storage_path", [...livePaths]);
    if (dropError) console.error("Live cleanup rows not dropped", dropError.message);
  }

  if (removable.length === 0) {
    return { status: "ok", removed: 0, skippedLive: livePaths.size, remaining: 0 };
  }

  const { error: removeError } = await admin.storage
    .from(PHOTO_BUCKET)
    .remove(removable);

  if (removeError) {
    console.error("Photo cleanup retry failed", removeError);
    return {
      status: "ok",
      removed: 0,
      skippedLive: livePaths.size,
      remaining: removable.length,
    };
  }

  const { error: clearError } = await admin
    .from("photo_cleanup_queue")
    .delete()
    .in("storage_path", removable);

  if (clearError) {
    console.error("Photo cleanup queue not cleared", clearError.message);
    return {
      status: "ok",
      removed: removable.length,
      skippedLive: livePaths.size,
      remaining: removable.length,
    };
  }

  return {
    status: "ok",
    removed: removable.length,
    skippedLive: livePaths.size,
    remaining: 0,
  };
}
