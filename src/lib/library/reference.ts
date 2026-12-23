// Reference input: "2a", "13b", "ב׳ ע״א", "daf 2", "perek 3", "2".
//
// A bare daf number is ambiguous. It never resolves to an amud; the caller
// asks the learner to choose. Nothing here guesses.

import type { ReferenceRequest } from "./types";

const HEB_UNITS: Record<string, number> = {
  א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9,
};
const HEB_TENS: Record<string, number> = {
  י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70,
  פ: 80, ף: 80, צ: 90, ץ: 90,
};
const HEB_HUNDREDS: Record<string, number> = { ק: 100, ר: 200, ש: 300, ת: 400 };

/** Hebrew numeral letters (with geresh/gershayim) to a number, or null. */
export function hebrewNumeral(input: string): number | null {
  const letters = input.replace(/[׳״"'׳״\s.]/g, "");
  if (!letters) return null;
  let total = 0;
  for (const ch of letters) {
    const v = HEB_UNITS[ch] ?? HEB_TENS[ch] ?? HEB_HUNDREDS[ch];
    if (v === undefined) return null;
    total += v;
  }
  // 15 and 16 are written ט״ו / ט״ז, which already sums correctly.
  return total > 0 ? total : null;
}

export type ParsedInput =
  | { kind: "numeric"; parts: number[] }
  | { kind: "daf"; daf: number; amud: "a" | "b" }
  | { kind: "ambiguous-daf"; daf: number }
  | { kind: "perek"; perek: number }
  | { kind: "unsupported" };

const MAX_INPUT = 40;
const MAX_DAF = 200;

function westernNumber(s: string): number | null {
  if (!/^\d{1,3}$/.test(s)) return null;
  return Number(s);
}

/** Parse what a learner typed into the go-to-a-place box. */
export function parseReferenceInput(raw: string): ParsedInput {
  const input = raw.normalize("NFKC").trim().slice(0, MAX_INPUT);
  if (!input) return { kind: "unsupported" };

  // Perek N / פרק N, tried first so "perek 3" never reads as a daf.
  const perek = input.match(/^(?:perek|pereq|chapter|chap\.?|פרק)\s+(.+)$/i);
  if (perek) {
    const n = westernNumber(perek[1].trim()) ?? hebrewNumeral(perek[1]);
    return n && n <= 60 ? { kind: "perek", perek: n } : { kind: "unsupported" };
  }

  const stripped = input.replace(/^(?:daf|דף)\s+/i, "");

  // 2a, 13b, 2 a, 2:a — Latin amud letters.
  const latin = stripped.match(/^(\d{1,3})\s*[:.]?\s*([ab])$/i);
  if (latin) {
    const daf = Number(latin[1]);
    return daf >= 2 && daf <= MAX_DAF
      ? { kind: "daf", daf, amud: latin[2].toLowerCase() as "a" | "b" }
      : { kind: "unsupported" };
  }

  // ב׳ ע״א / ב ע"ב — Hebrew numeral, then ע״א (a) or ע״ב (b).
  const heb = stripped.match(/^(.+?)\s+ע[\u05f3\u05f4"']*([אב])$/);
  if (heb) {
    const daf = hebrewNumeral(heb[1]);
    if (daf && daf >= 2 && daf <= MAX_DAF) {
      return { kind: "daf", daf, amud: heb[2] === "א" ? "a" : "b" };
    }
    return { kind: "unsupported" };
  }

  // Bare daf: ambiguous, never guessed.
  const bare = westernNumber(stripped) ?? hebrewNumeral(stripped);
  if (bare !== null && bare >= 2 && bare <= MAX_DAF) {
    return { kind: "ambiguous-daf", daf: bare };
  }

  return { kind: "unsupported" };
}

export function toBavliRequest(
  workId: string,
  parsed: Extract<ParsedInput, { kind: "daf" }>,
): ReferenceRequest {
  return { scheme: "bavli", workId, daf: parsed.daf, amud: parsed.amud };
}

/** "2a" style key, used in URLs. Locale-neutral on purpose. */
export function dafKey(daf: number, amud: "a" | "b"): string {
  return `${daf}${amud}`;
}

/** 2 → ב׳, 13 → י״ג, 15 → ט״ו. Daf numbers only (1–999). */
export function toHebrewNumeral(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) return String(n);
  const hundreds = ["", "ק", "ר", "ש", "ת", "תק", "תר", "תש", "תת", "תתק"];
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
  const units = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
  let rest = n;
  let out = "";
  out += hundreds[Math.floor(rest / 100)];
  rest %= 100;
  if (rest === 15) out += "טו";
  else if (rest === 16) out += "טז";
  else out += tens[Math.floor(rest / 10)] + units[rest % 10];
  return out.length === 1 ? `${out}׳` : `${out.slice(0, -1)}״${out.slice(-1)}`;
}

/** ב׳ ע״א */
export function hebrewDafLabel(daf: number, amud: "a" | "b"): string {
  return `${toHebrewNumeral(daf)} ע״${amud === "a" ? "א" : "ב"}`;
}

/** "3", "3:2", "3:2:1": chapter, then smaller units. Used by non-Gemara works. */
export function parseNumericInput(raw: string): { kind: "numeric"; parts: number[] } | { kind: "unsupported" } {
  const input = raw.normalize("NFKC").trim().slice(0, 40);
  const m = input.match(/^(\d{1,3})(?:\s*[:.]\s*(\d{1,3}))?(?:\s*[:.]\s*(\d{1,3}))?$/);
  if (!m) return { kind: "unsupported" };
  const parts = m.slice(1).filter(Boolean).map(Number);
  return parts.every((n) => n >= 1) ? { kind: "numeric", parts } : { kind: "unsupported" };
}

/** "3", "3 portion 2", "3 p2": chapter, optionally a daily portion. "3:2" is refused. */
export function parsePortionInput(raw: string):
  | { kind: "numeric"; parts: number[]; portion?: number }
  | { kind: "unsupported" } {
  // Hebrew keyboards and pasted text can carry invisible direction marks; they carry no meaning here.
  const input = raw.normalize("NFKC").replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "").trim().slice(0, 40);
  const m = input.match(/^(\d{1,3})(?:\s*[,.]?\s*(?:portion|porci[oó]n|חלק|p)\s*(\d{1,3}))?$/i);
  if (!m) return { kind: "unsupported" };
  const chapter = Number(m[1]);
  if (chapter < 1) return { kind: "unsupported" };
  if (m[2] === undefined) return { kind: "numeric", parts: [chapter] };
  const portion = Number(m[2]);
  return portion >= 1 ? { kind: "numeric", parts: [chapter], portion } : { kind: "unsupported" };
}

// ---- Section names typed into the reference box: "Orach Chaim 25", "YD 1", "Bereishis 1", "Siman 3" ----

const SECTION_ALIASES: string[][] = [
  ["orach chaim", "orach chayim", "orach haim", "oc", "או״ח", "אורח חיים"],
  ["yoreh deah", "yoreh deia", "yoreh de'ah", "yd", "יו״ד", "יורה דעה"],
  ["choshen mishpat", "cm", "חו״מ", "חושן משפט"],
  ["even haezer", "even ha'ezer", "eh", "אבן העזר"],
  ["bereishis", "bereshit", "bereishit", "genesis", "בראשית"],
  ["shemos", "shemot", "exodus", "שמות"],
  ["vayikra", "leviticus", "ויקרא"],
  ["bamidbar", "numbers", "במדבר"],
  ["devarim", "deuteronomy", "דברים"],
];

const norm = (v: string): string => v.normalize("NFKC").toLowerCase().replace(/[\u200e\u200f"'’׳״.,]/g, "").replace(/\s+/g, " ").trim();

/** A unit word typed before a number ("Siman 3", "Perek 3", "סימן ג") carries no meaning of its own here. */
export function stripUnitWord(raw: string): string {
  return raw.replace(/^(?:siman|simon|perek|pereq|chapter|chap|סימן|פרק)\s+/i, "");
}

/**
 * Splits a leading section name off the typed reference, matching the work's own sections (and common spellings).
 * Returns the work's section key and what is left (possibly empty), or null when the input names no section.
 */
export function splitSectionInput(raw: string, sections: readonly string[]): { section: string; rest: string } | null {
  const input = raw.normalize("NFKC").trim();
  const low = norm(input);
  for (const section of sections) {
    const own = norm(section);
    // "Bereishit Rabbah" is the part "Bereishis" of Midrash Rabbah: the Rabbah word is optional when typing.
    const base = own.replace(/ rabbah?$/, "");
    const group = SECTION_ALIASES.find((g) => g.some((a) => norm(a) === base));
    const rabbah = base !== own ? (group ?? [base]).flatMap((a) => [`${norm(a)} rabbah`, `${norm(a)} rabba`]) : [];
    const names = [...new Set([own, base, ...(group ?? []).map(norm), ...rabbah])].sort((a, b) => b.length - a.length);
    for (const name of names) {
      if (low === name) return { section, rest: "" };
      if (low.startsWith(name + " ") || low.startsWith(name + ":")) {
        const parts = input.split(/\s+/);
        const rest = stripUnitWord(parts.slice(name.split(" ").length).join(" ").replace(/^:\s*/, ""));
        return { section, rest };
      }
    }
  }
  return null;
}
