import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  authLocale,
  authReturnPath,
  classifyEmailChangeReturn,
  isEmailChangeNext,
  localizedAuthPath,
} from "@/lib/auth-return";
import { maybeSendWelcomeEmail } from "@/lib/welcome-email";

// Handles the redirect back from Supabase after email confirmation or an
// OAuth (e.g. Google) sign-in, exchanging the auth code for a session.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  let exchangeFailedWithCode = false;
  const next = searchParams.get("next");
  const locale = authLocale(searchParams.get("locale"));
  const flow = searchParams.get("flow");
  const flowId = searchParams.get("sb_flow_id");

  if (code) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        code,
        flowId === null ? undefined : { flowId },
      );

      if (!error) {
        if (isEmailChangeNext(next)) {
          return NextResponse.redirect(
            new URL(localizedAuthPath("/email-change?status=done", emailChangeLocale(locale, next)), origin),
          );
        }
        const destination = new URL(localizedAuthPath(authReturnPath(next ?? "/"), locale), origin);
        // Email sign-ups are welcomed here, once the address is verified.
        // Never blocks sign-in; a no-op unless the feature flag is on and
        // the database says this member is eligible and not yet welcomed.
        if (data?.user?.id) await maybeSendWelcomeEmail(data.user.id, locale);
        const linked = await noteAccountLinking(data?.user?.id, data?.user);
        if (linked) destination.searchParams.set("linked", "1");
        return NextResponse.redirect(destination);
      }
      exchangeFailedWithCode = true;
    } catch {
      // Use the same recovery screen if the exchange cannot reach Auth.
      exchangeFailedWithCode = true;
    }
  }

  // First click of a secure email change: no code, but not a failure.
  // The other address still has to confirm.
  if (!code && isEmailChangeNext(next)) {
    const outcome = classifyEmailChangeReturn(searchParams);
    if (outcome !== "failed") {
      // No fragment override here: for "check" the browser must keep it.
      return NextResponse.redirect(
        new URL(localizedAuthPath(`/email-change?status=${outcome}`, emailChangeLocale(locale, next)), origin),
      );
    }
  }

  const recoveryLocale = locale ?? authLocale(authReturnPath(next).split(/[/?#]/)[1]);
  const recovery = new URL(localizedAuthPath("/login", recoveryLocale), origin);
  recovery.searchParams.set("error", "auth_callback_failed");
  if (flow === "google" || flow === "confirmation") recovery.searchParams.set("flow", flow);
  // A confirmation link that reached us with a code was verified by Auth; only the automatic sign-in here failed (typically the
  // link was opened in a different browser from the one that signed up). Without a code the link itself was bad or expired.
  if (flow === "confirmation" && exchangeFailedWithCode) recovery.searchParams.set("verified", "maybe");
  if (next) recovery.searchParams.set("next", authReturnPath(next));
  // An expired link may send its error in a fragment. Explicitly replace
  // that fragment so provider details do not carry over to the login page.
  return NextResponse.redirect(`${recovery}#`);
}

function emailChangeLocale(locale: ReturnType<typeof authLocale>, next: string | null) {
  return locale ?? authLocale(authReturnPath(next).split(/[/?#]/)[1]);
}

/**
 * Whether to tell this person their sign-in methods now share an account.
 *
 * Supabase links an OAuth identity to an existing user when the email
 * matches and is verified, which is what 3D asks for — the person never
 * sees "that email is already taken". But it happens silently, so the
 * first time someone who signed up with a password arrives via Google,
 * they should be told once that both routes now reach the same place.
 *
 * Recorded on the profile rather than carried in the URL, because a query
 * parameter would say it again on every subsequent Google sign-in.
 */
async function noteAccountLinking(
  userId: string | undefined,
  user: { identities?: { provider: string }[] | null } | null | undefined,
): Promise<boolean> {
  if (!userId || !user) return false;

  const providers = new Set((user.identities ?? []).map((i) => i.provider));
  if (providers.size < 2) return false;

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("auth_link_notice_at")
      .eq("id", userId)
      .maybeSingle();

    if (profile?.auth_link_notice_at) return false;

    await admin
      .from("profiles")
      .update({ auth_link_notice_at: new Date().toISOString() })
      .eq("id", userId);

    return true;
  } catch (error) {
    // Never block a sign-in over a banner.
    console.error("Could not record the account-linking notice", error);
    return false;
  }
}
