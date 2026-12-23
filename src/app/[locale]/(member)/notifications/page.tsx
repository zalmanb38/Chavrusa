import { getTranslations, setRequestLocale } from "next-intl/server";
import { isSuspendedMember } from "@/lib/supabase/active-member";
import { Link, redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  loadNotifications,
  notificationHref,
  type NotificationItem,
} from "@/lib/in-app-notifications";
import LocalDateTime from "@/components/LocalDateTime";
import NotificationIcon from "@/components/NotificationIcon";
import { loadRecentActivity, MAX_ACTIVITY, type ActivityItem } from "@/lib/recent-activity";
import { markActivityRead } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("InAppNotifications");
  return { title: t("title") };
}

// First-strong isolates keep a Latin name (or a time) from reordering a
// Hebrew sentence, and the reverse.
const isolate = (s: string) => `\u2068${s}\u2069`;

// The time is a client component, so the sentence is written with a slot
// and split around it rather than interpolated as text.
const TIME_SLOT = "\uE000";
function UpcomingText({ line, at, locale }: { line: string; at: string; locale: string }) {
  const [before, after = ""] = line.split(TIME_SLOT);
  return (
    <>
      {before}
      <bdi><LocalDateTime iso={at} locale={locale} weekday /></bdi>
      {after}
    </>
  );
}

function Row({ item, newLabel, children }: { item: NotificationItem; newLabel: string; children: React.ReactNode }) {
  return (
    <li>
      <Link
        href={notificationHref(item)}
        className="flex items-center gap-3 border-b border-border px-1 py-3 hover:bg-slate-100 focus-visible:bg-slate-100"
      >
        <span className="relative shrink-0">
          <NotificationIcon kind={item.kind} className="size-5 text-brass" />
          {item.fresh && (
            <>
              <span aria-hidden="true" className="absolute -end-1 -top-1 size-2 rounded-full bg-brass ring-2 ring-background" />
              <span className="sr-only">{newLabel}. </span>
            </>
          )}
        </span>
        <span className="min-w-0 flex-1 text-[15px]">{children}</span>
        <span aria-hidden="true" className="text-muted rtl:rotate-180">›</span>
      </Link>
    </li>
  );
}

const DATE_ONLY_KINDS = new Set(["series_skipped", "series_week_restored"]);
const TIMED_KINDS = new Set(["session_confirmed", "session_rescheduled", "session_cancelled", "series_moved"]);

