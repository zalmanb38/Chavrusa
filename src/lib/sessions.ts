export type SessionStatus = "proposed" | "confirmed" | "cancelled";

export interface StudySession {
  id: string;
  connect_request_id: string;
  proposed_by: string;
  scheduled_at: string;
  status: SessionStatus;
  note: string;
  /** Version stamp: lets an action refuse to overwrite a newer state. */
  updated_at: string;
  /**
   * The confirmed session this one would move, or moved. Absent (not null)
   * when the database does not have migration 0075, which is what tells the
   * page not to offer moving a session at all.
   */
  replaces_session_id?: string | null;
}

/** What a card needs to know about the other sessions around it. */
export interface SessionMove {
  /** The time this session would replace, or did. */
  from: string | null;
  /** Whether either person may suggest a new time for this confirmed session. */
  canMove: boolean;
}

/**
 * Pairs each session with the one it moves. A session whose move was agreed is
 * left out: the new one carries its old time, so listing it as "cancelled"
 * beside that would say something happened that didn't.
 */
export function arrangeSessions(
  sessions: StudySession[],
): { session: StudySession; move: SessionMove }[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const movesOf = (id: string) => sessions.filter((s) => s.replaces_session_id === id);
  const wasMoved = (s: StudySession): boolean =>
    s.status === "cancelled" &&
    movesOf(s.id).some((m) => m.status === "confirmed" || wasMoved(m));

  return sessions
    .filter((s) => !wasMoved(s))
    .map((s) => {
      const original = s.replaces_session_id ? byId.get(s.replaces_session_id) : undefined;
      const replacesIt =
        !!original &&
        ((s.status === "proposed" && original.status === "confirmed") ||
          (s.status === "confirmed" && original.status === "cancelled"));
      return {
        session: s,
        move: {
          from: replacesIt ? original.scheduled_at : null,
          canMove:
            s.status === "confirmed" &&
            s.replaces_session_id !== undefined &&
            !movesOf(s.id).some((m) => m.status === "proposed"),
        },
      };
    });
}
