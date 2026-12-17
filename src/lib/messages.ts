export const MAX_MESSAGE_LENGTH = 2000;

export interface Message {
  id: string;
  connect_request_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export const MESSAGE_COLUMNS =
  "id, connect_request_id, sender_id, body, created_at, read_at";

/**
 * Unread means: sent by the other person, and not yet marked read. Your
 * own messages are never unread to you, which is easy to get wrong in a
 * count query and produces a badge that never clears.
 */
export function unreadCount(messages: Message[], viewerId: string): number {
  return messages.filter((m) => m.sender_id !== viewerId && m.read_at === null)
    .length;
}

function fractionalSeconds(timestamp: string): string {
  return (timestamp.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0");
}

// Server rows win when an acknowledgement and a snapshot overlap. Both
// timestamps come from the same database and use its UTC representation.
export function mergeThreadMessages(snapshot: Message[], sent: Message[]): Message[] {
  const rows = new Map(sent.map((row) => [row.id, row]));
  for (const row of snapshot) rows.set(row.id, row);
  return [...rows.values()].sort((a, b) => {
    const millis = Date.parse(a.created_at) - Date.parse(b.created_at);
    if (millis) return millis;
    // Postgres retains fractional seconds beyond JavaScript's milliseconds.
    return fractionalSeconds(a.created_at).localeCompare(fractionalSeconds(b.created_at))
      || a.id.localeCompare(b.id);
  });
}

/**
 * After a send whose answer never arrived (the network dropped mid-request),
 * did the message in fact get stored? Looks for a message of the viewer's
 * with the same text that was not in the thread before the attempt.
 *
 * Without this, a retry after a lost acknowledgement posts the same words
 * twice. Ids rather than clocks: the browser's clock and the database's
 * need not agree.
 */
export function findDeliveredSend(
  messages: Message[],
  viewerId: string,
  body: string,
  knownIds: ReadonlySet<string>,
): Message | null {
  const wanted = body.trim();
  return (
    messages.find(
      (m) => m.sender_id === viewerId && !knownIds.has(m.id) && m.body.trim() === wanted,
    ) ?? null
  );
}
