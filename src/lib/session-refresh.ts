/** Event name shared by SessionNav and the actions that change the header's numbers. */
export const SESSION_REFRESH_EVENT = "cl:session-refresh";

/**
 * Asks the header to re-read its unread and needs-attention numbers. The header is no longer re-rendered by
 * router.refresh() (the layout does not read the session), so an action that changes a count calls this too.
 */
export function refreshSessionCounts(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_REFRESH_EVENT));
}
