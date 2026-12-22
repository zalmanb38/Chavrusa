// Hebrew numerals (gematria) for numbers below 1000, with or without the geresh and gershayim.

const ONES = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
const TENS = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
const HUNDREDS = ["", "ק", "ר", "ש", "ת"];

/** 16 becomes טז, 744 becomes תשמד. Only 1 to 999 are supported; the panel never needs more. */
export function hebrewLetters(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) throw new RangeError(`no Hebrew numeral for ${n}`);
  let out = "";
  let rest = n;
  while (rest >= 400) { out += "ת"; rest -= 400; }
  if (rest >= 100) { out += HUNDREDS[Math.floor(rest / 100)]; rest %= 100; }
  if (rest === 15) return out + "טו";
  if (rest === 16) return out + "טז";
  return out + TENS[Math.floor(rest / 10)] + ONES[rest % 10];
}

/** With the geresh after a single letter and the gershayim before the last of several (י״ב, ה׳). */
export function hebrewNumeral(n: number): string {
  const s = hebrewLetters(n);
  return s.length === 1 ? `${s}׳` : `${s.slice(0, -1)}״${s.slice(-1)}`;
}
