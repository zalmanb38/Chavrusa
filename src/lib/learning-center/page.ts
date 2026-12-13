// Shared guard for every My Learning Center page.
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { learningCenterEnabled } from "./flag";

/** Feature off: 404. Signed out: login, returning to this page. Otherwise the member and their own client. */
export async function requireMember(locale: string, path: string) {
  if (!learningCenterEnabled()) notFound();
  return requireOwner(locale, path);
}

/**
 * Signed-in member only; does NOT depend on the feature switch. Used by the one page that offers a member their own
 * download and delete-all, which must keep working while the Learning Center is switched off.
 */
export async function requireOwner(locale: string, path: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect({ href: `/login?next=${encodeURIComponent(`/${locale}${path}`)}`, locale });
    throw new Error("unreachable");
  }
  return { supabase, user };
}
