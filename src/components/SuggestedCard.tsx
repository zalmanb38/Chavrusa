"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import type { ConnectStatus } from "@/lib/connect";
import type { Suggestion } from "@/lib/suggestions";
import { ProfileLocation } from "@/components/ProfileDetails";
import ConnectButton from "@/components/ConnectButton";
import ProfileHandle from "@/components/ProfileHandle";
import ReportButton from "@/components/ReportButton";
import BlockButton from "@/components/BlockButton";
import FitStrip from "@/components/FitStrip";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import ProfileDialog from "@/components/ProfileDialog";
import UserText from "@/components/UserText";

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
}) {
  const t = useTranslations("Browse");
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
    />
  );

  return (
    <li className="grid gap-x-6 gap-y-4 border-t border-border py-6 transition-colors hover:bg-surface lg:grid-cols-[2.5rem_1fr_200px]">
      {/* The gold numeral: "gold — rules, numerals, ornament". It gives
          each row a visible start, which is what keeps four of them from
          reading as one block of text. */}
      <p
        className="hidden text-[26px] leading-none font-semibold text-brass lg:block"
        aria-hidden
      >
        {rank}
      </p>

      <div className="flex items-start gap-4">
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
          <h3 className="text-[23px] leading-tight font-semibold">
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              className="text-start underline-offset-4 hover:text-brass hover:underline"
            >
              <UserText>{profile.name}</UserText>
            </button>
          </h3>
          <ProfileHandle username={profile.username} className="text-[13.5px]" />
          <span className="text-[13.5px] text-muted">
            <ProfileLocation profile={profile} />
          </span>
          {profile.match_count > 0 && (
            <span className="text-[13.5px] text-muted">
              {t("alreadyLearning")}
            </span>
          )}
        </div>

        <FitStrip cells={suggestion.cells} leadTopic={topic} />

        {profile.blurb && (
          <p className="max-w-[46em] border-s-2 border-brass ps-3 text-[14.5px] text-muted italic">
            {profile.blurb}
          </p>
        )}
        {/* The strip says what the two of you have in common; this says
            everything else about them, without leaving the page. */}
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          className="w-fit text-[13.5px] text-slate-600 underline underline-offset-2 hover:text-brass"
        >
          {t("moreInfo")}
        </button>
      </div>
      </div>

      <div className="flex flex-col items-start gap-3 lg:border-s lg:border-border lg:ps-6">
        {connect}
        <div className="flex gap-3">
          <ReportButton currentUserId={currentUserId} reportedId={profile.id} />
          <BlockButton
            currentUserId={currentUserId}
            blockedId={profile.id}
            blockedName={profile.name}
          />
        </div>
      </div>

      {detailsOpen && (
        <ProfileDialog
          profile={profile}
          name={profile.name}
          photoUrl={photoUrl}
          labelledById={headingId}
          matchedNote={profile.match_count > 0}
          onClose={() => setDetailsOpen(false)}
        >
          {connect}
        </ProfileDialog>
      )}
    </li>
  );
}
