import type { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/photos";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Removes a member's login, which cascades their profile, contact details,
 * photo row, requests, messages, sessions, preferences and verification
 * records, and then the photo files the cascade cannot reach.
 *
 * One function for the admin button and for a member's own deletion, so
 * the two cannot drift apart on what "gone" means.
 *
 * The file paths are read before the rows go: deleting the login cascades
 * profile_photos away, and an unreferenced image left in the bucket would
 * be a face the site still holds after being told to forget the person.
 */
export async function deleteMemberAccount(
  admin: AdminClient,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: photos } = await admin
    .from("profile_photos")
    .select("storage_path")
    .eq("id", userId);

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);

  if (deleteError) {
    console.error("Account delete failed", deleteError);
    return { ok: false, error: "delete_failed" };
  }

  const paths = (photos ?? [])
    .map((photo) => photo.storage_path)
    .filter((path): path is string => Boolean(path));

  if (paths.length > 0) {
    const { error: storageError } = await admin.storage
      .from(PHOTO_BUCKET)
      .remove(paths);

    // The account is already gone, so this is not a failure to report
    // back — but a file left behind is worth knowing about.
    if (storageError) {
      console.error("Photo cleanup after delete failed", storageError);
    }
  }

  return { ok: true };
}
