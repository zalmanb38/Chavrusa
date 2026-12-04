import { notFound } from "next/navigation";
import UserText from "@/components/UserText";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import AdminProfileEditForm, {
  type AdminEditableProfile,
} from "@/components/AdminProfileEditForm";
import { isTopicKey, type TopicKey } from "@/lib/profile-options";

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
        "id, name, username, topics, topic_other, topic_detail, country, region, city, neighborhood, meeting_spot, blurb",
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
    topic_detail: string | null;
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
    topics: (p.topics ?? []).filter(isTopicKey),
    topicOther: p.topic_other ?? "",
    topicDetail: p.topic_detail ?? "",
    country: p.country ?? "",
    region: p.region ?? "",
    city: p.city ?? "",
    neighborhood: p.neighborhood ?? "",
    meetingSpot: p.meeting_spot ?? "",
    blurb: p.blurb ?? "",
  };

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Link
            href={`/admin/profiles/${p.id}`}
            className="text-[13px] text-primary underline"
          >
            <UserText>{p.name || t("unknownUser")}</UserText>
          </Link>
          <span className="text-[13px] text-muted">/</span>
          <h1 className="text-[22px] font-semibold sm:text-[24px]">
            {t("editProfile")}
          </h1>
        </div>
        <AdminTabs />
      </div>

      <AdminProfileEditForm profile={editable} />
    </div>
  );
}
