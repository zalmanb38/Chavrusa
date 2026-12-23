// Balanced card rows. Cards sit in a wrapping row that centres a short last row, so no empty corner is left:
//   - a list that needs more than one row uses the fewest columns that still fit it in that many rows
//     (five cards read 3 + 2, not 4 + 1; four read 2 + 2),
//   - a list that fits one row keeps the full column width and is centred (a lone card is one column wide, never a full-width bar).
// Static class names so Tailwind can see them. The list keeps its own `dir`, so rows still start on the correct side.

/** Columns for n cards when at most `max` fit in a row. */
export function balancedCols(n: number, max: number): number {
  if (n <= 1) return 1;
  const rows = Math.ceil(n / max);
  return Math.min(max, Math.ceil(n / rows));
}

/** The column count a breakpoint should use for n cards: balanced when wrapping, otherwise the full count (so one row is centred). */
export function rowCols(n: number, max: number): number {
  return n > max ? balancedCols(n, max) : max;
}

const W1 = "[&>li]:w-full";
const BASE = ["", W1];
const M420 = ["", "[&>li]:min-[420px]:w-full", "[&>li]:min-[420px]:w-[calc((100%-1rem)/2)]"];
const SM = ["", "[&>li]:sm:w-full", "[&>li]:sm:w-[calc((100%-1rem)/2)]"];
const LG = ["", "[&>li]:lg:w-full", "[&>li]:lg:w-[calc((100%-1rem)/2)]", "[&>li]:lg:w-[calc((100%-2rem)/3)]"];
const XL = ["", "[&>li]:xl:w-full", "[&>li]:xl:w-[calc((100%-1rem)/2)]", "[&>li]:xl:w-[calc((100%-2rem)/3)]", "[&>li]:xl:w-[calc((100%-3rem)/4)]"];

export const ROW = "flex flex-wrap justify-center gap-4";

/** Sefer rows: 1 column on phones, 2 on small screens, up to 3 (large) and 4 (extra large). */
export function seferRowClass(n: number): string {
  return `${ROW} ${BASE[1]} ${M420[2]} ${LG[rowCols(n, 3)]} ${XL[rowCols(n, 4)]}`;
}

/** Four cards per row from large screens up (Nevi'im, Kesuvim), a short last row centred. */
export function fourUpRowClass(): string {
  return `${ROW} ${BASE[1]} ${M420[2]} [&>li]:lg:w-[calc((100%-3rem)/4)]`;
}

const FB2 = ["", "[&>li]:w-full", "[&>li]:w-[calc((100%-1rem)/2)]"];
const FB3 = ["", "[&>li]:sm:w-full", "[&>li]:sm:w-[calc((100%-1rem)/2)]", "[&>li]:sm:w-[calc((100%-2rem)/3)]"];
const FB4 = ["", "[&>li]:md:w-full", "[&>li]:md:w-[calc((100%-1rem)/2)]", "[&>li]:md:w-[calc((100%-2rem)/3)]", "[&>li]:md:w-[calc((100%-3rem)/4)]"];
const FB5 = ["", "[&>li]:lg:w-full", "[&>li]:lg:w-[calc((100%-1rem)/2)]", "[&>li]:lg:w-[calc((100%-2rem)/3)]", "[&>li]:lg:w-[calc((100%-3rem)/4)]", "[&>li]:lg:w-[calc((100%-4rem)/5)]"];

/**
 * Compact cards (Sedarim, long collections): two columns from the smallest phone, 3 from sm, 4 from md and up to five per row on
 * wide desktops (lg); the column count at each breakpoint is balanced for n cards (same rule as seferRowClass/resourceRowClass),
 * so a remainder never leaves a near-empty trailing row. A short last row starts on the reading side of the list, not centred.
 */
export function fiveUpRowClass(n: number): string {
  const count = Math.max(1, n);
  return `flex flex-wrap justify-start gap-4 ${FB2[rowCols(count, 2)]} ${FB3[rowCols(count, 3)]} ${FB4[rowCols(count, 4)]} ${FB5[rowCols(count, 5)]}`;
}

/** Resource rows: 1 column on phones, up to 2 (small) and 3 (large). */
export function resourceRowClass(n: number): string {
  return `${ROW} ${BASE[1]} ${SM[rowCols(n, 2)]} ${LG[rowCols(n, 3)]}`;
}

/** Compact resource rows: one column on phones and tablets, two on wide screens. The list keeps its own `dir`, so rows start on the correct side. */
const ROWS1 = "grid grid-cols-[minmax(0,1fr)] gap-2";
export const ROWS = `${ROWS1} lg:grid-cols-[repeat(2,minmax(0,1fr))]`;

/** A single resource card never sits alone in a two-column grid at half width: it takes the full row. */
export function rowsClass(n: number): string {
  return n === 1 ? ROWS1 : ROWS;
}
