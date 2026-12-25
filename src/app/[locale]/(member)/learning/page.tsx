import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import { describeRow } from "@/lib/learning-center/display";
import { browseHrefForTopic, topicForWork } from "@/lib/learning-center/matching";
import { requireMember } from "@/lib/learning-center/page";
import { libraryProjection, loadPlans, loadProgramPrefs, loadSettings, loadShelf } from "@/lib/learning-center/server";
import { learningPlansEnabled } from "@/lib/learning-center/flag";
import { continueLearning, recentFirst, type ShelfRow } from "@/lib/learning-center/shelf";
import { resolveKey } from "@/lib/learning-center/item-key";
import { pageMetadata } from "@/lib/seo";
import { aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";
import { topicTitle } from "@/lib/topic-names";
import { isTopicKey } from "@/lib/profile-options";
import TodayLearning from "@/components/learning/TodayLearning";
import TodayZone from "@/components/learning/TodayZone";
import { calendarProvider } from "@/lib/today-learning/provider";
import { civilDateIn, type TodaySchedule } from "@/lib/today-learning/schedule";
import { dayNav, parseAnyDate, sameDay } from "@/lib/today-learning/zone";
import { programLinks, type ProgramLinks } from "@/lib/today-learning/links";
import { loadLibrary } from "@/lib/library/data";
import { LIVE } from "@/lib/library/livestructures";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<{ d?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Learning" });
  return pageMetadata({ locale, path: "/learning", title: t("metaTitle"), description: t("metaDescription"), noindex: true });
}

/** A session time in the member's saved time zone (server time would be wrong for almost everyone). */
function formatSession(locale: string, timeZone: string, iso: string): string {
  const when = new Date(iso);
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(when);
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(when);
  }
}

interface UpcomingSession { id: string; scheduled_at: string; connect_request_id: string }

