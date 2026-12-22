/**
 * Server side of the aggregate advertising totals (migration 0080).
 *
 * Off unless ATTRIBUTION_START holds the date measuring began, e.g. "2027-01-05T00:00:00Z". Accounts made before it are
 * never counted. Unset it to switch everything off: no script on the page, no request, no admin tab.
 */
export function attributionStart(): Date | null {
  const value = process.env.ATTRIBUTION_START;
  if (!value) return null;
  const start = new Date(value);
  return Number.isNaN(start.getTime()) || start.getTime() > Date.now() ? null : start;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Whether this account may still need counting. The database decides for good; this keeps everyone else from asking.
 * An account qualifies for two days from the moment its address was confirmed, in the first week of its life.
 */
export function mayBeNewRegistration(createdAt: string | undefined, confirmedAt: string | undefined): boolean {
  const start = attributionStart();
  const made = createdAt ? new Date(createdAt).getTime() : NaN;
  const confirmed = confirmedAt ? new Date(confirmedAt).getTime() : NaN;
  return start !== null && made >= start.getTime() && made > Date.now() - 7 * DAY && confirmed > Date.now() - 2 * DAY;
}

// "bot" needs what follows it in a crawler's name: Cubot is a make of phone.
const AUTOMATED = /bot[/;)]|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp\/|curl|wget|python|node-fetch|axios/i;

/** Requests from our own pages in an ordinary browser. Nothing read here is stored. */
export function fromOwnPage(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    if (new URL(origin).host !== host) return false;
  } catch {
    return false;
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const agent = request.headers.get("user-agent") ?? "";
  return agent !== "" && !AUTOMATED.test(agent);
}

/** A small JSON object, or null. */
export async function smallJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => "");
  if (!text || text.length > 500) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
