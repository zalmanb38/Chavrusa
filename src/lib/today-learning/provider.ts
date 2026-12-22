// The calendar provider the pages use. Pages and components depend on this interface, never on a calendar library, so
// the library can be replaced (a built-in Intl calendar, licensed data, another package) by writing one new provider
// and changing the export below. scripts/test-today-learning.mjs pins the output every provider must reproduce.
import type { CivilDate, LearningLocation, TodaySchedule } from "./schedule";

export interface CalendarProvider {
  readonly id: string;
  /** The day's assignment in every program for a civil date and calendar (Israel or diaspora). */
  scheduleFor(civil: CivilDate, location: LearningLocation): TodaySchedule;
  /** A positive integer as Hebrew letters, without geresh or gershayim (for example 16 becomes "טז"). */
  numerals(n: number): string;
}

export { calendarProvider } from "./hebcal-provider";
