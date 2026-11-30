/**
 * Next year's peak days, suggested from the country's occasions (spec 024 §5.2
 * `suggestPeakDays`, AC-5; TASK-496). Pure: the caller reads the occasions, the active calendar
 * dates and the closed holidays; nothing is written here.
 *
 * One suggestion per occasion marked `peak` and `observed` in the country, dated by its rule for
 * the year. `exists` when an active calendar row is already on that date; `closedHoliday` when the
 * date is a closed public holiday (shown as a warning, never written as a peak day); else `new`.
 * An occasion with no computable date (the `none` rule) suggests nothing.
 */
import type { OccasionRule } from "../../../../seed/schema/catalogue.ts";
import { occasionDate } from "../occasions/evaluate.ts";

import { type PeakSuggestion, PeakSuggestionSchema } from "./schemas.ts";

/** One `occasion_country` row as the suggestion reads it. */
export interface PeakOccasion {
  readonly occasionKey: string;
  readonly rule: OccasionRule;
  readonly observed: boolean;
  readonly peak: boolean;
}

export function peakSuggestions(input: {
  readonly year: number;
  readonly occasions: readonly PeakOccasion[];
  readonly activeDates: ReadonlySet<string>;
  readonly closedHolidays: ReadonlySet<string>;
}): readonly PeakSuggestion[] {
  return input.occasions
    .filter((occasion) => occasion.peak && occasion.observed)
    .flatMap((occasion) => {
      const date = occasionDate(occasion.rule, input.year);
      if (date === null) return [];
      return [
        PeakSuggestionSchema.parse({
          occasionKey: occasion.occasionKey,
          date,
          status: input.closedHolidays.has(date)
            ? "closedHoliday"
            : input.activeDates.has(date)
              ? "exists"
              : "new",
        }),
      ];
    })
    .toSorted((left, right) => left.date.localeCompare(right.date));
}

/** The suggestions `applyPeakSuggestions` may write: chosen, and `new`. */
export function writableSuggestions(
  suggestions: readonly PeakSuggestion[],
  chosen: readonly string[],
): readonly PeakSuggestion[] {
  return suggestions.filter(
    (suggestion) =>
      suggestion.status === "new" && chosen.includes(suggestion.date),
  );
}
