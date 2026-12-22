// Which civil date is "today" for a member. A saved time zone is authoritative. A member who has not saved
// settings gets their browser's date instead, passed once as ?d=YYYY-MM-DD by TodayZoneSync (nothing is stored, no
// cookie); with neither, UTC is used. A passed date is believed only when it is within a day of the server's own
// UTC date, which is every real time zone.

export interface Civil { y: number; m: number; d: number }

export function parseDateParam(value: unknown, now: number = Date.now()): Civil | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const at = Date.UTC(y, mo - 1, d);
  const back = new Date(at);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  const utcToday = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  if (Math.abs(at - utcToday) > 86400000) return null;
  return { y, m: mo, d };
}
