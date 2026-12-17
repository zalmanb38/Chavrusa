// The write behind Confirm / Withdraw / Suggest-a-different-time.
//
// Kept apart from SessionCard so the outcomes can be tested without a
// browser: "ok" is the only outcome that may close the editor, clear what
// was typed or send a notification.

export type SessionAction = "confirm" | "cancel" | "counter";
export type SessionOutcome = "ok" | "stale" | "error";

interface UpdateQuery extends PromiseLike<{ data: { id: string }[] | null; error: unknown }> {
  eq(column: string, value: unknown): UpdateQuery;
  neq(column: string, value: unknown): UpdateQuery;
  select(columns: string): UpdateQuery;
}
export interface SessionsClient {
  from(table: "study_sessions"): { update(patch: Record<string, unknown>): UpdateQuery };
}

export async function updateSession(
  client: SessionsClient,
  session: { id: string; updated_at: string },
  currentUserId: string,
  action: SessionAction,
  patch: Record<string, unknown>,
): Promise<SessionOutcome> {
  // Only act on the row as the screen last saw it: still proposed, same
  // version. Confirming or countering is for the person who did NOT propose.
  let query = client
    .from("study_sessions")
    .update(patch)
    .eq("id", session.id)
    .eq("status", "proposed")
    .eq("updated_at", session.updated_at);
  if (action !== "cancel") query = query.neq("proposed_by", currentUserId);

  try {
    const { data, error } = await query.select("id");
    if (error) return "error";
    // Zero rows: someone else got there first. Not a success.
    if (!data || data.length === 0) return "stale";
    return "ok";
  } catch {
    return "error";
  }
}
