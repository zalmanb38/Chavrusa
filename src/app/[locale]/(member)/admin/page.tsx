import QueueLoadError from "@/components/QueueLoadError";
import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import AdminOrphanLogins from "@/components/AdminOrphanLogins";
import { createAdminClient } from "@/lib/supabase/admin";
import { listOrphanLogins } from "@/lib/admin-orphans";

interface DashboardStats {
  total_users: number;
  pending_reports: number;
  signups_this_week: number;
  active_matches: number;
  verified_users: number;
  suspended_users: number;
  total_blocks: number;
}

interface NewMemberRow {
  id: string;
  name: string;
  email: string | null;
  city: string;
  phone_verified: boolean;
  is_active: boolean;
  suspended: boolean;
  created_at: string;
}

/**
 * One waiting queue: the count as a figure, what it is, and where to go.
 *
 * The whole row is the link. The page name on the right is there to say
 * where the row leads, not as a second target.
 */
function QueueRow({
  count,
  label,
  href,
  where,
}: {
  count: number | string;
  label: string;
  href: string;
  where: string;
}) {
  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        href={href}
        className="flex items-center gap-4 py-2.5 hover:text-foreground"
      >
        <span className="min-w-9 shrink-0 font-serif text-[24px] leading-none font-medium tabular-nums text-brass-deep">
          {count}
        </span>
        <span className="flex-1">{label}</span>
        <span className="shrink-0 text-[13px] text-primary underline">
          {where}
        </span>
      </Link>
    </li>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-4 py-2 first:ps-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="font-serif text-[19px] leading-tight font-medium tabular-nums">
        {value}
      </dd>
    </div>
  );
}

export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Admin");
  const { supabase } = await requireAdmin(locale);

  // The three queues are what the page is for, so they are fetched here
  // rather than inferred: only reports is in the stats function, and a
  // dashboard that shows one of three waiting lists is why the other two
  // went unnoticed.
  const [{ data, error: statsError }, photos, messages, { data: newest }] = await Promise.all([
    supabase.rpc("admin_dashboard_stats"),
    supabase
      .from("profile_photos")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("handled", false)
      .eq("spam", false),
    supabase.rpc("admin_list_users", {
      search: "",
      filter_language: "",
      filter_city: "",
      filter_verified: "",
      page_size: 5,
      page_offset: 0,
    }),
  ]);

  // Service role only for this read-only check (the caller is already a verified admin); a failure just hides the section.
  const orphans = await listOrphanLogins(createAdminClient()).catch(() => null);

  const s = (data ?? null) as DashboardStats | null;
  const newMembers = (newest ?? []) as NewMemberRow[];

  const pendingReports = statsError ? null : s?.pending_reports ?? null;
  const pendingPhotos = photos.error ? null : photos.count;
  const openMessages = messages.error ? null : messages.count;
  const nothingWaiting =
    pendingReports === 0 && pendingPhotos === 0 && openMessages === 0;

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-[22px] font-semibold sm:text-[24px]">
          {t("dashboardTitle")}
        </h1>
        <AdminTabs />
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
          {t("needsYouTitle")}
        </h2>
        {[pendingReports, pendingPhotos, openMessages].includes(null) && (
          <QueueLoadError message={t("queueLoadFailed")} />
        )}
        {nothingWaiting ? (
          <p className="text-sm text-muted">{t("dashboardAllClear")}</p>
        ) : (
          <ul className="flex flex-col border-t border-border text-[14.5px]">
            {pendingReports !== 0 && (
              <QueueRow
                count={pendingReports ?? t("unavailable")}
                label={pendingReports === null ? t("reportsTitle") : t("queueReports", { count: pendingReports })}
                href="/admin/reports"
                where={t("reportsTitle")}
              />
            )}
            {pendingPhotos !== 0 && (
              <QueueRow
                count={pendingPhotos ?? t("unavailable")}
                label={pendingPhotos === null ? t("photosTitle") : t("queuePhotos", { count: pendingPhotos })}
                href="/admin/photos"
                where={t("photosTitle")}
              />
            )}
            {openMessages !== 0 && (
              <QueueRow
                count={openMessages ?? t("unavailable")}
                label={openMessages === null ? t("messagesTitle") : t("queueMessages", { count: openMessages })}
                href="/admin/messages"
                where={t("messagesTitle")}
              />
            )}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
          {t("communityHealthTitle")}
        </h2>
        <dl className="flex flex-wrap divide-x divide-border border-y border-border py-1 sm:flex-nowrap">
          <Figure value={s?.total_users ?? 0} label={t("statTotalUsers")} />
          <Figure
            value={s?.signups_this_week ?? 0}
            label={t("statSignupsThisWeek")}
          />
          <Figure
            value={s?.active_matches ?? 0}
            label={t("statActiveMatches")}
          />
          <Figure
            value={s?.verified_users ?? 0}
            label={t("statVerifiedUsers")}
          />
          <Figure
            value={s?.suspended_users ?? 0}
            label={t("statSuspendedUsers")}
          />
          <Figure value={s?.total_blocks ?? 0} label={t("statTotalBlocks")} />
        </dl>
      </section>

      {orphans && orphans.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
            {t("orphanLoginsTitle")}
          </h2>
          <p className="text-sm text-muted">{t("orphanLoginsIntro")}</p>
          <AdminOrphanLogins rows={orphans} locale={locale} />
        </section>
      )}

      {newMembers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
            {t("newestMembersTitle")}
          </h2>
          <ul className="flex flex-col border-t border-border text-[14px]">
            {newMembers.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2"
              >
                <Link
                  href={`/admin/profiles/${m.id}`}
                  className={`font-medium underline ${m.name ? "" : "text-muted"}`}
                >
                  <UserText>{m.name || t("unnamedUser")}</UserText>
                </Link>
                <span className="text-muted" dir="ltr">
                  <UserText>{m.email ?? "—"}</UserText>
                </span>
                {m.city && (
                  <span className="text-muted">
                    <UserText>{m.city}</UserText>
                  </span>
                )}
                {m.suspended && (
                  <span className="rounded-sm border border-clay/40 px-1.5 py-px text-[12px] text-clay">
                    {t("badgeSuspended")}
                  </span>
                )}
                {!m.suspended && !m.phone_verified && (
                  <span className="rounded-sm border border-border px-1.5 py-px text-[12px] text-muted">
                    {t("badgeUnverified")}
                  </span>
                )}
                <time
                  className="ms-auto text-[13px] text-muted tabular-nums"
                  dateTime={m.created_at}
                >
                  {new Date(m.created_at).toLocaleDateString(locale)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
