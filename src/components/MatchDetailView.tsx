"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import SessionCard from "@/components/SessionCard";
import ProposeSessionForm from "@/components/ProposeSessionForm";
import ReportButton from "@/components/ReportButton";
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
import type { StudySession } from "@/lib/sessions";
import UserText from "@/components/UserText";
import ImageSlot from "@/components/ImageSlot";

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
  /** Null until a session is confirmed — the privacy rule, decided on the server. */
  contacts: MatchContacts | null;
  hasConfirmedSession: boolean;
}

/** One line of the contact block: label, then the thing you dial or write to. */
function ContactLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <dt className="text-[11px] tracking-[0.14em] text-muted uppercase">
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
  contacts,
  hasConfirmedSession,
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
    <div className="mx-auto w-full max-w-[1100px] px-6 py-8 sm:px-8">
      {/* The way back. A match page is always arrived at from the list of
          them, and until now it was a dead end you left with the browser. */}
      <Link
        href="/requests"
        className="inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-brass"
      >
        <span aria-hidden className="rtl:rotate-180">
          ←
        </span>
        {tRequests("title")}
      </Link>

      {/*
        A photograph at the head of the page.

        The density pass took the page down to type and hairlines, which
        reads as efficient and a little bare — and this is the page two
        people open to arrange learning together, so it is the one that
        can least afford to feel like an admin screen. A slim band, in the
        site's own art direction (objects and texts, never faces) and
        through the same newsprint screen the rest of the photography
        uses: a shelf of Shas, which is the room this page is about.
      */}
      <ImageSlot
        direction="A shelf of Shas, spines out"
        src="/photos/p2-seforim-shelf.jpg"
        alt=""
        height={168}
        className="mt-4 hidden sm:block [&_img]:object-[center_42%]"
        priority
      />
      <ImageSlot
        direction="A shelf of Shas, spines out"
        src="/photos/p2-seforim-shelf.jpg"
        alt=""
        height={116}
        className="mt-4 sm:hidden [&_img]:object-[center_42%]"
        priority
      />

      <div className="mt-6 flex flex-col gap-8 lg:grid lg:grid-cols-[20.5rem_1fr] lg:items-start lg:gap-12">
        {/* ── Who you are learning with ─────────────────────────────── */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <div className="flex items-start gap-4">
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
              <h1 className="text-[22px] leading-tight font-semibold sm:text-[24px]">
                <UserText>{otherName}</UserText>
              </h1>
              <ProfileHandle username={otherUsername} className="text-[13.5px]" />
              {otherFullName && otherFullName !== otherName && (
                <p className="text-[13.5px] text-muted">
                  {t("fullNameLabel", { name: otherFullName })}
                </p>
              )}
              {otherProfile?.city && (
                <p className="text-[13.5px] text-muted">
                  <UserText>{otherProfile.city}</UserText>
                </p>
              )}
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
                redirectAfter="/requests"
              />
            </CardMenu>
          </div>

          {otherProfile && (
            <div className="border-t border-border pt-4">
              <ProfileDetails profile={otherProfile} />
            </div>
          )}

          {/* Contact details, which exist on this page only once a session
              is confirmed. Same gate as before; a quieter panel, because
              it is reference material you come back to rather than news. */}
          {hasConfirmedSession && (
            <section className="flex flex-col gap-2 border-t-2 border-brass pt-3">
              <h2 className="text-[11px] tracking-[0.14em] text-brass-deep uppercase">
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
                  <p className="text-[12.5px] text-muted">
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
          <section className="flex flex-col gap-1">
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
                {sessions.map((session) => (
                  <SessionCard
                    key={session.id}
                    session={session}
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
            />
          </section>

          <MessageThread
            requestId={requestId}
            initialMessages={messages}
            viewerId={viewerId}
            partnerName={otherName}
          />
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
        <p className="max-w-[52em] border-t border-border pt-4 text-[12.5px] text-muted lg:col-span-2">
          {t("subjectTipBody")}{" "}
          <Link href="/profile" className="underline hover:text-brass">
            {t("subjectTipLink")}
          </Link>
        </p>
      </div>
    </div>
  );
}
