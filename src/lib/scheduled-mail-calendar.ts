// Calendar policy applies only to scheduled promotional/community mail.
// Each location's sunset must belong to the same local civil date as the send.
export interface MailCalendarLocation {
  timeZone: string;
  sunset: Date;
}

type Gate = "allowed" | "restricted" | "unknown";

const months = new Set(["Tishri", "Heshvan", "Kislev", "Tevet", "Shevat", "Adar",
  "Adar I", "Adar II", "Nisan", "Iyar", "Sivan", "Tamuz", "Av", "Elul"]);
const hebrew = new Intl.DateTimeFormat("en-US-u-ca-hebrew", {
  timeZone: "UTC", month: "long", day: "numeric",
});

function civilDate(instant: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    calendar: "gregory", timeZone, year: "numeric", month: "numeric", day: "numeric",
  }).formatToParts(instant);
  const number = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return new Date(Date.UTC(number("year"), number("month") - 1, number("day"), 12));
}

function dayStatus(date: Date, civil: boolean): Gate {
  const parts = hebrew.formatToParts(date);
  const month = parts.find(p => p.type === "month")?.value ?? "";
  const day = Number(parts.find(p => p.type === "day")?.value);
  const dow = date.getUTCDay();
  if (!months.has(month) || !day) return "unknown";
  if (civil && (dow === 5 || dow === 6)) return "restricted";
  const delayedFast = (normal: number) => day === normal || (day === normal + 1 && dow === 0);
  const blocked =
    (month === "Elul" && day === 29) ||
    (month === "Tishri" && (day <= 2 || delayedFast(3) || [9,10].includes(day) || (day >= 14 && day <= 23))) ||
    (month === "Tevet" && day === 10) ||
    ((month === "Adar" || month === "Adar II") &&
      ((day >= 13 && day <= 15) || (day === 11 && dow === 4))) ||
    (month === "Nisan" && ((day >= 14 && day <= 22) || (day === 12 && dow === 4))) ||
    (month === "Sivan" && day >= 5 && day <= 7) ||
    (month === "Tamuz" && delayedFast(17)) || (month === "Av" && delayedFast(9));
  return blocked ? "restricted" : "allowed";
}

export function scheduledMailGate(now: Date, locations: readonly MailCalendarLocation[] | null): Gate {
  if (!locations?.length || !Number.isFinite(now.getTime())) return "unknown";
  try {
    for (const { timeZone, sunset } of locations) {
      if (!timeZone || !Number.isFinite(sunset?.getTime())) return "unknown";
      const today = civilDate(now, timeZone);
      if (+civilDate(sunset, timeZone) !== +today) return "unknown";
      const status = dayStatus(today, true);
      if (status !== "allowed") return status;
      // Keep a restricted civil day blocked through its evening. At sunset
      // also check the incoming Hebrew day, using civil arithmetic across DST.
      if (now >= sunset) {
        today.setUTCDate(today.getUTCDate() + 1);
        const incoming = dayStatus(today, false);
        if (incoming !== "allowed") return incoming;
      }
    }
    return "allowed";
  } catch {
    return "unknown";
  }
}

// No approved source for required locations and their sunset instants yet.
// Never infer these from a language, server clock, or a country-wide centroid.
export function digestCalendarGate(now: Date): Gate {
  return scheduledMailGate(now, null);
}

// Investigational bound for contemporary civil time zones (UTC-12 to UTC+14).
// Iterate every intervening civil date, including offsets between whole hours.
// Neither a sunset time nor a recipient's location is needed. The observance
// date relative to the civil date at polar locations/date line awaits review.
export function globalMailCandidate(now: Date): Gate {
  const ms = now.getTime();
  if (!Number.isFinite(ms) || now.getUTCFullYear() < 2026 || now.getUTCFullYear() > 2035 ||
      hebrew.resolvedOptions().calendar !== "hebrew") return "unknown";
  const dayMs = 86400000;
  const west = Math.floor((ms - 12 * 3600000) / dayMs);
  const east = Math.floor((ms + 14 * 3600000) / dayMs);
  for (let index = west; index <= east; index++) {
    const date = new Date((index + 0.5) * dayMs);
    const civil = dayStatus(date, true);
    if (civil !== "allowed") return civil;
    date.setUTCDate(date.getUTCDate()+1);
    const incoming = dayStatus(date, true);
    if (incoming !== "allowed") return incoming;
  }
  return "allowed";
}
