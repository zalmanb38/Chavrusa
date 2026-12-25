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
import ProfileCardShell from "@/components/ProfileCardShell";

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
  topic,
  currentUserId,
  connectStatus,
  requestId,
  retryAfter,
  photoUrl = null,
  className = "",
  viewerTopics,
  showFit = false,
}: {
  suggestion: Suggestion;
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
  /** Show the optional private-learning-fit label (off until its wording is approved). */
  showFit?: boolean;
}) {
  const t = useTranslations("Browse");
  const tSug = useTranslations("Suggested");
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
    // The same shared card shell as Browse — same photo/name header, same
    // Connect / More info / menu footer — with the fit strip where Browse
    // puts its tags. One column, so three of these sit side by side.
    <ProfileCardShell
      className={className}
      photo={
        photoUrl ? (
          /* Signed Supabase URLs are short-lived and host-specific, so
             they don't fit next/image's remotePatterns model. */
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt=""
            className="size-14 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <PhotoPlaceholder className="size-14 shrink-0" />
        )
      }
      header={
        <>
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
          {showFit && suggestion.fit?.[topic as keyof typeof suggestion.fit] && (
            <span className="mt-1 inline-block w-fit rounded-full bg-[#f4e9cf] px-3 py-0.5 text-[12.5px] font-semibold text-[#7a5713] dark:bg-[#4a3a14] dark:text-[#e8cd8a]">
              {tSug(suggestion.fit[topic as keyof typeof suggestion.fit] === "strong" ? "fitStrong" : "fitGood")}
            </span>
          )}
          {/* No "already has a chavrusa" line here. A suggestion is made
              under one subject, and somebody who still lists that subject
              is by definition looking for somebody to learn it with —
              people are asked to uncheck the subjects they have covered.
              Saying they are learning something else with somebody else
              answers a question nobody asked and reads as "don't bother".
              (Zalman, 1 Dec 2026.) */}
        </>
      }
      middle={<FitStrip cells={suggestion.cells} leadTopic={topic} compact />}
      blurb={
        profile.blurb && (
          <p className="line-clamp-2 border-s-2 border-brass ps-3 text-[13.5px] text-muted italic">
            {profile.blurb}
          </p>
        )
      }
      connect={connect}
      moreInfoLabel={t("moreInfo")}
      onMoreInfo={() => setDetailsOpen(true)}
      menu={
        <CardMenu label={tNav("menu")}>
          <ReportButton currentUserId={currentUserId} reportedId={profile.id} />
          <BlockButton
            currentUserId={currentUserId}
            blockedId={profile.id}
            blockedName={profile.name}
          />
        </CardMenu>
      }
    >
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
    </ProfileCardShell>
  );
}
