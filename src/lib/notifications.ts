import { getTranslations } from "next-intl/server";
import { hasLocale } from "next-intl";
import type { SupabaseClient } from "@supabase/supabase-js";
import { routing } from "@/i18n/routing";
import { sendEmail, type Dispatch } from "@/lib/email";
import { countSegments, sendSms, smsAvailableFor } from "@/lib/sms";
import { renderEmailHtml, renderEmailText } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import { topicName } from "@/lib/topic-names";
import type { TopicKey } from "@/lib/profile-options";
import {
  unsubscribeHeaders,
  unsubscribePageUrl,
  unsubscribeToken,
} from "@/lib/unsubscribe";

/**
 * Everything the site tells a member about. Each one is an email, a
 * text, or both, depending on what they chose.
 */
export type NotificationKind =
  | "connect_request"
  | "request_accepted"
  | "session_proposed"
  | "session_countered"
  | "session_confirmed"
  | "new_message";

export type NotificationChannel = "email" | "sms" | "both";

export interface DeliverResult {
  emailSent: boolean;
  smsSent: boolean;
  /** Why a channel did not go out, for the server log. */
  notes: string[];
  /**
   * For each channel that was tried and failed: whether it provably did
   * not go out ("refused", "deferred") or may have ("ambiguous"). Empty
   * when everything that was attempted was sent, or nothing was attempted.
   */
  failures: Dispatch[];
  skipped?: "recipient_suspended" | "no_recipient";
}

/**
 * The new-message notification was written before the others and sits in
 * its own namespace under its own key names. Both are live copy, in four
 * languages, so they are mapped here rather than renamed.
 */
const EMAIL_COPY: Record<
  NotificationKind,
  { namespace: "Email" | "Emails"; prefix: string }
> = {
  connect_request: { namespace: "Email", prefix: "connect_request" },
  request_accepted: { namespace: "Email", prefix: "request_accepted" },
  session_proposed: { namespace: "Email", prefix: "session_proposed" },
  session_countered: { namespace: "Email", prefix: "session_countered" },
  session_confirmed: { namespace: "Email", prefix: "session_confirmed" },
  new_message: { namespace: "Emails", prefix: "newMessage" },
};

/**
 * People pick languages they speak, not an interface language, so their
 * first choice is the best signal we have about what to write to them in.
 */
function preferredLocale(languages: string[] | null | undefined): string {
  const first = (languages ?? []).find((l) => hasLocale(routing.locales, l));
  return first ?? routing.defaultLocale;
}

/**
 * Where a text points. Always the requests page, never the match itself:
 * the requests page already lists incoming requests, outgoing requests
 * and accepted good fits in one place, and a 36-character match id in
 * the link would push every Hebrew text from two billed segments to
 * three on its own. Email has no such budget and keeps its deep link.
 *
 * The scheme is dropped for the same reason — phones linkify a bare
 * domain, and "https://" is eight characters of a 70-character segment.
 */
function smsLink(locale: string): string {
  return `${SITE_URL.replace(/^https?:\/\//, "")}/${locale}/requests`;
}

interface Recipient {
  languages: string[] | null;
  suspended: boolean | null;
  phone: string | null;
  phone_verified: boolean | null;
}

interface Preference {
  channel: NotificationChannel;
  sms_opted_out_at: string | null;
  /** False means no email about their own requests at all. */
  activity_emails: boolean;
}

interface DeliverOptions {
  admin: SupabaseClient;
  recipientId: string;
  kind: NotificationKind;
  senderName: string;
  /** Where the email should land the reader, relative to the locale. */
  path: string;
  /**
   * Subjects a connect request named, already checked against the site's
   * list by the caller. Only the connect_request email uses them; the
   * text message is deliberately unchanged.
   */
  subjects?: TopicKey[];
}

/**
 * Sends one notification on whichever channels the recipient chose.
 *
 * Takes a service-role client because none of what it reads is visible
 * to the person who caused the notification: the recipient's address
 * lives in auth.users, and their channel preference is theirs alone
 * (migration 0034 gives notification_preferences no policy for anybody
 * else). Callers have already re-checked, against the database, that
 * the thing being announced actually happened.
 *
 * Never throws. Every caller is notifying somebody about an action that
 * has already succeeded.
 */
