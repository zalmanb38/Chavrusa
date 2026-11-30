import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminNav from "@/components/AdminNav";
import AdminUserActions from "@/components/AdminUserActions";
import {
  ageRangeLabel,
  preferenceMessageKey,
  levelMessageKey,
  type LanguageCode,
  type TopicKey,
  type Level,
  type Preference,
} from "@/lib/profile-options";
import { topicLabels } from "@/lib/topic-names";
import { formatLocation } from "@/lib/locations";

interface FullProfile {
  id: string;
  name: string;
  languages: LanguageCode[];
  topics: TopicKey[];
  topic_other: string;
  level: Level | null;
  age_range: string;
  hidden_fields: string[];
  blurb: string;
  city: string;
  country: string;
  region: string;
  neighborhood: string;
  meeting_spot: string;
  preference: Preference;
  availability: string;
  phone: string | null;
  phone_verified: boolean;
  is_active: boolean;
  suspended: boolean;
  is_admin: boolean;
  created_at: string;
}

/**
 * Every action the log can hold, mapped to how it is said. A row whose
 * action is not in here is skipped rather than printed raw: the log is
 * read by a person, not by the code that wrote it.
 */
const ACTION_LABEL_KEYS = {
  profile_edited: "adminLogProfileEdited",
  account_deleted: "adminLogAccountDeleted",
  email_confirmed: "adminLogEmailConfirmed",
  confirmation_resent: "adminLogConfirmationResent",
} as const;

interface AdminActionRow {
  id: string;
  action: string;
  created_at: string;
  admin: { name: string } | null;
}

interface ContactInfo {
  whatsapp: string;
  contact_phone: string;
  zoom_link: string;
  contact_email: string;
}

