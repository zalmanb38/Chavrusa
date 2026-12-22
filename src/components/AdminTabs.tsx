import { createClient } from "@/lib/supabase/server";
import AdminNav from "@/components/AdminNav";
import { attributionStart } from "@/lib/attribution/server";

/**
 * The admin tabs with the three waiting counts filled in.
 *
 * Every admin page renders this instead of <AdminNav /> directly, so the
 * counts are current wherever you are. The three head counts cost no rows
 * and run in parallel; the admin gate has already been passed by the page
 * rendering this, and RLS would return nothing to anyone else anyway.
 */
export default async function AdminTabs() {
  const supabase = await createClient();

  const [reports, photos, messages] = await Promise.all([
    supabase
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    supabase
      .from("profile_photos")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("handled", false)
      .eq("spam", false),
  ]);

  return (
    <AdminNav
      showVisits={attributionStart() !== null}
      counts={{
        reports: reports.count ?? 0,
        photos: photos.count ?? 0,
        messages: messages.count ?? 0,
      }}
    />
  );
}
