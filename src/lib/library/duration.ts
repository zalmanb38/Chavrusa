/**
 * The value placed into the approved pathMinutes sentence ("About {n} minutes"): a single number, or a range
 * written with an en dash. In Hebrew the value is wrapped in a left-to-right isolate so the digits and the dash
 * keep their reading order inside right-to-left text. The surrounding words come only from the approved wording.
 */
export function minutesValue(minutes: number | [number, number] | undefined, locale: string): string | null {
  if (minutes === undefined) return null;
  const v = Array.isArray(minutes) ? (minutes[0] === minutes[1] ? String(minutes[0]) : `${minutes[0]}\u2013${minutes[1]}`) : String(minutes);
  return locale === "he" ? `\u2066${v}\u2069` : v;
}