export default async function AdminProfileDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Admin");
  const tProfile = await getTranslations("Profile");
  const tLanguages = await getTranslations("Languages");
  const tLocation = await getTranslations("Location");

  const { supabase, userId } = await requireAdmin(locale);

  const [
    { data: profile },
    { data: contact },
    { count: reportCount },
    { count: blockCount },
    { data: email },
    { data: nameRow },
    { data: actions },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, name, languages, study_languages, topics, topic_other, level, age_range, frequency, time_of_day, session_length, blurb, hidden_fields, city, country, region, neighborhood, meeting_spot, preference, availability, phone, phone_verified, is_active, suspended, is_admin, created_at",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("profile_contacts")
      .select("whatsapp, contact_phone, zoom_link, contact_email")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("reported_id", id),
    supabase
      .from("blocks")
      .select("id", { count: "exact", head: true })
      .eq("blocked_id", id),
    supabase.rpc("admin_get_user_email", { user_id: id }),
    supabase
      .from("profile_names")
      .select("full_name")
      .eq("id", id)
      .maybeSingle(),
    // Admins only, by policy. The query is tolerant of the table not
    // being there yet: an error comes back as data null, and the section
    // simply does not render.
    supabase
      .from("admin_actions")
      .select(
        "id, action, created_at, admin:profiles!admin_actions_admin_id_fkey(name)",
      )
      .eq("target_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  // auth.users is not reachable from an admin's own session, and whether
  // the sign-up link was ever opened lives there.
  const { data: account } = await createAdminClient()
    .auth.admin.getUserById(id);
  const emailConfirmed = Boolean(account?.user?.email_confirmed_at);

  if (!profile) {
    notFound();
  }

  const p = profile as FullProfile;
  const c = contact as ContactInfo | null;

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-6 py-12 sm:px-10">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
            {p.name || t("unknownUser")}
          </h1>
          <p className="text-sm text-muted" dir="ltr">
            {(email as string | null) ?? "—"}
          </p>
        </div>
        <AdminNav />
      </div>

      <div className="-mt-2 flex flex-wrap gap-2 text-xs">
        <span
          className={`rounded-sm border px-2 py-0.5 ${
            p.phone_verified
              ? "border-accent/40 text-accent"
              : "border-border text-muted"
          }`}
        >
          {p.phone_verified ? t("badgeVerified") : t("badgeUnverified")}
        </span>
        {p.suspended && (
          <span className="rounded-sm border border-clay/40 px-2 py-0.5 text-clay">
            {t("badgeSuspended")}
          </span>
        )}
        {!p.is_active && !p.suspended && (
          <span className="rounded-sm border border-border px-2 py-0.5 text-muted">
            {t("inactiveBadge")}
          </span>
        )}
        {p.is_admin && (
          <span className="rounded-sm border border-primary/50 px-2 py-0.5 text-primary">
            {t("badgeAdmin")}
          </span>
        )}
      </div>

      <AdminUserActions
        profileId={p.id}
        email={(email as string | null) ?? ""}
        emailConfirmed={emailConfirmed}
        isSelf={p.id === userId}
        isActive={p.is_active}
        isSuspended={p.suspended}
        isVerified={p.phone_verified}
        isAdminUser={p.is_admin}
      />

      <section className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-border bg-surface p-5 text-sm sm:grid-cols-3">
        <div>
          <p className="text-xs text-muted">{t("statusLabel")}</p>
          <p>
            {p.suspended
              ? t("badgeSuspended")
              : p.is_active
                ? t("activeStatus")
                : t("inactiveBadge")}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">{t("joinedLabel")}</p>
          <p>{new Date(p.created_at).toLocaleDateString(locale)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{t("reportCountLabel")}</p>
          <p>{reportCount ?? 0}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{t("blockCountLabel")}</p>
          <p>{blockCount ?? 0}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{tLocation("sectionTitle")}</p>
          <p>
            {formatLocation(p, (code) => tLocation(`country_${code}`)) || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">{tLocation("meetingSpot")}</p>
          <p>{p.meeting_spot || "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("fullName")}</p>
          <p>
            {(nameRow as { full_name: string } | null)?.full_name || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("ageRange")}</p>
          <p>
            {p.age_range ? ageRangeLabel(p.age_range, tProfile) : "—"}
            {p.age_range && (p.hidden_fields ?? []).includes("age_range") && (
              <span className="text-muted"> · {t("hiddenByUser")}</span>
            )}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("learningLevel")}</p>
          <p>{p.level ? tProfile(levelMessageKey[p.level]) : "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("learningPreference")}</p>
          <p>{tProfile(preferenceMessageKey[p.preference])}</p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("languagesSpoken")}</p>
          <p>
            {p.languages?.length > 0
              ? p.languages.map((l) => tLanguages(l)).join(", ")
              : "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">{tProfile("topicsOfInterest")}</p>
          <p>
            {topicLabels(p.topics, p.topic_other, locale).join(", ") || "—"}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <p className="text-xs text-muted">{tProfile("availability")}</p>
          <p>{p.availability || "—"}</p>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <p className="text-xs text-muted">{tProfile("blurb")}</p>
          <p>{p.blurb || "—"}</p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 text-sm">
        <h2 className="text-base font-medium">{t("contactSectionTitle")}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">{tProfile("whatsapp")}</p>
            <p>{c?.whatsapp || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted">{tProfile("contactPhone")}</p>
            <p>
              {p.phone || c?.contact_phone || "—"}{" "}
              {p.phone && (
                <span className="text-xs text-muted">
                  {p.phone_verified
                    ? t("phoneVerified")
                    : t("phoneNotVerified")}
                </span>
              )}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs text-muted">{tProfile("contactEmail")}</p>
            <p>{c?.contact_email || "—"}</p>
          </div>
          {/* Only for the profiles that still carry one. */}
          {c?.zoom_link && (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted">{tProfile("zoomLink")}</p>
              <p>{c.zoom_link}</p>
            </div>
          )}
        </div>
      </section>

      {/* Only once the log table exists, and only with something in it:
          an empty panel on every profile would be noise on the page that
          matters most. */}
      {(actions ?? []).length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 text-sm">
          <h2 className="text-base font-medium">{t("adminLogTitle")}</h2>
          <ul className="flex flex-col gap-2">
            {(actions as unknown as AdminActionRow[])
              .filter((entry) => entry.action in ACTION_LABEL_KEYS)
              .map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-x-2 text-sm">
                <span>
                  {t(
                    ACTION_LABEL_KEYS[
                      entry.action as keyof typeof ACTION_LABEL_KEYS
                    ],
                  )}
                </span>
                <span className="text-muted">
                  {t("adminLogBy", {
                    name: entry.admin?.name || t("unknownUser"),
                  })}
                </span>
                <span className="text-muted">
                  {new Date(entry.created_at).toLocaleString(locale)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
