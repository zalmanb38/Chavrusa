import { locationRequired } from "@/lib/locations";
import { PHONE_VERIFICATION_REQUIRED } from "@/lib/verification";
import type { PhotoStatus } from "@/lib/photos";

/**
 * How far along a profile is, measured against what actually decides
 * whether anybody else sees it.
 *
 * Two tiers, kept apart on purpose. The essentials are the conditions
 * Browse itself applies (src/app/[locale]/(member)/browse/page.tsx) plus the
 * fields save_profile refuses to leave empty: with all of them answered
 * the profile is listed, and the meter says so and stops asking. The
 * extras are the things that make the listing worth reading — they are
 * never counted towards "complete", because a meter that can only be
 * filled by handing over a photo and a phone number is a meter nobody
 * trusts the next time it says a profile is done.
 *
 * Phone verification sits in whichever tier the site's own rule puts it
 * in: an extra while PHONE_VERIFICATION_REQUIRED is off (it changes
 * nothing about who is listed), an essential the moment it is on, since
 * Browse then filters on it. One flag, no second place to remember.
 */
export const PROGRESS_STEPS = [
  "name",
  "subjects",
  "location",
  "contact",
  "looking",
  "phone",
  "photo",
  "blurb",
] as const;

export type ProgressStepId = (typeof PROGRESS_STEPS)[number];

export interface ProgressStep {
  id: ProgressStepId;
  done: boolean;
  /** Counts towards "complete"; the rest are suggestions. */
  essential: boolean;
  /** Element id on the profile page this step is answered at. */
  anchor: string;
}

export interface ProfileProgress {
  steps: ProgressStep[];
  essentialsDone: number;
  essentialsTotal: number;
  /** Essentials only, 0–100, for the bar's width. */
  percent: number;
  complete: boolean;
  /** The one step the strip names: the first essential left, else the first extra. */
  next: ProgressStep | null;
  extrasLeft: number;
}

export interface ProgressInput {
  name: string;
  topics: string[];
  preference: string;
  country: string;
  city: string;
  isLooking: boolean;
  phoneVerified: boolean;
  /** Any contact detail at all, a Zoom link saved before 0040 included. */
  hasContact: boolean;
  photoStatus: PhotoStatus | null;
  blurb: string;
}

export const ANCHORS: Record<ProgressStepId, string> = {
  name: "profile-name",
  subjects: "profile-subjects",
  location: "profile-location",
  contact: "profile-contact",
  looking: "profile-looking",
  phone: "profile-phone",
  photo: "profile-photo",
  blurb: "profile-blurb",
};

export function profileProgress(input: ProgressInput): ProfileProgress {
  // Only asked of people it applies to: a remote-only learner has no
  // city to give, so counting one would leave their meter permanently
  // short of a step they are right to skip.
  const needsLocation = locationRequired(input.preference);

  const phoneEssential = PHONE_VERIFICATION_REQUIRED;

  const candidates: (ProgressStep & { skip?: boolean })[] = [
    {
      id: "name",
      done: input.name.trim() !== "",
      essential: true,
      anchor: ANCHORS.name,
    },
    {
      id: "subjects",
      done: input.topics.length > 0,
      essential: true,
      anchor: ANCHORS.subjects,
    },
    {
      id: "location",
      done: Boolean(input.country) && input.city.trim() !== "",
      essential: true,
      anchor: ANCHORS.location,
      skip: !needsLocation,
    },
    {
      id: "contact",
      done: input.hasContact,
      essential: true,
      anchor: ANCHORS.contact,
    },
    {
      // Not a field but a switch, and the one with the largest effect:
      // off, nothing else on the page reaches anybody.
      id: "looking",
      done: input.isLooking,
      essential: true,
      anchor: ANCHORS.looking,
    },
    {
      id: "phone",
      done: input.phoneVerified,
      essential: phoneEssential,
      anchor: ANCHORS.phone,
    },
    {
      // A rejected photo is not a photo: the file is gone and the card
      // asks for another one, so the step is still open.
      id: "photo",
      done: input.photoStatus === "approved" || input.photoStatus === "pending",
      essential: false,
      anchor: ANCHORS.photo,
    },
    {
      id: "blurb",
      done: input.blurb.trim() !== "",
      essential: false,
      anchor: ANCHORS.blurb,
    },
  ];

  const steps: ProgressStep[] = candidates
    .filter((step) => !step.skip)
    .map((step) => ({
      id: step.id,
      done: step.done,
      essential: step.essential,
      anchor: step.anchor,
    }));

  const essentials = steps.filter((step) => step.essential);
  const essentialsDone = essentials.filter((step) => step.done).length;
  const essentialsTotal = essentials.length;
  const complete = essentialsDone === essentialsTotal;

  const extras = steps.filter((step) => !step.essential);

  return {
    steps,
    essentialsDone,
    essentialsTotal,
    percent: Math.round((essentialsDone / essentialsTotal) * 100),
    complete,
    next:
      essentials.find((step) => !step.done) ??
      extras.find((step) => !step.done) ??
      null,
    extrasLeft: extras.filter((step) => !step.done).length,
  };
}
