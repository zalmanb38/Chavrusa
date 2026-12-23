import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";

/**
 * Server-side suspension gate for member pages.
 *
 * SuspensionGate (the (member) layout) DRAWS the suspension screen, but a
 * layout cannot stop the page under it: Next renders both, and whatever the
 * page fetched is serialised into the response (HTML and RSC payload) no
 * matter what the layout shows. So every member page calls
 * requireActiveMember() BEFORE its first query. For a suspended account it
 * throws a redirect to the contact page, so no query runs and nothing about
 * anyone else is sent. A test (scripts/test-suspension-gate.mjs) fails if a
 * page under (member) forgets it.
 *
 * Fails closed: if the account's standing cannot be read, the request errors
 * (the member sees the retry screen) instead of carrying on as if active.
 * Visitors who are not signed in are left to each page's own login handling.
 *
 * Not used, on purpose, where a suspended member keeps access: contact,
 * privacy, terms, safety, about, the Library, login, confirm-age,
 * learning/your-data, and the contact, account-delete and learning-data
 * API routes. The database (migration 0050) is the second line of defence.
 */
type Standing = "active" | "suspended" | "signed-out" | "unknown";

export const getMemberStanding = cache(async (): Promise<Standing> => {
  const { supabase, user } = await getRequestAuth();
  if (!user) return "signed-out";
  const { data, error } = await supabase
    .from("profiles")
    .select("suspended")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    console.error("member standing: lookup failed", error.code);
    return "unknown";
  }
  return data?.suspended === true ? "suspended" : "active";
});

/** True only for a signed-in, confirmed-suspended account (the layout's screen). */
export const isSuspendedMember = cache(
  async (): Promise<boolean> => (await getMemberStanding()) === "suspended",
);

/** Page guard. Call first, before any query for other members' data. */
export async function requireActiveMember(locale: string): Promise<void> {
  const standing = await getMemberStanding();
  if (standing === "suspended") redirect({ href: "/contact", locale });
  if (standing === "unknown") throw new Error("member standing unavailable");
}