export async function deliver(options: DeliverOptions): Promise<DeliverResult> {
  const result: DeliverResult = { emailSent: false, smsSent: false, notes: [], failures: [] };
  try {
    await deliverNotification(options, result);
  } catch {
    result.notes.push("notification_delivery_failed");
    // Unknown how far it got: it may already have sent.
    result.failures.push("ambiguous");
  }
  return result;
}

async function deliverNotification({
  admin,
  recipientId,
  kind,
  senderName,
  path,
  subjects = [],
}: DeliverOptions, result: DeliverResult): Promise<void> {
  const { notes } = result;
  const [profileLookup, preferenceLookup] = await Promise.allSettled([
    admin
      .from("profiles")
      .select("languages, suspended, phone, phone_verified")
      .eq("id", recipientId)
      .maybeSingle(),
    admin
      .from("notification_preferences")
      .select("channel, sms_opted_out_at, activity_emails")
      .eq("id", recipientId)
      .maybeSingle(),
  ]);

  if (profileLookup.status === "rejected" || profileLookup.value.error) {
    notes.push("recipient_profile_lookup_failed");
    result.failures.push("deferred");
    return;
  }
  if (preferenceLookup.status === "rejected" || preferenceLookup.value.error) {
    notes.push("recipient_preferences_lookup_failed");
    result.failures.push("deferred");
    return;
  }
  const recipient = profileLookup.value.data as Recipient | null;
  if (!recipient) {
    notes.push("recipient_profile_missing");
    result.skipped = "no_recipient";
    return;
  }
  if (typeof recipient.suspended !== "boolean") {
    notes.push("recipient_suspension_unknown");
    return;
  }
  const preferenceRow = preferenceLookup.value.data;

  // A suspended account shouldn't be pulled back in by notifications,
  // on either channel.
  if (recipient.suspended) {
    result.skipped = "recipient_suspended";
    return;
  }

  const locale = preferredLocale(recipient.languages);
  const copy = EMAIL_COPY[kind];
  const t = await getTranslations({ locale, namespace: copy.namespace });
  const tSms = await getTranslations({ locale, namespace: "Sms" });
  // "Someone" has lived in the Email namespace since the first
  // notification; both channels read it from there rather than keeping
  // two translations of one word.
  const tShared = await getTranslations({ locale, namespace: "Email" });
  const name = senderName || tShared("someone");

  // No row means email, which is what the site did before preferences
  // existed — so every member who has never opened the setting keeps
  // the behaviour they already had.
  const preference = (preferenceRow as Preference | null) ?? {
    channel: "email" as NotificationChannel,
    sms_opted_out_at: null,
    activity_emails: true,
  };

  // An older row, written before 0043, has no value here; so does a row
  // somebody wrote through a client that does not know the column yet.
  // Either way the member has not asked for silence.
  const activityEmails = preference.activity_emails ?? true;

  const wantsEmail =
    preference.channel === "email" || preference.channel === "both";
  const wantsSms =
    preference.channel === "sms" || preference.channel === "both";

  if (wantsSms) {
    const reason = smsBlockedBecause(recipient, preference);
    const phone = recipient.phone;

    if (reason || !phone) {
      notes.push(`sms_skipped_${reason ?? "no_number"}`);
    } else {
      result.smsSent = await sendSmsWithinCap({
        admin,
        recipientId,
        kind,
        phone,
        body: tSms(kind, { name, link: smsLink(locale) }),
        notes,
        failures: result.failures,
      }).catch(() => {
        notes.push("sms_delivery_failed");
        result.failures.push("ambiguous");
        return false;
      });
    }
  }

  // The fallback is the point: somebody who chose texts only, and then
  // lost their verified number or replied STOP, must not quietly stop
  // hearing from the site altogether.
  //
  // Unless they asked for no email. Then the opt-out wins over the
  // fallback too — an unsubscribe that still sends mail whenever a text
  // fails is not an unsubscribe.
  const sendTheEmail = activityEmails && (wantsEmail || !result.smsSent);

  if (!activityEmails) notes.push("email_skipped_unsubscribed");

  if (sendTheEmail) {
    const authLookup = await admin.auth.admin.getUserById(recipientId).catch(() => null);
    if (!authLookup || authLookup.error) {
      notes.push("recipient_auth_lookup_failed");
      result.failures.push("deferred");
      return;
    }
    const to = authLookup.data?.user?.email;

    if (!to) {
      notes.push("no_email_on_file");
      if (!result.smsSent) result.skipped = "no_recipient";
    } else {
      if (!wantsEmail) notes.push("email_sent_as_fallback");

      // Null only when the server has no key to sign with, in which case
      // the email goes out with no way to stop it from inside — the
      // setting on the profile page is still there.
      const token = unsubscribeToken(recipientId, "activity");

      const content = {
        heading: t(`${copy.prefix}Heading`, { name }),
        // A request that named subjects says so in the one email it
        // already sends; one that did not reads exactly as before.
        paragraphs: [
          kind === "connect_request" && subjects.length > 0
            ? t(`${copy.prefix}BodySubjects`, {
                name,
                subjects: subjects.map((s) => topicName(s, locale)).join(", "),
              })
            : t(`${copy.prefix}Body`, { name }),
        ],
        action: { label: t(`${copy.prefix}Action`), path },
        footnote: t(`${copy.prefix}Footnote`),
        ...(token
          ? {
              unsubscribe: {
                label: tShared("unsubscribeLink"),
                url: unsubscribePageUrl(token, locale),
              },
            }
          : {}),
      };

      const email = await sendEmail({
        to,
        subject: t(`${copy.prefix}Subject`, { name }),
        text: renderEmailText(content, locale),
        html: renderEmailHtml(content, locale),
        ...(token ? { headers: unsubscribeHeaders(token) } : {}),
      });

      result.emailSent = email.sent;
      if (!email.sent) {
        notes.push("email_delivery_failed");
        result.failures.push(email.dispatch ?? "ambiguous");
      }
    }
  }

}

