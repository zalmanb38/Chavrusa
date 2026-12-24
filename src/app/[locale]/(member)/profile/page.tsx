import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { requireActiveMember } from "@/lib/supabase/active-member";
import ProfileForm from "@/components/ProfileForm";
import YourDataLink from "@/components/learning/YourDataLink";
import StudyHistoryLink from "@/components/StudyHistoryLink";
import ProfileProgressStrip from "@/components/ProfileProgress";
import ProfileSectionNav, {
  type NavSection,
  type SectionStatus,
} from "@/components/ProfileSectionNav";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";
import PhoneVerification from "@/components/PhoneVerification";
import NotificationChannel from "@/components/NotificationChannel";
import PhotoUpload from "@/components/PhotoUpload";
import AccountLinkedBanner from "@/components/AccountLinkedBanner";
import ChangeEmailForm from "@/components/ChangeEmailForm";

import DeleteAccountCard from "@/components/DeleteAccountCard";
import { SUPPORT_EMAIL } from "@/lib/site";
import { signedPhotoUrl, type ProfilePhoto } from "@/lib/photos";
import { smsAvailableFor } from "@/lib/sms";
import type { NotificationChannel as Channel } from "@/lib/notifications";
import { isTopicKey, type Profile } from "@/lib/profile-options";
import type { ProfileContacts } from "@/lib/contacts";
import { ANCHORS, profileProgress } from "@/lib/profile-progress";
import { attachAgeRanges } from "@/lib/age-ranges";
import { readOwnPhone, type PhoneReader } from "@/lib/own-phone";
import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: `${t("profile")} | ${SITE_NAME}`, robots: { index: false, follow: true } };
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tAccount = await getTranslations("Account");
  const tProfile = await getTranslations("Profile");
  const tSec = await getTranslations("ProfileSections");
  const tDelete = await getTranslations("DeleteAccount");

  await requireActiveMember(locale);
  const { supabase, user } = await getRequestAuth();

  if (!user) {
    redirect({ href: "/login", locale });
    // redirect() throws; this narrows `user` below without an assertion
    // at every use, which would TypeError rather than redirect if that
    // ever stopped being true.
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "id, name, username, languages, study_languages, topics, topic_other, topic_detail, level, city, country, region, neighborhood, meeting_spot, preference, availability, frequency, time_of_day, session_length, blurb, hidden_fields, display_name_set, is_active, is_looking, match_count, photo_public, phone_verified",
    )
    .eq("id", user.id)
    .maybeSingle();

  const { data: contacts } = await supabase
    .from("profile_contacts")
    .select("id, whatsapp, contact_phone, zoom_link, contact_email")
    .eq("id", user.id)
    .maybeSingle();

  const { data: photo } = await supabase
    .from("profile_photos")
    .select(
      "id, storage_path, status, moderation_verdict, moderation_detail, uploaded_at, reviewed_by, reviewed_at, review_note",
    )
    .eq("id", user.id)
    .maybeSingle();

  const photoRow = photo as ProfilePhoto | null;
  // Rejected photos have had their file deleted, so there is nothing left
  // to show — only the outcome and the reviewer's note.
  const photoUrl =
    photoRow && photoRow.status !== "rejected"
      ? await signedPhotoUrl(photoRow.storage_path)
      : null;

  // Their own row only — migration 0034 gives this table no policy for
  // anybody else. No row means email, which is what the site did before
  // the setting existed.
  const { data: preference, error: preferenceError } = await supabase
    .from("notification_preferences")
    .select("updated_at, sms_consent_at, channel, sms_opted_out_at, new_member_emails, activity_emails")
    .eq("id", user.id)
    .maybeSingle();

  // Offered only once reminders are switched on for the site AND the column
  // exists (migration 0082). Any error hides the switch rather than guessing.
  let remindersOn: boolean | null = null;
  if (process.env.SESSION_REMINDERS_ENABLED === "true") {
    const { data: remRow, error: remError } = await supabase
      .from("notification_preferences")
      .select("session_reminders")
      .eq("id", user.id)
      .maybeSingle();
    if (!remError) remindersOn = (remRow as { session_reminders: boolean } | null)?.session_reminders ?? false;
  }

  const preferenceRow = preference as {
    channel: Channel; updated_at: string; sms_consent_at: string | null;
    sms_opted_out_at: string | null;
    new_member_emails: boolean;
    activity_emails: boolean;
  } | null;

  // Never selected from the profiles table (other members can read that);
  // see lib/own-phone.ts.
  const ownPhone = await readOwnPhone(supabase as unknown as PhoneReader, user.id);
  const phone = ownPhone?.phone ?? null;

  const { data: nameRow } = await supabase
    .from("profile_names")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  const contactRow = contacts as ProfileContacts | null;
  // The member's own age range, through the protected view (the raw column is
  // not selectable by member sessions).
  const profileWithAge = profile ? ({ ...profile, age_range: "" } as typeof profile & { age_range: string }) : null;
  await attachAgeRanges(supabase, [profileWithAge]);
  const profileRow = profileWithAge as unknown as Profile | null;

  // Measured on what is saved, not on what is typed: the meter answers
  // "is my profile working?", and until Save has run the answer is
  // still whatever the database holds.
  const progress = profileProgress({
    name: profileRow?.name ?? "",
    topics: (profileRow?.topics ?? []).filter(isTopicKey),
    preference: profileRow?.preference ?? "both",
    country: profileRow?.country ?? "",
    city: profileRow?.city ?? "",
    isLooking: profileRow?.is_looking ?? false,
    phoneVerified:
      (profile as { phone_verified: boolean } | null)?.phone_verified ?? false,
    // Any one of them counts, a Zoom link saved before 0040 included.
    hasContact: Boolean(
      (contactRow?.whatsapp ?? "").trim() ||
        (contactRow?.contact_phone ?? "").trim() ||
        (contactRow?.contact_email ?? "").trim() ||
        (contactRow?.zoom_link ?? "").trim(),
    ),
    photoStatus: photoRow?.status ?? null,
    blurb: profileRow?.blurb ?? "",
  });

  // One mark per section, taken from the same steps as the ring so the
  // two can never disagree: a section is done when all of its steps are,
  // red while a required one is open, hollow while only suggestions are.
  const markFor = (...ids: string[]): SectionStatus => {
    const own = progress.steps.filter((step) => ids.includes(step.id));
    if (own.length === 0) return "none";
    if (own.every((step) => step.done)) return "done";
    return own.some((step) => !step.done && step.essential)
      ? "required"
      : "suggested";
  };
  const navSections: NavSection[] = [
    { id: "sec-about", key: "about", status: markFor("name", "looking") },
    { id: "sec-subjects", key: "subjects", status: markFor("subjects") },
    { id: "sec-more", key: "more", status: markFor("location") },
    { id: "sec-contact", key: "contact", status: markFor("contact") },
    { id: "sec-notifications", key: "notifications", status: markFor("phone") },
    { id: "sec-photo", key: "photo", status: markFor("photo") },
  ];

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.profile} width="profile" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {profileRow?.name ? tProfile("editTitle") : tProfile("title")}
        </h1>
      </PageMasthead>

    <div className="mx-auto w-full max-w-[1060px] px-6 pt-3 pb-8 sm:px-8">
      {/*
        Two columns from lg.

        The form is the longest page on the site and it was a 640px
        column with the rest of a desktop empty beside it. The dial and
        its list of what is still missing belong in that empty space,
        where they stay in view while the fields they point at are being
        filled — rather than at the top, where they scroll away as soon
        as somebody starts answering.
      */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-3 lg:grid-cols-[230px_1fr]">
        <aside className="max-lg:contents lg:sticky lg:top-20 lg:self-start">
          {/* First on the page: the one element that answers "is this
              working yet?", and the only one that can send somebody
              straight to the answer that is still missing. */}
          <ProfileProgressStrip progress={progress} />
          <ProfileSectionNav sections={navSections} />
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          {/* The person's own answers first. Everything to do with the
              account — the number, how we reach them, the address they
              signed in with, the photo — used to sit above the "Edit
              profile" heading, so the first thing anybody saw on their
              own profile was a verification box. It is all still here,
              below, under the form it supports. */}
          <ProfileForm
            initialProfile={profileRow}
            initialContacts={contactRow}
            initialFullName={(nameRow as { full_name: string } | null)?.full_name ?? ""}
            accountEmail={user.email ?? ""}
            titleInMasthead
          />

          <div className="flex flex-col gap-4">

            {/* The number and what we do with it, side by side on a
                wide screen: the second box is about the first, and
                stacking them put a question and its answer a screen
                apart. */}
            <section id="sec-notifications" className="royal-card mt-3 flex scroll-mt-24 flex-col gap-3 p-4">
            <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("notifications")}</h2>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            <div id={ANCHORS.phone} className="scroll-mt-20">
              <PhoneVerification
                initialPhone={phone}
                initialVerified={
                  (profile as { phone_verified: boolean } | null)
                    ?.phone_verified ?? false
                }
              />
            </div>

            <NotificationChannel
              key={user.id}
              owner={user.id}
              failed={!!preferenceError}
              reminders={remindersOn}
              initial={{
                channel: preferenceRow?.channel ?? "email",
                activity_emails: preferenceRow?.activity_emails ?? true,
                new_member_emails: preferenceRow?.new_member_emails ?? true,
                updated_at: preferenceRow?.updated_at ?? null,
                consent: Boolean(preferenceRow?.sms_consent_at),
                stopped: Boolean(preferenceRow?.sms_opted_out_at),
              }}
              verified={Boolean(profile?.phone_verified && phone?.trim())}
              countryAllowed={!phone || smsAvailableFor(phone)}
            />
            </div>
            </section>

            <section id="sec-photo" className="royal-card mt-3 flex scroll-mt-24 flex-col gap-3 p-4">
            <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("photo")}</h2>
            <div id={ANCHORS.photo} className="scroll-mt-20">
              <PhotoUpload
                initialStatus={photoRow?.status ?? null}
                initialUrl={photoUrl}
                initialNote={photoRow?.review_note ?? ""}
                initialPublic={profile?.photo_public ?? false}
              />
            </div>
            </section>

            {/* The next screen after an OAuth round-trip, so this is
                where the one-time linking notice lands. */}
            <Suspense fallback={null}>
              <AccountLinkedBanner />
            </Suspense>

            {/* The address is the account's identity, so changing it is
                an auth operation, not a profile edit — it lives in
                auth.users and moves only after the confirmation link is
                clicked. Shown because people forget which address they
                signed up with, and it is only ever your own, never
                anyone else's, at any match status. */}
            <section id="sec-account" className="royal-card mt-3 flex scroll-mt-24 flex-col gap-1 p-4">
              <h2 className="text-[13px] tracking-[0.14em] text-muted uppercase">
                {tAccount("emailLabel")}
              </h2>
              <p dir="ltr" className="text-[15px]">
                {user.email}
              </p>
              <p className="text-xs text-muted">{tAccount("emailHint")}</p>
              <ChangeEmailForm locale={locale} />
            </section>

            {/* Account-level link to the member's learning data (download / delete). Renders nothing while the
                Learning Center is off. */}
            <YourDataLink />
            <Suspense fallback={null}>
              <StudyHistoryLink />
            </Suspense>
            {/* Only while self-service deletion is switched on in the
                environment; with the flag off the card does not exist. */}
            {process.env.ACCOUNT_SELF_DELETE_ENABLED === "true" && user.email && (
              <section id="sec-delete" className="royal-card mt-3 flex scroll-mt-24 flex-col gap-3 p-4">
                <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tDelete("title")}</h2>
                <DeleteAccountCard email={user.email} supportEmail={SUPPORT_EMAIL} />
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
