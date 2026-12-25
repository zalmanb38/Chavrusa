import RequestLoadError from "@/components/RequestLoadError";
import RequestHighlight from "@/components/RequestHighlight";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { requireActiveMember } from "@/lib/supabase/active-member";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import RespondButtons from "@/components/RespondButtons";
import UnblockButton from "@/components/UnblockButton";
import RemoveResolvedRequestButton from "@/components/RemoveResolvedRequestButton";
import UnmatchButton from "@/components/UnmatchButton";
import { MESSAGE_COLUMNS, unreadCount, type Message } from "@/lib/messages";
import { PROFILE_DETAIL_FIELDS } from "@/lib/browse-filters";
import { attachAgeRanges } from "@/lib/age-ranges";
import RequestSectionIcon from "@/components/RequestSectionIcon";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";
import CardMenu from "@/components/CardMenu";
import ProfileDetails, {
  ProfileLocation,
  type ProfileDetailFields,
} from "@/components/ProfileDetails";
import ProfileHandle from "@/components/ProfileHandle";
import ProfileNameButton from "@/components/ProfileNameButton";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import { signedPhotoUrl, type ProfilePhoto } from "@/lib/photos";
import RequestedSubjects from "@/components/RequestedSubjects";
import UserText from "@/components/UserText";
import { askedAgo } from "@/lib/asked-ago";
import WithdrawRequestButton from "@/components/WithdrawRequestButton";
import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/seo";

interface ProfileSummary {
  id: string;
  name: string;
  city: string;
}

/** The handle rides with the full profile, not with the summary rows. */
type RequesterHandle = { username: string };

/**
 * Every list on this page now carries the whole public profile, not just
 * a name — because every name on the page opens the fuller view of that
 * person, the same way a name does in Browse. It costs no extra round
 * trip: these are more columns of rows the page was already reading, and
 * RLS decides what comes back exactly as it does for Browse.
 */
type FullProfile = ProfileSummary & ProfileDetailFields & RequesterHandle;

interface IncomingRow {
  id: string;
  created_at: string;
  status: string;
  topics: string[] | null;
  requester: FullProfile;
}

interface OutgoingRow {
  id: string;
  created_at: string;
  status: string;
  topics: string[] | null;
  recipient: FullProfile;
}

interface MatchedRow {
  id: string;
  created_at: string;
  topics: string[] | null;
  requester: ProfileSummary;
  recipient: ProfileSummary;
}

interface BlockedRow {
  id: string;
  blocked: FullProfile;
}

/**
 * The head of one of the two sections the page is really about.
 *
 * Four sections used to carry equal weight, three of them usually empty.
 * Two do now — what is waiting for you, and who you learn with — and the
 * other two have moved to the quiet strip at the foot of the page.
 */
function SectionHead({
  kind,
  title,
  count,
  tone = "neutral",
}: {
  kind: "incoming" | "outgoing" | "matched" | "blocked";
  title: string;
  count: number | null;
  /** Chavrusas are what the page is for, so they lead in brass. */
  tone?: "neutral" | "warm";
}) {
  const warm = tone === "warm";
  return (
    <div
      className={`flex items-center gap-2.5 border-t-2 pt-4 ${
        warm ? "border-brass" : "border-border"
      }`}
    >
      <RequestSectionIcon
        kind={kind}
        className={`size-[18px] shrink-0 ${warm ? "text-brass" : "text-muted"}`}
      />
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {/* Shown at zero too: a section that states its count reads as a
          part of the product, where one that goes quiet reads unfinished. */}
      <span
        className={`text-[14px] ${warm && count !== null && count > 0 ? "text-brass-deep" : "text-muted"}`}
      >
        {count !== null && <>· {count}</>}
      </span>
    </div>
  );
}

/**
 * An empty section, said deliberately.
 *
 * The message sits beside its own icon at the start of the line rather
 * than floating in the middle of a wide rectangle, and where there is
 * something useful to do next, it carries the way there rather than
 * ending the sentence.
 */
