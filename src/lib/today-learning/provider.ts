// The calendar provider the pages use. Pages and components depend on this interface, never on calendar code, so the
// implementation can be replaced by writing one new provider and changing the export below. The default is Chavrusa's
// own (src/lib/today-learning/own/): no third-party calendar library at run time. scripts/test-today-learning.mjs pins
// the golden days every provider must reproduce, and scripts/test-own-provider.mjs checks it against frozen hashes of
// Hebcal's results (the former engine, now removed) for every day from 1984 to 2200.
import { hebrewNumerals, scheduleFor } from "./schedule";
import type { CivilDate, LearningLocation, TodaySchedule } from "./schedule";

export interface CalendarProvider {
  readonly id: string;
  /** The day's assignment in every program for a civil date and calendar (Israel or diaspora). */
  scheduleFor(civil: CivilDate, location: LearningLocation): TodaySchedule;
  /** A positive integer as Hebrew letters, without geresh or gershayim (for example 16 becomes "טז"). */
  numerals(n: number): string;
}

export const calendarProvider: CalendarProvider = {
  id: "own",
  scheduleFor,
  numerals: hebrewNumerals,
};
