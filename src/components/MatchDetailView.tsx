"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import SessionCard from "@/components/SessionCard";
import ProposeSessionForm from "@/components/ProposeSessionForm";
import RecurringSeder, { type SederExceptionRow, type SederSeriesRow, type SederSuggestionRow } from "@/components/RecurringSeder";
import ReportButton from "@/components/ReportButton";
import RequestedSubjects from "@/components/RequestedSubjects";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import ProfileHandle from "@/components/ProfileHandle";
import UnmatchButton from "@/components/UnmatchButton";
import MessageThread from "@/components/MessageThread";
import CardMenu from "@/components/CardMenu";
import type { Message } from "@/lib/messages";
import ProfileDetails, {
  type ProfileDetailFields,
} from "@/components/ProfileDetails";
import BlockButton from "@/components/BlockButton";
import { arrangeSessions, type StudySession } from "@/lib/sessions";
import UserText from "@/components/UserText";
import PageMasthead from "@/components/PageMasthead";

export interface MatchContacts {
  whatsapp: string | null;
  contact_phone: string | null;
  zoom_link: string | null;
  contact_email: string | null;
}

export interface MatchDetailViewProps {
  requestId: string;
  viewerId: string;
  otherId: string;
  otherName: string;
  otherFullName: string;
  otherUsername: string | null | undefined;
  otherProfile: ProfileDetailFields | null;
  partnerPhotoUrl: string | null;
  messages: Message[];
  sessions: StudySession[];
  recurring: SederSeriesRow | null;
  recurringAvailable?: boolean;
  recurringExceptions: SederExceptionRow[];
  /** null before migration 0079. */
  recurringSuggestions: SederSuggestionRow[] | null;
  /** Null until a session is confirmed — the privacy rule, decided on the server. */
  contacts: MatchContacts | null;
  hasConfirmedSession: boolean;
  /** The subjects the request named, as sent. Empty for a plain request. */
  requestedTopics: string[];
  /** Both people's learning preference allows meeting in person. */
  inPersonPossible: boolean;
}

/** One line of the contact block: label, then the thing you dial or write to. */
function ContactLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <dt className="text-[13px] tracking-[0.14em] text-muted uppercase">
        {label}
      </dt>
      <dd className="text-[14.5px] break-all" dir="ltr">
        {value}
      </dd>
    </div>
  );
}

/**
 * The page for one accepted chavrusa.
 *
 * Split out of the route so the route stays the data layer — every
 * entitlement decision (whose full name, whose photo, whose contact
 * details) is made there and arrives here already made.
 *
 * Two columns on a wide screen: who you are learning with on the left,
 * and on the right the two things the page exists for — when you are
 * meeting, and what you are saying to each other. The page used to be
 * one 768px column in which the person's profile, a paragraph of advice,
 * the conversation, the contact panel, the sessions and the propose form
 * were six equal blocks stacked in that order, so the next session —
 * the reason anybody opens this page — sat 1,300px down.
 */