function EmptyState({
  kind,
  children,
  action,
}: {
  kind: "incoming" | "outgoing" | "matched" | "blocked";
  children: React.ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    // items-start, and the words in their own column: on a narrow screen
    // a wrapping line used to push the icon onto a row of its own.
    <div className="flex max-w-[46em] items-start gap-3 py-2.5">
      <RequestSectionIcon
        kind={kind}
        className="mt-0.5 size-5 shrink-0 text-brass"
      />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-sm text-muted">{children}</p>
        {action && (
          <Link
            href={action.href}
            className="text-sm font-medium text-accent underline underline-offset-4 hover:text-brass-deep"
          >
            {action.label}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * The head of a column in the quiet strip.
 *
 * Small caps rather than a section heading: these two lists are
 * reference — what you have already done, and who you have shut out —
 * and they should read as a footnote to the page rather than as two more
 * things demanding an answer.
 */
function QuietHead({ title, count }: { title: string; count: number | null }) {
  return (
    <h2 className="flex items-baseline gap-2 text-[13px] font-semibold tracking-[0.08em] text-muted uppercase">
      {title}
      <span className="text-[13px] font-normal tracking-normal text-neutral-400 normal-case">
        {count !== null && <>· {count}</>}
      </span>
    </h2>
  );
}

/** One line in the quiet strip: who, and the one thing to know about it. */
const waitingDays = (createdAt: string) =>
  (Date.now() - new Date(createdAt).getTime()) / 86_400_000;

function QuietRow({
  children,
  trailing,
  below,
}: {
  children: React.ReactNode;
  trailing?: React.ReactNode;
  /** A full-width line under the row, for a second fact about it. */
  below?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border py-2.5 text-[14.5px]">
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        {children}
      </span>
      {trailing && (
        <span className="flex items-center gap-2 text-[13px] text-muted">
          {trailing}
        </span>
      )}
      {below && <div className="w-full">{below}</div>}
    </li>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: `${t("requests")} | ${SITE_NAME}`, robots: { index: false, follow: true } };
}

export default async function RequestsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Requests");
  const tSafety = await getTranslations("Safety");
  // The way out of an empty section is Browse, and it already has an
  // approved label there — reused rather than written again here.
  const tHome = await getTranslations("Home");
  const tNav = await getTranslations("Nav");

  await requireActiveMember(locale);
  const { supabase, user } = await getRequestAuth();

  if (!user) {
    redirect({ href: "/login", locale });
  }
  const userId = user!.id;

  const [{ data: incoming, error: incomingError }, { data: outgoing, error: outgoingError }, { data: matched, error: matchedError }, { data: blocked, error: blockedError }] =
    await Promise.all([
      supabase
        .from("connect_requests")
        .select(
          `id, created_at, status, topics, requester:requester_id(${PROFILE_DETAIL_FIELDS})`,
        )
        .eq("recipient_id", userId)
        .in("status", ["pending", "admin_resolved"])
        .order("created_at", { ascending: false }),
      supabase
        .from("connect_requests")
        .select(
          `id, created_at, status, topics, recipient:recipient_id(${PROFILE_DETAIL_FIELDS})`,
        )
        .eq("requester_id", userId)
        .in("status", ["pending", "admin_resolved"])
        .order("created_at", { ascending: false }),
      supabase
        .from("connect_requests")
        .select(
          `id, created_at, topics, requester:requester_id(id, name, city), recipient:recipient_id(id, name, city)`,
        )
        .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
        .eq("status", "accepted")
        .order("created_at", { ascending: false }),
      supabase
        .from("blocks")
        .select(`id, blocked:blocked_id(${PROFILE_DETAIL_FIELDS})`)
        .eq("blocker_id", userId)
        .order("created_at", { ascending: false }),
    ]);

  // Filter out rows whose embedded profile came back null. This happens
  // when the other side of a request/match/block is a profile RLS hides
  // from us (most commonly: they blocked us after the row was created) —
  // reading .name off a null embed would otherwise crash the page.
  const incomingRows = ((incoming ?? []) as unknown as IncomingRow[]).filter(
    (row) => row.requester,
  );
  const outgoingRows = ((outgoing ?? []) as unknown as OutgoingRow[]).filter(
    (row) => row.recipient,
  );
  const matchedRows = ((matched ?? []) as unknown as MatchedRow[]).filter(
    (row) => row.requester && row.recipient,
  );
  const blockedRows = ((blocked ?? []) as unknown as BlockedRow[]).filter(
    (row) => row.blocked,
  );

  // Age ranges come from the protected view (see src/lib/age-ranges.ts).
  await attachAgeRanges(supabase, [
    ...incomingRows.map((r) => r.requester),
    ...outgoingRows.map((r) => r.recipient),
    ...blockedRows.map((r) => r.blocked),
  ]);

  // Unread counts per match. One query for every thread rather than one
  // per row: a handful of chavrusas shouldn't cost a handful of round trips.
  const matchIds = matchedRows.map((row) => row.id);
  const { data: threadMessages, error: unreadError } = matchIds.length
    ? await supabase
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .in("connect_request_id", matchIds)
        .is("read_at", null)
    : { data: [], error: null };

  // Photos for the people asking. RLS releases an approved photo to the
  // recipient of a pending request (0037), so this query returns a row
  // only where we are entitled to one — the same "ask and see what comes
  // back" shape the match page uses, rather than a second entitlement
  // check written here.
  const pendingRequesterIds = incomingRows
    .filter((row) => row.status === "pending")
    .map((row) => row.requester.id);

  const { data: requesterPhotos } = pendingRequesterIds.length
    ? await supabase
        .from("profile_photos")
        .select("id, storage_path, status")
        .in("id", pendingRequesterIds)
        .eq("status", "approved")
    : { data: [] };

  // Signing is a network call each, so they go together rather than one
  // after another down the list.
  const photoRows = (requesterPhotos ?? []) as unknown as Pick<
    ProfilePhoto,
    "id" | "storage_path" | "status"
  >[];
  const signed = await Promise.all(
    photoRows.map(async (row) => [row.id, await signedPhotoUrl(row.storage_path)] as const),
  );
  const photoByRequester = new Map<string, string>(
    signed.filter((pair): pair is readonly [string, string] => !!pair[1]),
  );

  const unreadByMatch = new Map<string, number>();
  for (const row of matchedRows) {
    const forThread = ((threadMessages ?? []) as unknown as Message[]).filter(
      (m) => m.connect_request_id === row.id,
    );
    unreadByMatch.set(row.id, unreadCount(forThread, userId));
  }

  const waiting = incomingRows.filter((row) => row.status === "pending").length;
  const monthName = new Intl.DateTimeFormat(locale, { month: "long" });

  // A reading column, not the whole desktop. Every list on this page is
  // one line per person, and a line that runs 1240px wide puts the name
  // and the thing you do about it at opposite ends of the screen.
  return (
    <>
      <RequestHighlight />
      <PageMasthead
        src={MASTHEAD_PHOTOS.requests}
        width="wide"
        priority
        className="flex flex-col gap-1.5"
      >
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {t("title")}
        </h1>
        {/*
          What somebody comes to this page to find out, said in one line
          before they have read anything else. A strip of four counts
          answered it too, but it answered three questions nobody asked
          alongside the one they did, and it did it in the same breath as
          offering to navigate somewhere. Only shown when the answer is
          yes — a line saying nothing is waiting is a line about nothing.
        */}
        {!incomingError && waiting > 0 && (
          <p className="text-[15px] font-semibold text-brass-deep">
            {t("waitingLede", { count: waiting })}
          </p>
        )}
      </PageMasthead>

      <div className="mx-auto flex w-full max-w-[1240px] flex-col px-6 pt-6 pb-10 sm:px-11 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-10">
        <section id="requests-incoming" className="flex scroll-mt-20 flex-col gap-3">
          <SectionHead
            kind="incoming"
            title={t("incomingTitle")}
            count={incomingError ? null : incomingRows.length}
          />
          {incomingError ? <RequestLoadError message={t("loadFailed")} /> : incomingRows.length === 0 ? (
            <EmptyState
              kind="incoming"
              action={{ href: "/browse", label: tHome("browseChavrusas") }}
            >
              {t("noIncoming")}
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {incomingRows.map((row) => {
                const asked = askedAgo(row.created_at);
                return (
                  <li
                    key={row.id}
                    id={`request-${row.id}`}
                    /*
                      One row per person: photo, who they are, what they
                      want to learn, and the answer. On a phone the two
                      buttons take the full width of the row underneath
                      rather than squeezing the name into a column.
                    */
                    className="royal-card flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4 sm:max-w-2xl sm:flex-nowrap lg:max-w-none"
                  >
                    {photoByRequester.has(row.requester.id) ? (
                      /* Signed Supabase URLs are short-lived and
                         host-specific, so they don't fit next/image's
                         remotePatterns model. */
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoByRequester.get(row.requester.id)}
                        alt=""
                        className="size-12 shrink-0 rounded-2xl object-cover"
                      />
                    ) : (
                      <PhotoPlaceholder className="size-12 shrink-0" />
                    )}

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        {/* The name is the way in to everything the row
                            doesn't have space for — level, languages,
                            when they are free, what they wrote about
                            themselves — without leaving the page. */}
                        <ProfileNameButton
                          profile={row.requester}
                          name={row.requester.name}
                          photoUrl={photoByRequester.get(row.requester.id) ?? null}
                          className="text-[17px] leading-tight font-semibold"
                        />
                        <ProfileHandle
                          username={row.requester.username}
                          className="text-[13px]"
                        />
                        <span className="text-[13px] text-muted">
                          <ProfileLocation profile={row.requester} />
                        </span>
                        <span className="text-[13px] text-neutral-400">
                          {t(asked.key, { count: asked.count })}
                        </span>
                      </div>

                      {/* The same short form Browse shows, rather than every
                          answer on the profile: the decision here is whether
                          to say yes, and the name above carries the rest. */}
                      <ProfileDetails profile={row.requester} compact fullBlurb />

                      {row.status === "pending" && (
                        <RequestedSubjects
                          variant="incoming"
                          topics={row.topics}
                          senderTopics={row.requester.topics}
                        />
                      )}
                    </div>

                    <div className="w-full shrink-0 sm:w-auto sm:pt-0.5">
                      {row.status === "admin_resolved" ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-sm text-muted">
                            {t("adminResolved")}
                          </span>
                          <RemoveResolvedRequestButton requestId={row.id} />
                        </div>
                      ) : (
                        <RespondButtons requestId={row.id} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          id="requests-matched"
          className="mt-9 flex scroll-mt-20 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0"
        >
          <SectionHead
            kind="matched"
            tone="warm"
            title={t("matchedTitle")}
            count={matchedError ? null : matchedRows.length}
          />
          {!matchedError && unreadError && <RequestLoadError message={t("loadFailed")} />}
          {matchedError ? <RequestLoadError message={t("loadFailed")} /> : matchedRows.length === 0 ? (
            <EmptyState
              kind="matched"
              action={{ href: "/browse", label: tHome("browseChavrusas") }}
            >
              {t("noMatched")}
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {matchedRows.map((row) => {
                const other =
                  row.requester.id === userId ? row.recipient : row.requester;
                const unread = unreadByMatch.get(row.id) ?? 0;
                return (
                  <li
                    key={row.id}
                    className="royal-card flex flex-wrap items-start gap-3 px-4 py-3 sm:max-w-2xl lg:max-w-none"
                  >
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brass-tint text-[17px] font-semibold text-brass-deep"
                    >
                      {other.name.trim().charAt(0).toUpperCase()}
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {/* Their page, not a dialog: once you are learning
                            together there is more about them than a
                            summary — their full name, their photo, the
                            thread and the times you have arranged. */}
                        <Link
                          href={`/matches/${row.id}`}
                          className="text-[17px] leading-tight font-medium underline-offset-4 hover:text-brass hover:underline"
                        >
                          <UserText>{other.name}</UserText>
                        </Link>
                        {/* Beside the name rather than in the action
                            column: unread messages are a fact about the
                            person, not a third button. */}
                        {!unreadError && unread > 0 && (
                          <span className="bg-brass-tint px-2 py-0.5 text-[13px] font-semibold text-brass-deep">
                            {t("unreadCount", { count: unread })}
                          </span>
                        )}
                      </div>
                      <p className="text-[13.5px] text-muted">
                        {other.city && (
                          <>
                            <UserText>{other.city}</UserText> ·{" "}
                          </>
                        )}
                        {t("chavrusaSince", {
                          month: monthName.format(new Date(row.created_at)),
                        })}
                      </p>
                      <RequestedSubjects variant="accepted" topics={row.topics} />
                    </div>

                    {/* One action, and the rare one behind the dots —
                        Unmatch used to sit under the way through to the
                        person at nearly the same weight. */}
                    <div className="flex w-full items-center justify-end gap-1 border-t border-border pt-2.5">
                      <Link
                        href={`/matches/${row.id}`}
                        className="bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
                      >
                        {t("open")}
                      </Link>
                      <CardMenu label={tNav("menu")}>
                        <UnmatchButton
                          requestId={row.id}
                          partnerName={other.name}
                        />
                      </CardMenu>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/*
          The footnote of the page: what you have already sent, and who
          you have blocked. Both were full sections with their own rules
          and their own empty states, and between them they filled a
          screen to report that nothing had happened. Side by side on a
          wide screen, one under the other on a phone.
        */}
        <section id="requests-outgoing" className="mt-9 flex scroll-mt-20 flex-col gap-3 lg:col-start-1">
            <SectionHead kind="outgoing" title={t("outgoingTitle")} count={outgoingError ? null : outgoingRows.length} />
            {outgoingError ? <RequestLoadError message={t("loadFailed")} /> : outgoingRows.length === 0 ? (
              <EmptyState kind="outgoing">{t("noOutgoing")}</EmptyState>
            ) : (
              <ul className="royal-card flex flex-col px-4 [&>li:first-child]:border-t-0">
                {outgoingRows.map((row) => (
                  <QuietRow
                    key={row.id}
                    below={
                      <>
                        <RequestedSubjects variant="outgoing" topics={row.topics} />
                        {row.status === "pending" && waitingDays(row.created_at) >= 21 && (
                          <p className="pt-1 text-[13px] text-muted">{t("noReplyHint")}</p>
                        )}
                      </>
                    }
                    trailing={
                      row.status === "admin_resolved" ? (
                        <>
                          <span>{t("adminResolved")}</span>
                          <RemoveResolvedRequestButton requestId={row.id} />
                        </>
                      ) : (
                        <>
                          <span>{t("pending")}</span>
                          <WithdrawRequestButton requestId={row.id} />
                        </>
                      )
                    }
                  >
                    <ProfileNameButton
                      profile={row.recipient}
                      name={row.recipient.name}
                      className="font-medium"
                    />
                    {row.recipient.city && (
                      <span className="text-[13px] text-muted">
                        · <UserText>{row.recipient.city}</UserText>
                      </span>
                    )}
                  </QuietRow>
                ))}
              </ul>
            )}
        </section>

          <section id="requests-blocked" className="mt-9 scroll-mt-20 border-t border-border pt-5 lg:col-span-2">
            <QuietHead
              title={tSafety("blockedSectionTitle")}
              count={blockedError ? null : blockedRows.length}
            />
            {blockedError ? <RequestLoadError message={t("loadFailed")} /> : blockedRows.length === 0 ? (
              <p className="pt-2.5 text-sm text-neutral-400">
                {tSafety("noBlocked")}
              </p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {blockedRows.map((row) => (
                  <QuietRow
                    key={row.id}
                    trailing={<UnblockButton blockId={row.id} />}
                  >
                    <ProfileNameButton
                      profile={row.blocked}
                      name={row.blocked.name}
                      className="font-medium"
                    />
                    {row.blocked.city && (
                      <span className="text-[13px] text-muted">
                        · <UserText>{row.blocked.city}</UserText>
                      </span>
                    )}
                  </QuietRow>
                ))}
              </ul>
            )}
          </section>
      </div>
    </>
  );
}
