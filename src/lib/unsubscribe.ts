import { createHmac, timingSafeEqual } from "crypto";
import { SITE_URL } from "@/lib/site";

/**
 * The two kinds of email somebody can stop.
 *
 * "activity" is everything about their own requests, chavrusas and
 * messages; "community" is the weekly note about people who have joined.
 * Account email — confirm your address, password reset, email change, a
 * reply to a message they sent us — is deliberately absent: there is no
 * link to turn those off, and no List-Unsubscribe header on them either,
 * because a mail client offering an unsubscribe button on a password
 * reset is offering to lock somebody out of their own account.
 */
export type EmailList = "activity" | "community";

/** The column each list switches. */
export const LIST_COLUMN: Record<EmailList, string> = {
  activity: "activity_emails",
  community: "new_member_emails",
};

/**
 * Links in email carry a token rather than an id, so that clicking one
 * cannot switch off anybody but its own recipient, and so that it works
 * with nobody signed in — which is the whole point: somebody who wants
 * the email to stop should not have to find their password first.
 *
 * The signing key is UNSUBSCRIBE_SECRET when it is set, and the
 * service-role key otherwise. That means this needs nothing new
 * configured to work, and a secret of its own can be added later to
 * rotate every outstanding link without touching the database.
 */
function signingKey(): string | null {
  return (
    process.env.UNSUBSCRIBE_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    null
  );
}

function base64url(value: Buffer | string): string {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function signature(payload: string, key: string): string {
  return base64url(createHmac("sha256", key).update(payload).digest());
}

/**
 * `<base64url payload>.<base64url hmac>`. Null when there is no key to
 * sign with, so a misconfigured server sends email with no unsubscribe
 * link rather than one that cannot be honoured.
 */
export function unsubscribeToken(
  userId: string,
  list: EmailList,
): string | null {
  const key = signingKey();
  if (!key) return null;

  const payload = base64url(`${userId}:${list}`);
  return `${payload}.${signature(payload, key)}`;
}

/** The member and list a token names, or null if it was not ours. */
export function readUnsubscribeToken(
  token: string,
): { userId: string; list: EmailList } | null {
  const key = signingKey();
  if (!key) return null;

  const [payload, provided] = token.split(".");
  if (!payload || !provided) return null;

  const expected = signature(payload, key);
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);

  // Length first: timingSafeEqual throws on a mismatch rather than
  // returning false.
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  const separator = decoded.lastIndexOf(":");
  if (separator < 1) return null;

  const userId = decoded.slice(0, separator);
  const list = decoded.slice(separator + 1);

  if (list !== "activity" && list !== "community") return null;
  if (!userId) return null;

  return { userId, list };
}

/** Where the footer link in an email points. */
export function unsubscribePageUrl(token: string, locale: string): string {
  return `${SITE_URL}/${locale}/unsubscribe?t=${encodeURIComponent(token)}`;
}

/**
 * The headers that give Gmail and Outlook their own built-in Unsubscribe
 * button. One-click, so the mail client POSTs and never shows the reader
 * a page: /api/unsubscribe answers it.
 *
 * Both headers together, or neither — a List-Unsubscribe-Post without a
 * URL to post to is worse than no header at all.
 */
export function unsubscribeHeaders(token: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${SITE_URL}/api/unsubscribe?t=${encodeURIComponent(token)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
