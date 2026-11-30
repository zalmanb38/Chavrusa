import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import ProfileForm from "@/components/ProfileForm";
import ProfileProgressStrip from "@/components/ProfileProgress";
import PhoneVerification from "@/components/PhoneVerification";
import NotificationChannel from "@/components/NotificationChannel";
import PhotoUpload from "@/components/PhotoUpload";
import AccountLinkedBanner from "@/components/AccountLinkedBanner";
import EmailUpdatedBanner from "@/components/EmailUpdatedBanner";
import ChangeEmailForm from "@/components/ChangeEmailForm";
import EmailPreferences from "@/components/EmailPreferences";
import { signedPhotoUrl, type ProfilePhoto } from "@/lib/photos";
import { smsAvailableFor } from "@/lib/sms";
import type { NotificationChannel as Channel } from "@/lib/notifications";
import type { Profile } from "@/lib/profile-options";
import type { ProfileContacts } from "@/lib/contacts";
import { ANCHORS, profileProgress } from "@/lib/profile-progress";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tAccount = await getTranslations("Account");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
      "id, name, username, languages, study_languages, topics, topic_other, level, city, country, region, neighborhood, meeting_spot, preference, availability, age_range, frequency, time_of_day, session_length, blurb, hidden_fields, display_name_set, is_active, is_looking, match_count, photo_public, phone, phone_verified",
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
  const { data: preference } = await supabase
    .from("notification_preferences")
    .select("channel, sms_opted_out_at, new_member_emails, activity_emails")
    .eq("id", user.id)
    .maybeSingle();

  const preferenceRow = preference as {
    channel: Channel;
    sms_opted_out_at: string | null;
    new_member_emails: boolean;
    activity_emails: boolean;
  } | null;

  const phone = (profile as { phone: string | null } | null)?.phone ?? null;

  const { data: nameRow } = await supabase
    .from("profile_names")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  const contactRow = contacts as ProfileContacts | null;
  const profileRow = profile as Profile | null;

  // Measured on what is saved, not on what is typed: the meter answers
  // "is my profile working?", and until Save has run the answer is
  // still whatever the database holds.
  const progress = profileProgress({
    name: profileRow?.name ?? "",
    topics: profileRow?.topics ?? [],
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

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-12 sm:px-8">
      {/* First on the page: the one element that answers "is this
          working yet?", and the only one that can send somebody
          straight to the answer that is still missing. */}
      <ProfileProgressStrip progress={progress} />
      <div id={ANCHORS.phone} className="scroll-mt-20">
        <PhoneVerification
          initialPhone={phone}
          initialVerified={
            (profile as { phone_verified: boolean } | null)?.phone_verified ??
            false
          }
        />
      </div>
      {/* Directly under the phone box, because the two text options
          depend on the number in it — and because a reason to verify is
          worth putting next to the thing it is a reason for. */}
      <NotificationChannel
        initialChannel={preferenceRow?.channel ?? "email"}
        phone={phone}
        phoneVerified={
          (profile as { phone_verified: boolean } | null)?.phone_verified ?? false
        }
        /* With no number on file yet there is no country to rule out,
           so the card asks them to verify rather than telling them
           their country is unsupported. */
        countryAllowed={!phone || smsAvailableFor(phone)}
        optedOut={Boolean(preferenceRow?.sms_opted_out_at)}
      />
      {/* The next screen after an OAuth round-trip, so this is where the
          one-time linking notice lands. */}
      <Suspense fallback={null}>
        <AccountLinkedBanner />
      </Suspense>

      {/* Where the confirmation link lands after an email change. */}
      <Suspense fallback={null}>
        <EmailUpdatedBanner />
      </Suspense>

      {/* The address is the account's identity, so changing it is an auth
          operation, not a profile edit — it lives in auth.users and moves
          only after the confirmation link is clicked. Shown because people
          forget which address they signed up with, and it is only ever
          your own, never anyone else's, at any match status. */}
      <section className="flex flex-col gap-1 border-t border-border pt-5">
        <h2 className="text-[11.5px] tracking-[0.14em] text-muted uppercase">
          {tAccount("emailLabel")}
        </h2>
        <p dir="ltr" className="text-[15px]">
          {user.email}
        </p>
        <p className="text-xs text-muted">{tAccount("emailHint")}</p>
        <ChangeEmailForm locale={locale} />
      </section>

      {/* Directly under the address it is sent to, which is the question
          anybody reading a mail setting asks first. */}
      <EmailPreferences
        initialEnabled={preferenceRow?.new_member_emails ?? true}
        initialActivityEnabled={preferenceRow?.activity_emails ?? true}
      />

      <div id={ANCHORS.photo} className="scroll-mt-20">
        <PhotoUpload
          initialStatus={photoRow?.status ?? null}
          initialUrl={photoUrl}
          initialNote={photoRow?.review_note ?? ""}
          initialPublic={profile?.photo_public ?? false}
        />
      </div>
      <ProfileForm
        initialProfile={profileRow}
        initialContacts={contactRow}
        initialFullName={(nameRow as { full_name: string } | null)?.full_name ?? ""}
        accountEmail={user.email ?? ""}
      />
    </div>
  );
}
