"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import type { Profile } from "@/lib/profile-options";
import type { ConnectStatus } from "@/lib/connect";
import ProfileDetails, { ProfileLocation } from "@/components/ProfileDetails";
import ConnectButton from "@/components/ConnectButton";
import ProfileHandle from "@/components/ProfileHandle";
import ReportButton from "@/components/ReportButton";
import BlockButton from "@/components/BlockButton";
import PhotoPlaceholder from "@/components/PhotoPlaceholder";
import ProfileDialog from "@/components/ProfileDialog";
import UserText from "@/components/UserText";
import CardMenu from "@/components/CardMenu";
import ProfileCardShell from "@/components/ProfileCardShell";

/**
 * One learner, as shown in Browse.
 *
 * Shared by the list and the map so the two can't drift apart as either
 * one is edited. One prop is the difference between them: `showName`,
 * because a map cluster deliberately doesn't attach names to a place.
 *
 * The photo slot is always drawn, with or without a photo in it. Most
 * people's will be private — the default — and a row that only grows a
 * thumbnail for the few who chose otherwise would read as a ranking of
 * the list rather than a fact about each person.
 */
export default function BrowseCard({
  profile,
  currentUserId,
  connectStatus,
  requestId,
  retryAfter,
  photoUrl = null,
  showName,
  viewerTopics,
}: {
  profile: Profile;
  currentUserId: string;
  connectStatus: ConnectStatus;
  requestId: string | null;
  retryAfter: string | null;
  /**
   * A signed URL, present only where the person made their photo public
   * and it has been approved. Null is the ordinary case, not an error.
   */
  photoUrl?: string | null;
  showName: boolean;
  /** The viewer's own subjects, to tell the dialog which are shared. */
  viewerTopics: readonly string[];
}) {
  const t = useTranslations("Browse");
  const tNav = useTranslations("Nav");
  const [detailsOpen, setDetailsOpen] = useState(false);
  // One source of truth for the two Connect buttons — the row's and the
  // dialog's. Without it, connecting from the dialog would leave the row
  // behind it still offering to connect.
  const [status, setStatus] = useState(connectStatus);
  const headingId = useId();

  const displayName = showName ? profile.name : t("anonymousLearner");

  const connect = (
    <ConnectButton
      key={status}
      currentUserId={currentUserId}
      recipientId={profile.id}
      initialStatus={status}
      requestId={requestId}
      retryAfter={retryAfter}
      onStatusChange={setStatus}
      recipientName={displayName}
      recipientTopics={profile.topics}
      viewerTopics={viewerTopics}
    />
  );

  return (
    // One shared card shell — Browse, Suggested and Map all build on it,
    // so the three stay visibly one site. One column, so two of these
    // fit side by side on a wide screen.
    <ProfileCardShell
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
          {/* The name is the way in: a person reading a row is already
              looking at it, so the fuller view opens from the thing they
              are looking at rather than from a control somewhere else.
              "More info" below says so for anyone who wouldn't guess. */}
          <h2 className="text-[17px] leading-tight font-semibold">
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              className="text-start hover:text-brass hover:underline underline-offset-4"
            >
              <UserText>{displayName}</UserText>
            </button>
          </h2>
          {/* The handle rides in the same baseline row as the name rather
              than on a line of its own: this is a hairline row, and a
              second line of text for three optional words would weigh
              more than it says. Hidden with the name on the map, where
              identifying someone by their place is the whole point of
              not naming them. */}
          {showName && <ProfileHandle username={profile.username} className="text-[13px]" />}
          {/* Meta voice: smaller, quieter, and clearly not part of the
              name it sits beside. */}
          <span className="text-[13px] text-muted">
            <ProfileLocation profile={profile} />
          </span>
          {/*
            No "already has a chavrusa" line. Whether somebody is learning
            something else with somebody else has no bearing on the
            subject they are listed under here, which is a subject they
            still want a chavrusa for. (Zalman, 2 Dec 2026.)
          */}
        </>
      }
      middle={<ProfileDetails profile={profile} compact viewerTopics={viewerTopics} />}
      connect={connect}
      moreInfoLabel={t("moreInfo")}
      onMoreInfo={() => setDetailsOpen(true)}
      menu={
        <CardMenu label={tNav("menu")}>
          <ReportButton currentUserId={currentUserId} reportedId={profile.id} />
          <BlockButton
            currentUserId={currentUserId}
            blockedId={profile.id}
            blockedName={displayName}
          />
        </CardMenu>
      }
    >
      {detailsOpen && (
        <ProfileDialog
          profile={showName ? profile : { ...profile, username: null }}
          name={displayName}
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
