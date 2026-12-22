import { DIRECT } from "@/lib/attribution/tags";

/** A row of attribution_report() (migration 0080): already rounded down to a multiple of 5, finished months only. */
export interface ReportRow {
  section: "source" | "ad" | "held";
  month: string | null;
  source: string | null;
  content: string | null;
  visits: number | null;
  /** null: this month's registrations are withheld. */
  registrations: number | null;
}

export interface Line {
  source: string;
  content: string | null;
  visits: number;
  registrations: number | null;
}

/**
 * The report for one month, or for all of them when `month` is null.
 *
 * Everything here, the summary included, is added up from the rounded rows and nothing else. That is what makes it safe:
 * subtracting one figure or period from another can only give back figures that are already on the page.
 */
export function summarise(rows: ReportRow[], month: string | null) {
  const add = (section: "source" | "ad") => {
    const lines = new Map<string, Line>();
    for (const r of rows) {
      if (r.section !== section || !r.source || (month && r.month !== month)) continue;
      const key = `${r.source}/${r.content ?? ""}`;
      const line = lines.get(key) ?? { source: r.source, content: r.content, visits: 0, registrations: null };
      line.visits += r.visits ?? 0;
      if (r.registrations !== null) line.registrations = (line.registrations ?? 0) + r.registrations;
      lines.set(key, line);
    }
    return [...lines.values()];
  };
  const by = (value: (l: Line) => number) => (a: Line, b: Line) =>
    value(b) - value(a) || Number(a.source === DIRECT) - Number(b.source === DIRECT) || a.source.localeCompare(b.source) ||
    (a.content ?? "").localeCompare(b.content ?? "");

  const sources = add("source");
  const visits = sources.filter((l) => l.source !== DIRECT).sort(by((l) => l.visits));
  const registrations = sources.filter((l) => l.registrations !== null).sort(by((l) => l.registrations ?? 0));
  const most = visits[0]?.visits ?? 0;
  return {
    visits,
    registrations,
    ads: add("ad").sort(by((l) => l.visits)),
    totalVisits: visits.reduce((n, l) => n + l.visits, 0),
    totalRegistrations: registrations.length ? registrations.reduce((n, l) => n + (l.registrations ?? 0), 0) : null,
    leading: most > 0 ? visits.filter((l) => l.visits === most).map((l) => l.source) : [],
  };
}

export const reportMonths = (rows: ReportRow[]): string[] =>
  [...new Set(rows.flatMap((r) => (r.section === "source" && r.month ? [r.month] : [])))].sort().reverse();
