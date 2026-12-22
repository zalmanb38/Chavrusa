// The writes behind Suggest-a-time, Confirm, Withdraw and Suggest-a-different-time.
//
// Kept apart from the components so every outcome can be tested. Only "ok"
// and "recovered" mean the change is saved: those alone may close an editor,
// clear what was typed or send a notification.
//
// Outcomes:
//   ok         saved, and the response said so
//   recovered  the response was lost or empty, but re-reading the row shows
//              OUR change is stored. Treated as saved. The caller notifies;
//              notify is idempotent per row state (see PR #163's durable
//              claims, key `<type>:<id>:<updated_at>`), so a repeat is safe.
//   stale      someone else changed the row first; nothing of ours applied
//   error      the write definitely did not happen (error response, or the
//              request failed and the row is unchanged)
//   unknown    could not tell (the re-read failed too); the caller refreshes
//              so the page shows the authoritative state and keeps typed input

export type SessionAction = "confirm" | "cancel" | "counter";
export type SessionOutcome = "ok" | "recovered" | "stale" | "error" | "unknown";

export interface SessionRow {
  id: string;
  status: string;
  proposed_by: string;
  scheduled_at: string;
  updated_at: string;
}

type Result<T> = { data: T | null; error: unknown };
interface Query<T> extends PromiseLike<Result<T>> {
  eq(column: string, value: unknown): Query<T>;
  neq(column: string, value: unknown): Query<T>;
  order(column: string, opts?: { ascending?: boolean }): Query<T>;
  limit(n: number): Query<T>;
  select(columns: string): Query<T>;
  single(): Query<T>;
  maybeSingle(): Query<T>;
}
export interface SessionsClient {
  from(table: "study_sessions"): {
    update(patch: Record<string, unknown>): Query<{ id: string }[]>;
    insert(row: Record<string, unknown>): Query<{ id: string }>;
    select(columns: string): Query<SessionRow & { id: string }>;
  };
}

const REREAD_ATTEMPTS = 3;

/** Pause between re-read attempts; tests set it to 0. */
export const rereadConfig = { delayMs: 300 };

const sameInstant = (a: unknown, b: unknown) =>
  new Date(String(a)).getTime() === new Date(String(b)).getTime();

/** Does the stored row show OUR change, written after the version we saw? */
export function committedByMe(
  row: SessionRow,
  session: { updated_at: string; proposed_by: string; scheduled_at: string },
  currentUserId: string,
  action: SessionAction,
  patch: Record<string, unknown>,
): boolean {
  if (row.updated_at === session.updated_at) return false;
  if (action === "cancel") return row.status === "cancelled";
  if (action === "confirm") {
    return (
      row.status === "confirmed" &&
      row.proposed_by === session.proposed_by &&
      sameInstant(row.scheduled_at, session.scheduled_at)
    );
  }
  return (
    row.status === "proposed" &&
    row.proposed_by === currentUserId &&
    sameInstant(row.scheduled_at, patch.scheduled_at)
  );
}

export async function updateSession(
  client: SessionsClient,
  session: { id: string; status: string; updated_at: string; proposed_by: string; scheduled_at: string },
  currentUserId: string,
  action: SessionAction,
  patch: Record<string, unknown>,
  rereadDelayMs = rereadConfig.delayMs,
): Promise<SessionOutcome> {
  // Only act on the row as the screen last saw it: same status, same version.
  // Confirming or countering needs an open proposal and is for the person who
  // did NOT propose it; either person may also cancel a confirmed session.
  let query = client
    .from("study_sessions")
    .update(patch)
    .eq("id", session.id)
    .eq("status", action === "cancel" && session.status === "confirmed" ? "confirmed" : "proposed")
    .eq("updated_at", session.updated_at);
  if (action !== "cancel") query = query.neq("proposed_by", currentUserId);

  let uncertain = false;
  try {
    const { data, error } = await query.select("id");
    // An error RESPONSE means the database refused: nothing was written.
    if (error) return "error";
    if (data && data.length > 0) return "ok";
  } catch {
    uncertain = true; // the request may or may not have committed
  }

  // Zero rows, or no answer: ask the database what is true now. A failed
  // re-read is retried a few times before the outcome is called unknown, so
  // a brief network blip does not push the person into resubmitting.
  let row: SessionRow | null = null;
  let read = false;
  for (let attempt = 0; attempt < REREAD_ATTEMPTS && !read; attempt++) {
    if (attempt > 0 && rereadDelayMs > 0) await new Promise((r) => setTimeout(r, rereadDelayMs * attempt));
    try {
      const res = await client
        .from("study_sessions")
        .select("id, status, proposed_by, scheduled_at, updated_at")
        .eq("id", session.id)
        .maybeSingle();
      if (!res.error) {
        row = res.data;
        read = true;
      }
    } catch {
      /* try again */
    }
  }
  // Still not known. A later submit is safe: the guarded write matches no row
  // if this one committed, and that path reconciles instead of rewriting.
  if (!read) return "unknown";

  if (row && committedByMe(row, session, currentUserId, action, patch)) return "recovered";
  if (uncertain && row && row.updated_at === session.updated_at) return "error";
  return "stale";
}

export interface ProposeResult {
  /** "stale" only when moving a session: it changed, or a move is already open. */
  outcome: "ok" | "recovered" | "stale" | "error";
  id?: string;
}

export async function proposeSession(
  client: SessionsClient,
  input: {
    connectRequestId: string;
    currentUserId: string;
    iso: string;
    note: string;
    /** The confirmed session this would move. It stays as it is until the other person confirms. */
    replacesSessionId?: string;
  },
): Promise<ProposeResult> {
  try {
    const { data, error } = await client
      .from("study_sessions")
      .insert({
        connect_request_id: input.connectRequestId,
        proposed_by: input.currentUserId,
        scheduled_at: input.iso,
        note: input.note,
        // Left out entirely for an ordinary suggestion, so that one still
        // saves on a database without the column.
        ...(input.replacesSessionId ? { replaces_session_id: input.replacesSessionId } : {}),
      })
      .select("id")
      .single();
    if (data && !error) return { outcome: "ok", id: data.id };
    // A duplicate (the same proposal already saved, e.g. a second click while the page was still catching up) is not a
    // failure: show it as saved rather than as an error.
    if (error && ((error as { code?: string }).code === "23505" || (error as { status?: number }).status === 409)) {
      const own = await findOwn();
      return own.outcome === "error" && input.replacesSessionId ? { outcome: "stale" } : own;
    }
    // Refused: the session being moved is no longer confirmed or has begun.
    if (input.replacesSessionId && error && (error as { code?: string }).code === "42501") return { outcome: "stale" };
    return { outcome: "error" };
  } catch {
    // The request failed in flight: it may have committed. Look for our row
    // rather than let a retry create a second identical proposal.
    return await findOwn();
  }

  async function findOwn(): Promise<ProposeResult> {
    try {
      let query = client
        .from("study_sessions")
        .select("id")
        .eq("connect_request_id", input.connectRequestId)
        .eq("proposed_by", input.currentUserId)
        .eq("scheduled_at", input.iso)
        .eq("status", "proposed");
      if (input.replacesSessionId) query = query.eq("replaces_session_id", input.replacesSessionId);
      const { data } = await query
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data?.id) return { outcome: "recovered", id: data.id };
    } catch {
      /* fall through */
    }
    return { outcome: "error" };
  }
}