export default function MatchDetailView({
  requestId,
  viewerId,
  otherId,
  otherName,
  otherFullName,
  otherUsername,
  otherProfile,
  partnerPhotoUrl,
  messages,
  sessions,
  recurring,
  recurringAvailable = true,
  recurringExceptions,
  recurringSuggestions,
  contacts,
  hasConfirmedSession,
  requestedTopics,
  inPersonPossible,
}: MatchDetailViewProps) {
  const t = useTranslations("Schedule");
  const tRequests = useTranslations("Requests");
  const tNav = useTranslations("Nav");

  const hasAnyContactInfo =
    !!contacts &&
    !!(
      contacts.whatsapp ||
      contacts.contact_phone ||
      contacts.contact_email ||
      contacts.zoom_link
    );

  const openSessions = sessions.filter((s) => s.status !== "cancelled");

  return (
    <>
      {/*
        The page opens on a photograph, the way Browse, Requests and
        Profile now do — the title block printed over it rather than
        pushed down by it. This page's title block is a person: their
        photograph, their name, and the way back to the list they came
        from.
      */}
      <PageMasthead width="profile" priority>
        <div className="flex flex-col gap-3">
          {/* The way back. A chavrusa page is always arrived at from the
              list of them, and until now it was a dead end you left with
              the browser button. */}
          <Link
            href="/requests"
            className="inline-flex w-fit items-center gap-1.5 text-[13.5px] text-muted hover:text-brass"
          >
            <span aria-hidden className="rtl:rotate-180">
              ←
            </span>
            {tRequests("title")}
          </Link>

          {/* Capped, so the ··· stays beside the name rather than
              stranded at the far edge of a 1060px band. */}
          <div className="flex max-w-[44em] items-start gap-4">
            {partnerPhotoUrl ? (
              /* Signed Supabase URLs are short-lived and host-specific, so
                 they don't fit next/image's remotePatterns model. */
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={partnerPhotoUrl}
                alt=""
                className="h-16 w-16 shrink-0 rounded-sm object-cover sm:h-[4.5rem] sm:w-[4.5rem]"
              />
            ) : (
              <PhotoPlaceholder className="h-16 w-16 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]" />
            )}

            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h1 className="text-[24px] leading-tight font-semibold sm:text-[28px]">
                <UserText>{otherName}</UserText>
              </h1>
              <div className="flex flex-wrap items-baseline gap-x-3 text-[13.5px] text-muted">
                <ProfileHandle username={otherUsername} />
                {otherFullName && otherFullName !== otherName && (
                  <span>{t("fullNameLabel", { name: otherFullName })}</span>
                )}
                {otherProfile?.city && (
                  <span>
                    <UserText>{otherProfile.city}</UserText>
                  </span>
                )}
              </div>
              <RequestedSubjects variant="accepted" topics={requestedTopics} />
            </div>

            {/* Report, Block and End this match were three links at body
                weight directly under the name — three ways to end the
                thing the page is for, on screen every time you open it.
                Behind the same `···` the cards on Browse use. */}
            <CardMenu label={tNav("menu")}>
              <ReportButton
                currentUserId={viewerId}
                reportedId={otherId}
                connectRequestId={requestId}
              />
              <BlockButton
                currentUserId={viewerId}
                blockedId={otherId}
                blockedName={otherName}
                redirectAfter="/requests"
              />
              <UnmatchButton
                requestId={requestId}
                partnerName={otherName}
                redirectAfter="/browse?view=suggested"
              />
            </CardMenu>
          </div>
        </div>
      </PageMasthead>

      <div className="mx-auto w-full max-w-[1060px] px-6 py-8 sm:px-8">
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[19.5rem_1fr] lg:items-start lg:gap-12">
        {/* ── Who you are learning with ─────────────────────────────── */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          {otherProfile && <ProfileDetails profile={otherProfile} />}

          {/* Contact details, which exist on this page only once a session
              is confirmed. Same gate as before; a quieter panel, because
              it is reference material you come back to rather than news. */}
          {hasConfirmedSession && (
            <section className="flex flex-col gap-2 border-t-2 border-brass pt-3">
              <h2 className="text-[13px] tracking-[0.14em] text-brass-deep uppercase">
                {t("contactRevealedTitle")}
              </h2>
              {hasAnyContactInfo ? (
                <>
                  <dl className="flex flex-col gap-1">
                    {contacts?.whatsapp && (
                      <ContactLine
                        label={t("contactWhatsappLabel")}
                        value={contacts.whatsapp}
                      />
                    )}
                    {contacts?.contact_phone && (
                      <ContactLine
                        label={t("contactPhoneLabel")}
                        value={contacts.contact_phone}
                      />
                    )}
                    {contacts?.contact_email && (
                      <ContactLine
                        label={t("contactEmailLabel")}
                        value={contacts.contact_email}
                      />
                    )}
                    {/* The field is gone from the form, but a link saved
                        while it was there is still a way to reach this
                        person. */}
                    {contacts?.zoom_link && (
                      <ContactLine
                        label={t("contactZoomLabel")}
                        value={contacts.zoom_link}
                      />
                    )}
                  </dl>
                  <p className="text-[13px] text-muted">
                    {t("contactRevealedHint")}
                  </p>
                </>
              ) : (
                <p className="text-[13.5px] text-muted">
                  {t("contactNoneSet", { name: otherName })}
                </p>
              )}
            </section>
          )}
        </aside>

        {/* ── When, and what you are saying ─────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-8">
          {sessions.length === 0 && messages.length === 0 && (
            <p
              role="note"
              className="border-s-2 border-brass bg-brass/5 px-4 py-3 text-[15px] font-medium"
            >
              {t("firstConnectionHint")}
            </p>
          )}
          <section id="sessions" className="flex scroll-mt-20 flex-col gap-1">
            <div className="flex items-baseline gap-2.5 border-t-2 border-brass pt-3">
              <h2 className="text-[17px] font-semibold">{t("sessionsTitle")}</h2>
              <span
                className={`text-[14px] ${
                  openSessions.length > 0 ? "text-brass-deep" : "text-muted"
                }`}
              >
                · {openSessions.length}
              </span>
            </div>

            {sessions.length === 0 ? (
              <p className="py-2 text-[13.5px] text-muted">{t("noSessions")}</p>
            ) : (
              <ul className="flex flex-col">
                {arrangeSessions(sessions).map(({ session, move }) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    move={move}
                    currentUserId={viewerId}
                    otherUserName={otherName}
                  />
                ))}
              </ul>
            )}

            {/* The form was a boxed panel at the foot of the page, open
                and empty on every visit. It opens where the dates are,
                and starts open only when there is no date to read. */}
            <ProposeSessionForm
              connectRequestId={requestId}
              currentUserId={viewerId}
              defaultOpen={sessions.length === 0}
              inPersonPossible={inPersonPossible}
            />
          </section>

          {recurringAvailable && (
            <RecurringSeder
              // A new suggestion or a changed weekly time closes a form left open on the old one.
              key={[recurring?.id, recurring?.weekday, recurring?.start_local, recurring?.minutes, recurringSuggestions?.find((s) => s.local_date === null)?.id].join()}
              connectRequestId={requestId}
              series={recurring}
              exceptions={recurringExceptions}
              suggestions={recurringSuggestions}
              currentUserId={viewerId}
              otherUserName={otherName}
            />
          )}

          <div id="messages" className="scroll-mt-20">
            <MessageThread
              key={`${requestId}:${viewerId}`}
              requestId={requestId}
              initialMessages={messages}
              viewerId={viewerId}
              partnerName={otherName}
            />
          </div>
        </div>

        {/*
          The one thing a new match is most likely not to think of, said
          where it becomes true rather than in a help page nobody opens.

          A matched pair is matched for one subject; the profile lists
          several. Nobody arrives knowing that unchecking the settled one
          is what stops the requests about it while leaving the rest open,
          so this is the page that has to say it.

          Quiet, and in the body voice rather than a notice: it is advice
          that keeps being true, not something gone wrong. It sat second
          on the page, above the conversation, at full body size; it is
          the same words in small print at the foot, where standing
          advice belongs.
        */}
        <p className="max-w-[52em] border-t border-border pt-4 text-[13px] text-muted lg:col-span-2">
          {t("subjectTipBody")}{" "}
          <Link href="/profile" className="underline hover:text-brass">
            {t("subjectTipLink")}
          </Link>
        </p>
      </div>
      </div>
    </>
  );
}
