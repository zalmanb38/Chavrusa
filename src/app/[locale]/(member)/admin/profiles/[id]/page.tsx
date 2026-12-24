import { notFound } from "next/navigation";
import UserText from "@/components/UserText";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminTabs from "@/components/AdminTabs";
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
  topic_detail: string;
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

const SECTION_HEADING =
  "border-b border-border pb-1.5 text-[13px] font-medium tracking-[0.1em] text-muted uppercase";

/** One fact: label in the left column, value in the right. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_1fr] items-baseline gap-x-4 border-b border-border py-1.5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-[14px]">{children}</dd>
    </div>
  );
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
        "id, name, languages, study_languages, topics, topic_other, topic_detail, level, frequency, time_of_day, session_length, blurb, hidden_fields, city, country, region, neighborhood, meeting_spot, preference, availability, phone_verified, is_active, suspended, is_admin, created_at",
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

  // Neither the number nor the raw age range is a column members' sessions can select, and an admin's
  // is one of those, so it is read with the service role alongside the
  // account lookup above.
  const { data: phoneRow } = await createAdminClient()
    .from("profiles")
    .select("phone")
    .eq("id", id)
    .maybeSingle();
  const { data: ageRow } = await createAdminClient()
    .from("profiles")
    .select("age_range")
    .eq("id", id)
    .maybeSingle();

  const p = {
    ...(profile as unknown as Omit<FullProfile, "phone">),
    phone: (phoneRow as { phone: string | null } | null)?.phone ?? null,
    age_range: (ageRow as { age_range: string | null } | null)?.age_range ?? "",
  } as FullProfile;
  const c = contact as ContactInfo | null;

  const status = p.suspended
    ? t("badgeSuspended")
    : p.is_active
      ? t("activeStatus")
      : t("inactiveBadge");

  const badgeClass = "rounded-sm border px-1.5 py-px text-[12px]";

  const logEntries = ((actions ?? []) as unknown as AdminActionRow[]).filter(
    (entry) => entry.action in ACTION_LABEL_KEYS,
  );

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Link href="/admin/users" className="text-[13px] text-primary underline">
            {t("usersTitle")}
          </Link>
          <span className="text-[13px] text-muted">/</span>
          <h1 className="text-[22px] font-semibold sm:text-[24px]">
            <UserText>{p.name || t("unknownUser")}</UserText>
          </h1>
          <span className="text-[13.5px] text-muted" dir="ltr">
            <UserText>{(email as string | null) ?? "—"}</UserText>
          </span>
          <span
            className={`${badgeClass} ${
              p.phone_verified
                ? "border-accent/40 text-accent"
                : "border-border text-muted"
            }`}
          >
            {p.phone_verified ? t("badgeVerified") : t("badgeUnverified")}
          </span>
          {p.suspended && (
            <span className={`${badgeClass} border-clay/40 text-clay-text`}>
              {t("badgeSuspended")}
            </span>
          )}
          {!p.is_active && !p.suspended && (
            <span className={`${badgeClass} border-border text-muted`}>
              {t("inactiveBadge")}
            </span>
          )}
          {p.is_admin && (
            <span className={`${badgeClass} border-primary/50 text-primary`}>
              {t("badgeAdmin")}
            </span>
          )}
        </div>
        <AdminTabs />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-5">
          <section className="flex flex-col">
            <h2 className={SECTION_HEADING}>{t("profileSectionTitle")}</h2>
            <dl className="flex flex-col">
              <Fact label={tLocation("sectionTitle")}>
                {formatLocation(p, (code) => tLocation(`country_${code}`)) ||
                  "—"}
              </Fact>
              <Fact label={tLocation("meetingSpot")}>
                <UserText>{p.meeting_spot || "—"}</UserText>
              </Fact>
              <Fact label={tProfile("fullName")}>
                <UserText>
                  {(nameRow as { full_name: string } | null)?.full_name || "—"}
                </UserText>
              </Fact>
              <Fact label={tProfile("ageRange")}>
                {p.age_range ? ageRangeLabel(p.age_range, tProfile) : "—"}
                {p.age_range &&
                  (p.hidden_fields ?? []).includes("age_range") && (
                    <span className="text-muted"> · {t("hiddenByUser")}</span>
                  )}
              </Fact>
              <Fact label={tProfile("learningLevel")}>
                {p.level ? tProfile(levelMessageKey[p.level]) : "—"}
              </Fact>
              <Fact label={tProfile("learningPreference")}>
                {tProfile(preferenceMessageKey[p.preference])}
              </Fact>
              <Fact label={tProfile("languagesSpoken")}>
                {p.languages?.length > 0
                  ? p.languages.map((l) => tLanguages(l)).join(", ")
                  : "—"}
              </Fact>
              <Fact label={tProfile("topicsOfInterest")}>
                {topicLabels(p.topics, p.topic_other, locale).join(", ") || "—"}
              </Fact>
              <Fact label={tProfile("availability")}>
                <UserText>{p.availability || "—"}</UserText>
              </Fact>
              <Fact label={tProfile("blurb")}>
                <UserText>{p.blurb || "—"}</UserText>
              </Fact>
            </dl>
          </section>

          <section className="flex flex-col">
            <h2 className={SECTION_HEADING}>{t("contactSectionTitle")}</h2>
            <dl className="flex flex-col">
              <Fact label={tProfile("whatsapp")}>
                <UserText>{c?.whatsapp || "—"}</UserText>
              </Fact>
              <Fact label={tProfile("contactPhone")}>
                {p.phone || c?.contact_phone || "—"}{" "}
                {p.phone && (
                  <span className="text-[13px] text-muted">
                    {p.phone_verified
                      ? t("phoneVerified")
                      : t("phoneNotVerified")}
                  </span>
                )}
              </Fact>
              <Fact label={tProfile("contactEmail")}>
                <UserText>{c?.contact_email || "—"}</UserText>
              </Fact>
              {/* Only for the profiles that still carry one. */}
              {c?.zoom_link && (
                <Fact label={tProfile("zoomLink")}>{c.zoom_link}</Fact>
              )}
            </dl>
          </section>

          {/* Only once the log table exists, and only with something in it:
              an empty panel on every profile would be noise on the page
              that matters most. */}
          {logEntries.length > 0 && (
            <section className="flex flex-col">
              <h2 className={SECTION_HEADING}>{t("adminLogTitle")}</h2>
              <ul className="flex flex-col">
                {logEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline gap-x-2 border-b border-border py-1.5 text-[14px]"
                  >
                    <span>
                      {t(
                        ACTION_LABEL_KEYS[
                          entry.action as keyof typeof ACTION_LABEL_KEYS
                        ],
                      )}
                    </span>
                    <span className="text-[13px] text-muted">
                      {t("adminLogBy", {
                        name: entry.admin?.name || t("unknownUser"),
                      })}
                    </span>
                    <time
                      className="ms-auto text-[13px] text-muted tabular-nums"
                      dateTime={entry.created_at}
                    >
                      {new Date(entry.created_at).toLocaleString(locale)}
                    </time>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* The rail stays with you down a long profile, because the
            actions are the reason the page is open. */}
        <aside className="flex w-full flex-col gap-4 border-t border-border pt-4 lg:sticky lg:top-24 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            <div>
              <dt className="text-[12px] text-muted">{t("statusLabel")}</dt>
              <dd className="text-[14px]">{status}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">{t("joinedLabel")}</dt>
              <dd className="text-[14px] tabular-nums">
                {new Date(p.created_at).toLocaleDateString(locale)}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">{t("reportCountLabel")}</dt>
              <dd className="font-serif text-[17px] font-medium tabular-nums">
                {reportCount ?? 0}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">{t("blockCountLabel")}</dt>
              <dd className="font-serif text-[17px] font-medium tabular-nums">
                {blockCount ?? 0}
              </dd>
            </div>
          </dl>

          <div className="border-t border-border pt-3">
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
          </div>
        </aside>
      </div>
    </div>
  );
}
