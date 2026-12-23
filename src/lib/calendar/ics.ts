/** Builds an iCalendar (.ics) event for a confirmed chavrusa session. Pure; no network. */
export interface IcsEvent {
  uid: string; // stable id, e.g. the session id
  title: string;
  startsAt: Date;
  endsAt?: Date; // default: one hour
  description?: string;
  url?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
function utc(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
/** RFC 5545 line folding at 75 octets, counted in UTF-8 bytes, never splitting a character. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function vevent(e: IcsEvent, now: Date): string[] {
  const end = e.endsAt ?? new Date(e.startsAt.getTime() + 3600_000);
  if (!(end > e.startsAt)) throw new Error("event must end after it starts");
  return [
    "BEGIN:VEVENT",
    `UID:${e.uid.replace(/[^A-Za-z0-9@._-]/g, "")}@chavrusalink.com`,
    `DTSTAMP:${utc(now)}`,
    // Rises with every download, so re-importing a changed event updates the
    // earlier copy (same UID) instead of adding a duplicate.
    `SEQUENCE:${Math.floor(now.getTime() / 60000)}`,
    `DTSTART:${utc(e.startsAt)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:${escapeText(e.title)}`,
    ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    "END:VEVENT",
  ];
}

/**
 * One calendar with several events (a weekly seder's upcoming weeks). Every
 * event is a plain UTC instant, so zone and daylight-saving changes are
 * already resolved by the caller and nothing here can drift.
 */
export function buildIcsCalendar(events: IcsEvent[], now: Date = new Date()): string {
  if (events.length === 0) throw new Error("no events");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Chavrusa Link//Sessions//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events.flatMap((e) => vevent(e, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function buildIcs(e: IcsEvent, now: Date = new Date()): string {
  return buildIcsCalendar([e], now);
}
