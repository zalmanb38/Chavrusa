/**
 * Ends every sign-in of this account except the one making the call.
 *
 * Called right after a password has been set through the recovery link:
 * somebody recovers an account because they no longer trust who might be
 * in it, so a session opened earlier on a lost phone or a shared computer
 * must not keep working on the strength of the old password. Supabase
 * does not do this by itself when a password changes.
 *
 * Best-effort on purpose. The password has already changed by the time
 * this runs, so a failure here must not turn a successful reset into an
 * error screen; it is reported to the caller as `false` and logged.
 */
export interface SessionRevoker {
  auth: {
    signOut(options: {
      scope: "others";
    }): Promise<{ error: { message: string } | null }>;
  };
}

export async function endOtherSessions(client: SessionRevoker): Promise<boolean> {
  try {
    const { error } = await client.auth.signOut({ scope: "others" });
    if (error) {
      console.error("endOtherSessions: sign-out of other sessions failed", error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.error("endOtherSessions: sign-out of other sessions threw", error);
    return false;
  }
}
