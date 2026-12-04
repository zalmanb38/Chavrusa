"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import type { ConnectStatus } from "@/lib/connect";
import type { Suggestion } from "@/lib/suggestions";
import { isTopicKey } from "@/lib/profile-options";
import { ProfileLocation } from "@/components/ProfileDetails";
import ConnectButton from "@/components/ConnectButton";
import ProfileHandle from "@/components/ProfileHandle";
import ReportButton from "@/components/ReportButton";
import BlockButton from "@/components/BlockButton";
import FitStrip from "@/components/FitStrip";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import ProfileDialog from "@/components/ProfileDialog";
import UserText from "@/components/UserText";
import CardMenu from "@/components/CardMenu";

/**
 * One suggested chavrusa.
 *
 * The same hairline row as Browse — same name line, same right rail, so
 * the two lists are visibly the same site — with the fit table where
 * Browse puts its tags. The tags are dropped on purpose: a suggestion's
 * job is to say what the two have in common, and repeating every subject
 * this person lists underneath that would bury it.
 */
export default function SuggestedCard({
  suggestion,
  rank,
  topic,
  currentUserId,
  connectStatus,
  requestId,
  retryAfter,
  photoUrl = null,
  className = "",
  viewerTopics,
}: {
  suggestion: Suggestion;
  /** Position inside its subject section, counted from 1. */
  rank: number;
  /** The section's subject, so the strip can lead with it. */
  topic: string;
  currentUserId: string;
  connectStatus: ConnectStatus;
  requestId: string | null;
  retryAfter: string | null;
  /** Signed URL, only where this person made their photo public. */
  photoUrl?: string | null;
  /** Width and snapping, set by the carousel the card sits in. */
  className?: string;
  viewerTopics: readonly string[];
}) {
  const t = useTranslations("Browse");
  const tNav = useTranslations("Nav");
  const { profile } = suggestion;
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Shared by the row's Connect button and the dialog's, so connecting
  // from one doesn't leave the other offering it again.
  const [status, setStatus] = useState(connectStatus);
  const headingId = useId();

  const connect = (
    <ConnectButton
      key={status}
      currentUserId={currentUserId}
      recipientId={profile.id}
      initialStatus={status}
      requestId={requestId}
      retryAfter={retryAfter}
      onStatusChange={setStatus}
      recipientName={profile.name}
      recipientTopics={profile.topics}
      viewerTopics={viewerTopics}
      preselectTopic={isTopicKey(topic) ? topic : null}
    />
  );

  return (
    // One column, so three of these sit side by side. The right rail
    // this used to carry cost 200px of every row to two buttons and left
    // the same person repeated down a single column of a wide screen.
    <li
      className={`flex flex-col border-t border-border py-4 transition-colors hover:bg-surface ${className}`}
    >
      <div className="flex items-start gap-3">
        {/* The gold numeral: "gold — rules, numerals, ornament". It gives
            each card a visible start, which is what keeps three of them
            in a row from reading as one block of text. Beside the photo
            now rather than in a column of its own, which a card three to
            a row cannot spare. */}
        <p
          className="w-3 pt-0.5 text-[13px] leading-none font-semibold text-brass"
          aria-hidden
        >
          {rank}
        </p>

        {photoUrl ? (
          /* Signed Supabase URLs are short-lived and host-specific, so
             they don't fit next/image's remotePatterns model. */
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt=""
            className="size-14 shrink-0 rounded-2xl object-cover"
          />
        ) : (
          <PhotoPlaceholder className="size-14 shrink-0" />
        )}

      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="text-[17px] leading-tight font-semibold">
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              className="text-start underline-offset-4 hover:text-brass hover:underline"
            >
              <UserText>{profile.name}</UserText>
            </button>
          </h3>
          <ProfileHandle username={profile.username} className="text-[13px]" />
          <span className="text-[13px] text-muted">
            <ProfileLocation profile={profile} />
          </span>
          {/* No "already has a chavrusa" line here. A suggestion is made
              under one subject, and somebody who still lists that subject
              is by definition looking for somebody to learn it with —
              people are asked to uncheck the subjects they have covered.
              Saying they are learning something else with somebody else
              answers a question nobody asked and reads as "don't bother".
              (Zalman, 1 Dec 2026.) */}
        </div>

        <FitStrip cells={suggestion.cells} leadTopic={topic} compact />

        {profile.blurb && (
          <p className="line-clamp-2 border-s-2 border-brass ps-3 text-[13.5px] text-muted italic">
            {profile.blurb}
          </p>
        )}
        {/* The strip says what the two of you have in common; "More
            info" says everything else about them, without leaving the
            page. Report and Block sit behind the menu, the same as on
            Browse. */}
        <div className="mt-1 flex items-center gap-3">
          {connect}

          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className="text-[13.5px] text-slate-600 underline underline-offset-2 hover:text-brass"
          >
            {t("moreInfo")}
          </button>

          <CardMenu label={tNav("menu")}>
            <ReportButton currentUserId={currentUserId} reportedId={profile.id} />
            <BlockButton
              currentUserId={currentUserId}
              blockedId={profile.id}
              blockedName={profile.name}
            />
          </CardMenu>
        </div>
      </div>
      </div>

      {detailsOpen && (
        <ProfileDialog
          profile={profile}
          name={profile.name}
          photoUrl={photoUrl}
          labelledById={headingId}
          onClose={() => setDetailsOpen(false)}
        >
          {connect}
        </ProfileDialog>
      )}
    </li>
  );
}
