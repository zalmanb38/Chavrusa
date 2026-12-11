// Balanced card grids: when a list needs more than one row, use the fewest columns that still fit it in that many rows,
// so five cards read 3 + 2 (not 4 + 1) and four read 2 + 2. Static class names so Tailwind can see them.

/** Columns for n cards when at most `max` fit in a row. */
export function balancedCols(n: number, max: number): number {
  if (n <= 1) return 1;
  const rows = Math.ceil(n / max);
  return Math.min(max, Math.ceil(n / rows));
}

const LG = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"];
const XL = ["", "xl:grid-cols-1", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"];
const SM = ["", "sm:grid-cols-1", "sm:grid-cols-2"];

/** Sefer grids: 1 column on phones, 2 on small screens, balanced up to 3 (large) and 4 (extra large). */
export function seferGridClass(n: number): string {
  return `grid-cols-1 min-[420px]:grid-cols-2 ${LG[balancedCols(n, 3)]} ${XL[balancedCols(n, 4)]}`;
}

/** Resource grids: balanced up to 2 (small) and 3 (large). */
export function resourceGridClass(n: number): string {
  return `${SM[balancedCols(n, 2)]} ${LG[balancedCols(n, 3)]}`;
}