export default async function LearningOverview({ params, searchParams }: Props) {
  const { locale } = await params;
  const { d: dParam } = (await searchParams) ?? {};
  setRequestLocale(locale);
  const { supabase, user } = await requireMember(locale, "/learning");
  const t = await getTranslations("Learning");
  const tz = await getTranslations("TodayLearning");
  const tp = await getTranslations("Plans");
  const projection = libraryProjection();

  const nowIso = new Date().toISOString();
  const [shelf, settings, programPrefs, settingsRow, sessionsRes, pendingRes, unreadRes] = await Promise.all([
    loadShelf(supabase, user.id),
    loadSettings(supabase, user.id),
    loadProgramPrefs(supabase, user.id),
    supabase.from("learning_settings").select("id").eq("id", user.id).maybeSingle(),
    supabase.from("study_sessions").select("id, scheduled_at, connect_request_id, connection:connect_request_id!inner(requester_id, recipient_id)").eq("status", "confirmed").eq("connection.status", "accepted").or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`, { referencedTable: "connection" }).gte("scheduled_at", nowIso).order("scheduled_at", { ascending: true }).limit(3),
    supabase.from("connect_requests").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).eq("status", "pending"),
    supabase.from("messages").select("id, connection:connect_request_id!inner(requester_id, recipient_id)", { count: "exact", head: true }).neq("sender_id", user.id).is("read_at", null).eq("connection.status", "accepted").or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`, { referencedTable: "connection" }),
  ]);

  // Partner names: two small reads instead of a join, so each is plain RLS.
  const sessions = (sessionsRes.data ?? []) as UpcomingSession[];
  const partnerName = new Map<string, string>();
  if (sessions.length) {
    const { data: reqs } = await supabase.from("connect_requests").select("id, requester_id, recipient_id").in("id", sessions.map((s) => s.connect_request_id));
    const otherIds = new Map<string, string>();
    for (const r of (reqs ?? []) as { id: string; requester_id: string; recipient_id: string }[]) {
      otherIds.set(r.id, r.requester_id === user.id ? r.recipient_id : r.requester_id);
    }
    const { data: people } = await supabase.from("profiles").select("id, name").in("id", [...new Set(otherIds.values())]);
    const names = new Map(((people ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
    for (const [reqId, otherId] of otherIds) partnerName.set(reqId, names.get(otherId) ?? "");
  }

  // Today's Learning. A saved time zone decides the date; without one the browser's date arrives as ?d= (see TodayZoneSync).
  const settingsSaved = Boolean(settingsRow.data);
  // ?d= names the day being viewed. The saved time zone still decides what "today" is, and a member with no saved zone
  // gets the browser's date once through TodayZone; nothing here changes a saved zone or the Israel/Diaspora choice.
  const viewParam = parseAnyDate(Array.isArray(dParam) ? dParam[0] : dParam);
  const needsZoneSync = !settingsSaved && !viewParam;
  const todayCivil = civilDateIn(new Date(nowIso), settingsSaved ? settings.timezone : "UTC");
  const viewed = viewParam ?? todayCivil;
  const nav = dayNav(viewed, todayCivil, settingsSaved);
  // A saved zone knows today, so stepping onto it drops the parameter; with no saved zone the browser date is added by TodayZone.
  const dayHref = (iso: string | null) => {
    if (!iso) return null;
    const c = parseAnyDate(iso);
    return c && settingsSaved && sameDay(c, todayCivil) ? "/learning" : `/learning?d=${iso}`;
  };
  const dayNavProps = { prev: dayHref(nav.prev), next: dayHref(nav.next), today: nav.away ? "/learning" : null };
  let today: TodaySchedule | null = null;
  try {
    today = calendarProvider.scheduleFor(viewed, settings.location);
  } catch (error) {
    console.error("today's learning failed", error instanceof Error ? error.message : "unknown");
  }

  // Exact Chabad.org destinations from the Library's verified tables; anything not in them falls back to the publisher's page.
  const noLinks: ProgramLinks = { tehillimMonthly: null, tehillimWeekly: null, tanya: null, dafYomi: null, mishnahYomi: null };
  const lib = loadLibrary();
  const links = today && lib ? programLinks({ works: lib.projection.works, chabad: LIVE.chabad, withdrawn: lib.withdrawn }, today) : noLinks;

  const statuses = { saved: t("statusSaved"), learning: t("statusLearning"), done: t("statusDone") };
  const entry = (row: ShelfRow) => describeRow(row, projection, locale, t);
  const resuming = continueLearning(shelf).map((r) => ({ row: r, e: entry(r) }));
  const latest = recentFirst(shelf).filter((r) => !resuming.some((x) => x.row.id === r.id)).slice(0, 5).map((r) => ({ row: r, e: entry(r) }));

  // A subject to offer a chavrusa search for: the first shelf item that maps to one.
  let suggestedTopic: string | null = null;
  if (projection) {
    for (const r of recentFirst(shelf)) {
      const item = resolveKey(r.item_key, projection);
      const topic = item?.work ? topicForWork(item.work) : null;
      if (topic && isTopicKey(topic)) { suggestedTopic = topic; break; }
    }
  }

  // A read that failed is shown as unknown, never as "none".
  const pending = pendingRes.error ? null : (pendingRes.count ?? 0);
  const unread = unreadRes.error ? null : (unreadRes.count ?? 0);
  const he = locale === "he";
  const card = "rounded-2xl border border-t-[3px] border-[rgba(196,143,42,.42)] border-t-[#c48f2a] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.07)]";
  const ai = aiChavrusaOffered(user.id);
  const pill = "inline-flex min-h-11 items-center rounded-full px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

  const chevron = <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-[#c48f2a] rtl:-scale-x-100"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  // The whole row is the link (an exact page, or the member's own Library), so there is no separate "Open".
  const miniRow = ({ row, e }: { row: ShelfRow; e: ReturnType<typeof entry> }) => {
    const rowClass = "tl-row flex min-h-11 items-center gap-3 rounded-xl border border-[#e1e5ec] border-s-[3px] border-s-[#c48f2a] bg-white px-3.5 py-2";
    const inner = (
      <>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold uppercase tracking-[0.14em] text-[#7a5713] rtl:tracking-normal">{e.kindLabel}</span>
          <span className="block leading-snug">
            {e.hebrew ? <span lang="he" className="me-2 font-serif text-[18px] font-bold text-[#0e2445]">{e.hebrew}</span> : null}
            {e.hebrew ? (he ? null : <span className="sr-only"> {e.latin}</span>) : <bdi className="text-[15.5px] font-semibold text-[#1b2430]">{e.latin}</bdi>}
          </span>
          {e.detail ? <span className="block text-[13.5px] text-[#55657c]"><bdi>{e.detail}</bdi></span> : null}
        </span>
        <span className="rounded-full border border-[#d9dee6] bg-[#f4f6fa] px-3 py-0.5 text-[13px] font-semibold text-[#0e2445]">{statuses[row.status]}</span>
      </>
    );
    return (
      <li key={row.id}>
        {e.available && e.href ? (
          e.external ? (
            <a href={e.href} target="_blank" rel="noopener noreferrer" className={rowClass}>{inner}{chevron}<span className="sr-only"> {t("open")} ↗</span></a>
          ) : (
            <Link href={e.href} className={rowClass}>{inner}{chevron}</Link>
          )
        ) : (
          <div className={rowClass}>{inner}<span className="text-[13.5px] text-[#6b4c10]">{t("unavailable")}</span></div>
        )}
      </li>
    );
  };

  // A plan read that fails must never take the overview down with it.
  const plans = learningPlansEnabled() ? await loadPlans(supabase, user.id).catch(() => null) : null;
  const activePlan = plans?.state === "ok" ? plans.plans.find((p) => p.status === "active") ?? null : null;
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="overview" title={t("title")} />
      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">

        {!settingsSaved ? (
          <TodayZone
            needsDate={needsZoneSync}
            location={settings.location}
            weekStartsOn={settings.week_starts_on}
            labels={{ prompt: tz("zonePrompt", { zone: "{zone}" }), save: tz("zoneSave"), notNow: tz("zoneNotNow"), failed: tz("zoneFailed") }}
          />
        ) : null}
        <div className="mt-3">
          {today ? (
            <TodayLearning schedule={today} locale={locale} changeHref="/learning/settings" zone={settingsSaved ? settings.timezone : null} links={links} prefs={programPrefs} nav={dayNavProps} />
          ) : (
            <p className={card}>{tz("unavailable")}</p>
          )}
        </div>

        {ai ? (
          <section aria-labelledby="ai-h" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[rgba(196,143,42,.55)] bg-white px-4 py-2 shadow-[0_6px_18px_rgba(14,36,69,.05)]">
            <span aria-hidden="true" className="text-[18px] text-[#c48f2a]">✦</span>
            <p className="min-w-0 flex-1 text-[14.5px] leading-snug text-[#55657c]">
              <strong id="ai-h" className="font-serif text-[16px] font-bold text-[#0e2445]">{tz("aiTitle")}</strong>
              <span aria-hidden="true"> — </span>
              {tz("aiSub")}
            </p>
            <Link href="/ai-chavrusa" className={`${pill} min-h-10 shrink-0 border border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{tz("aiGo")}</Link>
          </section>
        ) : null}

        <div className="mt-3 grid gap-3 lg:grid-cols-[1.45fr_1fr]">
          <div className="grid content-start gap-3">
            {plans?.state === "ok" ? (
              <section aria-labelledby="plans-h" className={card}>
                <h2 id="plans-h" className="tl-rule font-serif text-xl font-bold text-[#0e2445]">{tp("title")}</h2>
                {activePlan ? null : <p className="mt-2 text-[15px] text-[#55657c]">{plans.plans.length ? tp("intro") : tp("empty")}</p>}
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  {activePlan ? <Link href={`/learning/plans/${activePlan.id}`} className={`${pill} bg-[#0e2445] text-white hover:bg-[#143765]`}><bdi>{activePlan.title}</bdi></Link> : null}
                  <Link href={plans.plans.length ? "/learning/plans" : "/learning/plans/new"} className={`${pill} border border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{plans.plans.length ? tp("title") : tp("create")}</Link>
                </p>
              </section>
            ) : null}
            {resuming.length ? (
              <section aria-labelledby="continue-h" className={card}>
                <h2 id="continue-h" className="tl-rule font-serif text-xl font-bold text-[#0e2445]">{t("continueH")}</h2>
                <ul className="mt-2 grid gap-2">{resuming.map(miniRow)}</ul>
              </section>
            ) : null}

            <section aria-labelledby="shelf-h" className={card}>
              <h2 id="shelf-h" className="tl-rule font-serif text-xl font-bold text-[#0e2445]">{t("shelfH")}</h2>
              {shelf.length ? (
                <>
                  <ul className="mt-2 grid gap-2">{latest.map(miniRow)}</ul>
                  <p className="mt-4"><Link href="/learning/shelf" className={`${pill} bg-[#0e2445] text-white hover:bg-[#143765]`}>{t("shelfViewAll")}</Link></p>
                </>
              ) : (
                <div className="mt-2">
                  <p className="text-[15px] text-[#55657c]">{t("shelfEmpty")}</p>
                  <p className="mt-2 flex flex-wrap gap-2"><Link href="/learning/shelf" className={`${pill} border border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{t("tabShelf")}</Link><Link href="/library" className={`${pill} bg-[#0e2445] text-white hover:bg-[#143765]`}>{t("browseLibrary")}</Link></p>
                </div>
              )}
            </section>
          </div>

          <aside aria-labelledby="chav-h" className={`${card} content-start self-start`}>
            <h2 id="chav-h" className="tl-rule font-serif text-xl font-bold text-[#0e2445]">{t("chavrusaH")}</h2>
            <h3 className="mt-4 text-[14px] font-semibold uppercase tracking-[0.14em] text-[#7a5713]">{t("upcomingH")}</h3>
            {sessions.length ? (
              <ul className="mt-2 grid gap-2">
                {sessions.map((s) => (
                  <li key={s.id}>
                    <Link href={`/matches/${s.connect_request_id}`} className="block min-h-11 rounded-lg border border-[#e1e5ec] px-3 py-2 hover:border-[#c48f2a]">
                      <span className="block text-[15.5px] font-semibold text-[#0e2445]">
                        <time dateTime={s.scheduled_at}>{formatSession(locale, settings.timezone, s.scheduled_at)}</time>
                      </span>
                      {partnerName.get(s.connect_request_id) ? <span className="block text-[14px] text-[#55657c]">{t("withPartner", { name: partnerName.get(s.connect_request_id) as string })}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[15.5px] text-[#55657c]">{sessionsRes.error ? "—" : t("noUpcoming")}</p>
            )}
            <ul className="mt-5 grid gap-1 text-[15.5px] text-[#1b2430]">
              <li>{pending === null ? `${t("openRequests")}: —` : t("pendingRequests", { count: pending })}</li>
              {unread === null ? null : <li>{t("unreadMessages", { count: unread })}</li>}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/requests" className={`${pill} border border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{t("openRequests")}</Link>
              <Link href={browseHrefForTopic(suggestedTopic)} className={`${pill} bg-[#0e2445] text-white hover:bg-[#143765]`}>
                {suggestedTopic && isTopicKey(suggestedTopic) ? t("findChavrusaFor", { subject: topicTitle(suggestedTopic, locale) }) : t("findChavrusa")}
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