function ActivityText({ item, line, locale }: { item: ActivityItem; line: string; locale: string }) {
  const [before, after = ""] = line.split(TIME_SLOT);
  let when: React.ReactNode = null;
  if (TIMED_KINDS.has(item.kind) && item.detailAt) {
    when = <bdi><LocalDateTime iso={item.detailAt} locale={locale} weekday /></bdi>;
  } else if (DATE_ONLY_KINDS.has(item.kind) && item.detailDate) {
    // A calendar date, not an instant: always read in UTC so it never slips a day.
    const text = new Intl.DateTimeFormat(locale, { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
      .format(new Date(`${item.detailDate}T00:00:00Z`));
    when = <bdi>{text}</bdi>;
  }
  return (
    <>
      {before}
      {when}
      {after}
    </>
  );
}

export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // A suspended member sees only the suspension screen: fetch nothing about anyone else.
  if (await isSuspendedMember()) return null;
  const t = await getTranslations("InAppNotifications");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect({ href: "/login", locale });

  const [result, activity] = await Promise.all([
    loadNotifications(supabase, user!.id),
    loadRecentActivity(supabase, user!.id),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-[46rem] flex-col gap-6 px-6 py-6 sm:px-14">
      <h1 className="text-[1.5rem] font-semibold">{t("title")}</h1>

      {result.status === "unavailable" ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-border px-4 py-3 text-[15px]">
          <span>{t("error")}</span>
          {/* A full page load, so the navigation bar (and its bell) is read again too. */}
          <a href={`/${locale}/notifications`} className="underline underline-offset-4">{t("retry")}</a>
        </div>
      ) : (
        <>
          <section aria-labelledby="needs-h" className="flex flex-col gap-1">
            <h2 id="needs-h" className="border-t-2 border-brass pt-3 text-[17px] font-semibold">
              {t("needsTitle")}
            </h2>
            {result.needs.length === 0 ? (
              <p className="flex flex-wrap items-baseline gap-x-3 py-2 text-[15px] text-muted">
                <span>{t("caughtUp")}</span>
                <Link href="/browse" className="text-foreground underline underline-offset-4">{t("browse")}</Link>
              </p>
            ) : (
              <ul>
                {result.needs.map((item) => {
                  const name = isolate(item.name);
                  return (
                    <Row key={item.key} item={item} newLabel={t("newItem")}>
                      {item.kind === "request" && t("requestRow", { name })}
                      {item.kind === "message" && t("messageRow", { name, count: item.count ?? 1 })}
                      {item.kind === "session" && (
                        <>
                          {t("sessionRow", { name })}
                          {/* A weekly time has no single date to show. */}
                          {item.at && (
                            <bdi className="block text-[13px] text-muted"><LocalDateTime iso={item.at} locale={locale} weekday /></bdi>
                          )}
                        </>
                      )}
                    </Row>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="up-h" className="flex flex-col gap-1">
            <h2 id="up-h" className="border-t-2 border-border pt-3 text-[17px] font-semibold">
              {t("upcomingTitle")}
            </h2>
            {result.upcoming.length === 0 ? (
              <p className="py-2 text-[15px] text-muted">{t("noUpcoming")}</p>
            ) : (
              <ul>
                {result.upcoming.map((item) => (
                  <Row key={item.key} item={item} newLabel={t("newItem")}>
                    <UpcomingText line={t("upcomingRow", { name: isolate(item.name), time: TIME_SLOT })} at={item.at!} locale={locale} />
                  </Row>
                ))}
              </ul>
            )}
          </section>

          {activity.status !== "off" && (
            <section aria-labelledby="recent-h" className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-4 border-t-2 border-border pt-3">
                <h2 id="recent-h" className="text-[17px] font-semibold">{t("recentTitle")}</h2>
                {activity.status === "ok" && activity.items.some((i) => i.unread) && (
                  <form action={markActivityRead}>
                    {activity.items.filter((i) => i.unread).slice(0, MAX_ACTIVITY).map((i) => (
                      <input key={i.id} type="hidden" name="id" value={i.id} />
                    ))}
                    <button type="submit" className="text-[14px] underline underline-offset-4">{t("markAll")}</button>
                  </form>
                )}
              </div>
              {activity.status === "unavailable" ? (
                <p role="alert" className="py-2 text-[15px] text-muted">{t("recentUnavailable")}</p>
              ) : activity.items.length === 0 ? (
                <p className="py-2 text-[15px] text-muted">{t("recentEmpty")}</p>
              ) : (
                <ul>
                  {activity.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/matches/${item.connectionId}#sessions`}
                        className="flex items-center gap-3 border-b border-border px-1 py-3 hover:bg-slate-100 focus-visible:bg-slate-100"
                      >
                        <span className="relative shrink-0">
                          <NotificationIcon kind="upcoming" className="size-5 text-brass" />
                          {item.unread && (
                            <>
                              <span aria-hidden="true" className="absolute -end-1 -top-1 size-2 rounded-full bg-brass ring-2 ring-background" />
                              <span className="sr-only">{t("newItem")}. </span>
                            </>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 text-[15px]">
                          <ActivityText
                            item={item}
                            locale={locale}
                            line={t(`a_${item.kind}`, { name: isolate(item.name), when: TIME_SLOT })}
                          />
                        </span>
                        <span aria-hidden="true" className="text-muted rtl:rotate-180">›</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <p className="text-[14px]">
            <Link href="/profile#sec-notifications" className="underline underline-offset-4">{t("settings")}</Link>
          </p>
        </>
      )}
    </main>
  );
}