/**
 * The reasons a text does not go out to somebody who asked for one. Each
 * is a state they can see and act on in the settings card, which is why
 * they are named rather than collapsed into one failure.
 */
function smsBlockedBecause(
  recipient: Recipient | null,
  preference: Preference,
): string | null {
  if (preference.sms_opted_out_at) return "opted_out";
  if (!recipient?.phone_verified) return "not_verified";
  if (!recipient.phone) return "no_number";
  if (!smsAvailableFor(recipient.phone)) return "country_not_enabled";
  return null;
}

/**
 * Records the send before making it, so the cap cannot be raced, and so
 * a text that was refused never reaches the billed call. The same shape
 * as the verification limiter in 0012: checked and written in one
 * statement in the database, because serverless invocations share no
 * memory.
 */
async function sendSmsWithinCap({
  admin,
  recipientId,
  kind,
  phone,
  body,
  notes,
  failures,
}: {
  admin: SupabaseClient;
  recipientId: string;
  kind: NotificationKind;
  phone: string;
  body: string;
  notes: string[];
  failures: Dispatch[];
}): Promise<boolean> {
  const segments = countSegments(body);

  const { data: gate, error } = await admin.rpc("record_sms_send", {
    target_user: recipientId,
    send_kind: kind,
    send_segments: segments,
  });

  if (error) {
    // Fail closed. Without a working cap every notification is a billed
    // message, so a broken gate must not become an open one — the email
    // fallback below still reaches them.
    notes.push("sms_cap_unavailable");
    failures.push("deferred");
    return false;
  }

  const decision = gate as { allowed?: boolean } | null;

  if (!decision?.allowed) {
    notes.push("sms_capped");
    return false;
  }

  const result = await sendSms({ to: phone, body });

  if (!result.sent) {
    notes.push("sms_delivery_failed");
    failures.push(result.dispatch ?? "ambiguous");
    return false;
  }

  return true;
}
