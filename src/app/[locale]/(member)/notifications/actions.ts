"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Marks ONLY the ids the page displayed (at most 200). Anything that arrived later is not on the list, so it stays unread. */
export async function markActivityRead(formData: FormData): Promise<void> {
  const ids = formData
    .getAll("id")
    .filter((v): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v))
    .slice(0, 200);
  if (ids.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notification_events_read", { p_ids: ids });
  if (error) console.error("mark activity read failed", error.code);
  revalidatePath("/[locale]/(member)/notifications", "page");
}
