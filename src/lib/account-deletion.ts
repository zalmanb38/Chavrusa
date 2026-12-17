import type { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/photos";

type AdminClient = ReturnType<typeof createAdminClient>;

export type DeleteResult =
  | {
      ok: true;
      /** Photo files that could not be removed after the login was deleted. */
      leftoverPaths: string[];
      /** True when those paths were recorded for a later retry. */
      queued: boolean;
    }
  | { ok: false; error: "photo_lookup_failed" | "delete_failed" };

/**
 * Removes a member's login, which cascades their profile, contact details,
 * photo row, requests, messages, sessions, preferences and verification
 * records, and then the photo files the cascade cannot reach.
 *
 * One function for the admin button and for a member's own deletion, so
 * the two cannot drift apart on what "gone" means.
 *
 * Order matters, and each step fails safe:
 *  1. The photo file paths are read first, because deleting the login
 *     cascades profile_photos away and the paths would be unrecoverable.
 *     If that read FAILS, nothing is deleted: carrying on would orphan
 *     the files with no record of where they are. (An empty result is
 *     fine; an error is not.)
 *  2. The login is deleted. If it fails, nothing has changed and the
 *     files are untouched.
 *  3. The files are removed, with one retry. Whatever is still left is
 *     written to photo_cleanup_queue (proposed migration 0054c) so it
 *     can be retried, and is always logged with its paths, so the
 *     information needed to finish the job survives even where the table
 *     has not been created yet.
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

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);

  if (deleteError) {
    console.error("Account delete failed", deleteError);
    return { ok: false, error: "delete_failed" };
  }

  const paths = (photos ?? [])
    .map((photo) => photo.storage_path)
    .filter((path): path is string => Boolean(path));

  const leftoverPaths = await removePhotoFiles(admin, paths);
  const queued =
    leftoverPaths.length > 0 && (await queuePhotoCleanup(admin, leftoverPaths));

  return { ok: true, leftoverPaths, queued };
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

/**
 * Best-effort, like the admin action log: the table arrives in a migration
 * that may not be applied yet, and a failure to record is not a reason to
 * call a completed deletion a failure. The paths are logged either way.
 */
async function queuePhotoCleanup(
  admin: AdminClient,
  paths: string[],
): Promise<boolean> {
  console.error(
    "ACCOUNT_DELETE_ORPHANED_PHOTO_FILES " + JSON.stringify({ bucket: PHOTO_BUCKET, paths }),
  );

  const { error } = await admin
    .from("photo_cleanup_queue")
    .upsert(
      paths.map((storage_path) => ({ storage_path, reason: "account_deleted" })),
      { onConflict: "storage_path", ignoreDuplicates: true },
    );

  if (error) {
    console.error("Could not record photo files for cleanup", error.message);
    return false;
  }
  return true;
}

/**
 * Finishes a cleanup that did not complete: removes every queued file and
 * deletes the queue rows of the ones that went. Safe to run repeatedly.
 * Not scheduled by anything; an admin route or a one-off can call it.
 */
export async function retryPhotoCleanup(
  admin: AdminClient,
): Promise<{ removed: number; remaining: number }> {
  const { data, error } = await admin
    .from("photo_cleanup_queue")
    .select("storage_path");

  if (error || !data) return { removed: 0, remaining: 0 };

  const paths = data.map((row) => row.storage_path as string);
  if (paths.length === 0) return { removed: 0, remaining: 0 };

  const { error: removeError } = await admin.storage
    .from(PHOTO_BUCKET)
    .remove(paths);

  if (removeError) {
    console.error("Photo cleanup retry failed", removeError);
    return { removed: 0, remaining: paths.length };
  }

  const { error: clearError } = await admin
    .from("photo_cleanup_queue")
    .delete()
    .in("storage_path", paths);

  if (clearError) {
    console.error("Photo cleanup queue not cleared", clearError.message);
    return { removed: paths.length, remaining: paths.length };
  }
  return { removed: paths.length, remaining: 0 };
}
