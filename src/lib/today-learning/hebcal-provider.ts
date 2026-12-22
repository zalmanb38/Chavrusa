// The one place (with schedule.ts) that may import @hebcal/*. SERVER ONLY: Hebcal's core packages are GPL-2.0-or-later,
// so nothing that reaches a browser may import this file, directly or through another module. The boundary is enforced
// by an ESLint rule (eslint.config.mjs) and by scripts/test-hebcal-boundary.mjs.
import { gematriya } from "@hebcal/core";
import type { CalendarProvider } from "./provider";
import { scheduleFor } from "./schedule";

export const calendarProvider: CalendarProvider = {
  id: "hebcal",
  scheduleFor,
  /** Hebrew letters without geresh/gershayim, as Chabad.org prints references. */
  numerals: (n) => gematriya(n).replace(/[׳״]/g, ""),
};
