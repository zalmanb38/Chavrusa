// Exact, verified learning links for the day's programs, built only from the Torah Library's own verified Chabad.org
// tables (src/content/library/chabad-structures.json). Nothing here guesses an address: when the table has no leaf for
// the exact place, there is no entry, and the page falls back to the publisher's Daily Study page (or Hebcal's own
// Sefaria / dafyomi.org link for Daf Yomi and Mishnah Yomi) and always shows the exact reference as text.
//
// Pure: callers pass the catalogue works, the Chabad table and the withdrawn resources, so this can be tested without
// the Library loader.

import { deriveChabadLink } from "../library/chabadlinks";
import type { Resource, Work } from "../library/types";

export interface LinkContext {
  works: readonly Pick<Work, "id" | "title" | "hebrewTitle" | "category">[];
  chabad: unknown;
  withdrawn: readonly Resource[];
}

export interface Place {
  tehillim?: { from: number };
  tanya?: { part: 1 | 2 | 3 | 4 | 5; chapter: number | null };
  daf?: { tractate: string; daf: number };
  mishnayos?: { tractate: string; chapter: number }[];
}

export interface ProgramLinks {
  tehillimMonthly: string | null;
  tehillimWeekly: string | null;
  tanya: string | null;
  dafYomi: string | null;
  /** One link for the Mishnah Yomi row, only when both mishnayos fall in the same chapter of one tractate. */
  mishnahYomi: string | null;
}

const TANYA_SECTIONS: Record<number, string> = { 1: "Likutei Amarim", 2: "Shaar Hayichud Vehaemunah", 3: "Iggeres Hateshuvah" };

function find(works: LinkContext["works"], category: string, hebrew: string, prefix: string): string | null {
  const wanted = `${prefix}${hebrew}`;
  const hits = works.filter((w) => w.category === category && w.hebrewTitle === wanted);
  return hits.length === 1 ? hits[0].id : null;
}

export function bavliWorkId(works: LinkContext["works"], tractateHebrew: string): string | null {
  return find(works, "Gemara", tractateHebrew, "תלמוד בבלי — ");
}

export function mishnahWorkId(works: LinkContext["works"], tractateHebrew: string): string | null {
  return find(works, "Mishnah", tractateHebrew, "משנה ");
}

function url(link: { url: string } | null): string | null {
  return link ? link.url : null;
}

export function programLinks(
  ctx: LinkContext,
  s: { tehillimMonthly: { from: number }; tehillimWeekly: { from: number }; tanya: { part: 1 | 2 | 3 | 4 | 5; chapter: number | null }; dafYomi: { tractate: { hebrew: string }; daf: number }; mishnahYomi: { tractate: { hebrew: string }; chapter: number }[] },
): ProgramLinks {
  const numeric = (workId: string, n: number, section?: string) =>
    url(deriveChabadLink(workId, { scheme: "numeric", workId, parts: [n], ...(section ? { section } : {}) }, ctx.chabad, ctx.withdrawn));
  // Tehillim: the link is the first psalm of the day's range (the day's text is shown beside it).
  const tehillim = (n: number) => (ctx.works.some((w) => w.id === "W0027") ? numeric("W0027", n) : null);
  const tanya = s.tanya.chapter !== null && TANYA_SECTIONS[s.tanya.part] && ctx.works.some((w) => w.id === "W0140") ? numeric("W0140", s.tanya.chapter, TANYA_SECTIONS[s.tanya.part]) : null;
  const bavli = bavliWorkId(ctx.works, s.dafYomi.tractate.hebrew);
  const daf = bavli ? url(deriveChabadLink(bavli, { scheme: "bavli", workId: bavli, daf: s.dafYomi.daf, amud: "a" }, ctx.chabad, ctx.withdrawn)) : null;
  let mishnah: string | null = null;
  const [first, second] = s.mishnahYomi;
  if (first && second && first.tractate.hebrew === second.tractate.hebrew && first.chapter === second.chapter) {
    const id = mishnahWorkId(ctx.works, first.tractate.hebrew);
    if (id) mishnah = numeric(id, first.chapter);
  }
  return { tehillimMonthly: tehillim(s.tehillimMonthly.from), tehillimWeekly: tehillim(s.tehillimWeekly.from), tanya, dafYomi: daf, mishnahYomi: mishnah };
}
