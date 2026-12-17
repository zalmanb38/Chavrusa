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

const MESSAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A message id the browser may choose for its own send (a UUID). */
export function isMessageId(value: unknown): value is string {
  return typeof value === "string" && MESSAGE_ID.test(value);
}

/**
 * Each draft gets one logical identity, kept across retries of the same
 * text and replaced when the text changes. The id is stored as the
 * message's own id, so a retry after a lost acknowledgement cannot create a
 * second message, and two tabs that happen to send identical words each
 * have their own id and stay two messages.
 */
export function draftIdentity(
  current: { id: string; body: string } | null,
  body: string,
  makeId: () => string,
): { id: string; body: string } {
  const text = body.trim();
  return current && current.body === text ? current : { id: makeId(), body: text };
}

/** Did the send with this logical id reach the database? */
export function findDeliveredSend(
  messages: Message[],
  viewerId: string,
  id: string,
): Message | null {
  return messages.find((m) => m.id === id && m.sender_id === viewerId) ?? null;
}

/**
 * Does a send's response prove that THIS draft (by its logical id) was
 * stored? Anything else on a 2xx, such as an unreadable body, a body
 * without ok, or another message's id, proves nothing.
 */
export function acknowledgedSend(
  json: unknown,
  id: string,
): { id: string; created_at: string | null } | null {
  if (typeof json !== "object" || json === null) return null;
  const r = json as { ok?: unknown; id?: unknown; created_at?: unknown };
  if (r.ok !== true || r.id !== id) return null;
  return { id, created_at: typeof r.created_at === "string" ? r.created_at : null };
}
