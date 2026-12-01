"use client";

import { useId, useState } from "react";
import ProfileDialog from "@/components/ProfileDialog";
import UserText from "@/components/UserText";
import type { ProfileDetailFields } from "@/components/ProfileDetails";

/**
 * A person's name, which opens the fuller view of them.
 *
 * Browse made the name the way in — "a person reading a row is already
 * looking at it" — and the same should be true everywhere a name is
 * printed. This is that behaviour on its own, for the lists outside
 * Browse: a request waiting for an answer, a request you sent, somebody
 * you blocked.
 *
 * Nothing is fetched when it opens. The dialog is drawn from the row the
 * page already loaded, so it can never show more than the page was
 * entitled to, and it opens instantly.
 */
export default function ProfileNameButton({
  profile,
  name,
  photoUrl = null,
  className = "",
  children,
}: {
  profile: ProfileDetailFields & { username?: string | null };
  name: string;
  photoUrl?: string | null;
  className?: string;
  /** Anything to repeat at the foot of the dialog, as Browse repeats Connect. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`text-start underline-offset-4 hover:text-brass hover:underline ${className}`}
      >
        <UserText>{name}</UserText>
      </button>

      {open && (
        <ProfileDialog
          profile={profile}
          name={name}
          photoUrl={photoUrl}
          labelledById={headingId}
          onClose={() => setOpen(false)}
        >
          {children}
        </ProfileDialog>
      )}
    </>
  );
}
