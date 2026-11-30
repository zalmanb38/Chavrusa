import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/admin";
import AdminNav from "@/components/AdminNav";
import AdminProfileEditForm, {
  type AdminEditableProfile,
} from "@/components/AdminProfileEditForm";
import type { TopicKey } from "@/lib/profile-options";

export default async function AdminProfileEditPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Admin");
  const { supabase } = await requireAdmin(locale);

  const [{ data: profile }, { data: nameRow }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, name, username, topics, topic_other, country, region, city, neighborhood, meeting_spot, blurb",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("profile_names")
      .select("full_name")
      .eq("id", id)
      .maybeSingle(),
  ]);

  if (!profile) {
    notFound();
  }

  const p = profile as {
    id: string;
    name: string;
    username: string | null;
    topics: TopicKey[] | null;
    topic_other: string | null;
    country: string | null;
    region: string | null;
    city: string | null;
    neighborhood: string | null;
    meeting_spot: string | null;
    blurb: string | null;
  };

  const editable: AdminEditableProfile = {
    id: p.id,
    name: p.name ?? "",
    username: p.username ?? "",
    fullName: (nameRow as { full_name: string } | null)?.full_name ?? "",
    topics: p.topics ?? [],
    topicOther: p.topic_other ?? "",
    country: p.country ?? "",
    region: p.region ?? "",
    city: p.city ?? "",
    neighborhood: p.neighborhood ?? "",
    meetingSpot: p.meeting_spot ?? "",
    blurb: p.blurb ?? "",
  };

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-6 py-12 sm:px-10">
      <div className="flex flex-col gap-4">
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {p.name || t("unknownUser")}
        </h1>
        <AdminNav />
      </div>

      <AdminProfileEditForm profile={editable} />
    </div>
  );
}
