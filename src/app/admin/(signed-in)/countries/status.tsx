/**
 * @purpose The country status chip, the country-page flag and the delivery facts as words, shared by /admin/countries, its detail and edit pages
 * @spec 012b
 */
import type { ReactElement } from "react";

import { activeCountries } from "@/config/countries";
import { adminT, zoneCity } from "@/modules/admin";
import { formatList } from "@/modules/i18n";
import { AdminChip } from "@/modules/ui/admin/AdminData";

/** Live on the leaf wash, demo dashed, disabled plain (the artboard's tokens). */
export function CountryStatusChip({
  status,
}: {
  readonly status: "demo" | "live" | "disabled";
}): ReactElement {
  const tone = status === "live" ? "ok" : status === "demo" ? "demo" : "plain";
  return (
    <AdminChip tone={tone}>
      {adminT(`admin.countries.status.${status}`)}
    </AdminChip>
  );
}

/**
 * The corridor page flag (`corridorPagePublished`), read from the served registry: in slice A it
 * is carried from `src/config/countries.ts` and is read-only (§2.8; its editor is slice B's).
 */
export function countryPagePublished(iso2: string): boolean {
  return (
    activeCountries().find((country) => country.iso2 === iso2)
      ?.corridorPagePublished ?? false
  );
}

const WEEKDAY_KEYS: Readonly<
  Record<number, `admin.countries.weekday.${1 | 2 | 3 | 4 | 5 | 6 | 7}`>
> = {
  1: "admin.countries.weekday.1",
  2: "admin.countries.weekday.2",
  3: "admin.countries.weekday.3",
  4: "admin.countries.weekday.4",
  5: "admin.countries.weekday.5",
  6: "admin.countries.weekday.6",
  7: "admin.countries.weekday.7",
};

/** ISO weekday 1 to 7 as its name; a number outside the week stays a number. */
export function weekdayName(day: number): string {
  const key = WEEKDAY_KEYS[day];
  return key === undefined ? String(day) : adminT(key);
}

/** ISO weekday 1 to 7 as words; a run of three or more consecutive days reads "Monday to Saturday". */
export function daysText(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (
    first !== undefined &&
    last !== undefined &&
    sorted.length >= 3 &&
    last - first === sorted.length - 1
  ) {
    return adminT("admin.countries.facts.dayRange", {
      first: weekdayName(first),
      last: weekdayName(last),
    });
  }
  return formatList(sorted.map(weekdayName), "en");
}

/** The same-day time with its zone's city ("14:00, Warsaw time"), or "Not set". */
export function cutoffText(time: string | null, ianaZone: string): string {
  return time === null || time === ""
    ? adminT("admin.countries.facts.notSet")
    : adminT("admin.countries.facts.cutoffValue", {
        time,
        city: zoneCity(ianaZone),
      });
}
