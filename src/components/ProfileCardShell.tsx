"use client";

import type { ReactNode } from "react";

/**
 * The shell one profile card is built from — Browse, Suggested and the
 * Map all draw the same shape, so the three never drift into three
 * different cards that happen to sit near each other.
 *
 * What differs between them lives in `middle`: Browse puts its subject
 * and fact tags there, Suggested its fit strip. Everything around that —
 * the photo/name header, the blurb, and the Connect / More info / menu
 * footer — is drawn once, here.
 */
export default function ProfileCardShell({
  photo,
  header,
  middle,
  blurb,
  connect,
  moreInfoLabel,
  onMoreInfo,
  menu,
  className = "",
  children,
}: {
  photo: ReactNode;
  /** Name button, handle, location — the baseline row beside the photo. */
  header: ReactNode;
  middle: ReactNode;
  blurb?: ReactNode;
  /** The Connect button (or its current-status equivalent). */
  connect: ReactNode;
  moreInfoLabel: string;
  onMoreInfo: () => void;
  menu?: ReactNode;
  className?: string;
  /** The "More info" dialog, rendered only while it's open. */
  children?: ReactNode;
}) {
  return (
    <li
      className={`royal-card flex min-w-0 flex-col gap-2.5 px-4 py-3.5 transition-shadow hover:shadow-[0_10px_26px_-12px_rgba(14,36,69,0.32)] ${className}`}
    >
      <div className="flex items-center gap-3.5">
        {photo}
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {header}
        </div>
      </div>

      {middle}

      {blurb}

      {/* Connect is the one filled action on the row — the primary way
          forward; everything else here is a quieter, secondary way to
          learn more or to act on the row without leaving the list. */}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-2.5">
        {connect}

        <button
          type="button"
          onClick={onMoreInfo}
          className="text-[13.5px] text-slate-600 underline underline-offset-2 hover:text-brass"
        >
          {moreInfoLabel}
        </button>

        {menu}
      </div>

      {children}
    </li>
  );
}
