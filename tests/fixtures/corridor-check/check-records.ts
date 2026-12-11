/**
 * Check record fixtures for `corridor:check`'s `check-record` rule (spec 051 §5.1, AC-9, T-09;
 * TASK-659). Each is the text of a `content/corridors/checks/{iso2}.md` file.
 */

/** The record header every fixture shares: the seven columns of spec 051 §5.1, in order. */
const HEADER = [
  "| id | claim | where | status | source | checker | date |",
  "|---|---|---|---|---|---|---|",
].join("\n");

/** A record whose every item is checked: nothing `open`, every checked item fully cited. */
export const CHECKED_RECORD = [
  "# Check record",
  "",
  "Every date, custom and delivery claim of the guide and its occasion rows.",
  "",
  HEADER,
  "| PL-01 | Dzień Matki is 26 May | occasion row mothers_day | confirmed | Polish public calendar | founder | 2027-01-04 |",
  "| PL-02 | Even stem counts are for funerals | en/pl-guide.md body | corrected | Ethnographic museum guide | founder | 2027-01-04 |",
  "| PL-03 | Shops shut on 1 November | en/pl-guide.md body | removed | Retail trading act \\| summary | founder | 2027-01-04 |",
  "",
].join("\n");

/** One item still `open`: an approved guide of this country must fail. */
export const OPEN_RECORD = [
  HEADER,
  "| PL-01 | Dzień Matki is 26 May | occasion row mothers_day | confirmed | Polish public calendar | founder | 2027-01-04 |",
  "| PL-02 | Even stem counts are for funerals | en/pl-guide.md body | open | - | - | - |",
  "",
].join("\n");

/** A `confirmed` item missing one of the three citation fields. */
export function confirmedWithout(
  missing: "source" | "checker" | "date",
): string {
  const cells = {
    source: missing === "source" ? "" : "Polish public calendar",
    checker: missing === "checker" ? "" : "founder",
    date: missing === "date" ? "" : "2027-01-04",
  };
  return [
    HEADER,
    `| PL-01 | Dzień Matki is 26 May | occasion row mothers_day | confirmed | ${cells.source} | ${cells.checker} | ${cells.date} |`,
    "",
  ].join("\n");
}

/** No table with the record's columns at all. */
export const NO_TABLE_RECORD = "# Check record\n\nNothing checked yet.\n";

/** A status outside the four. */
export const UNKNOWN_STATUS_RECORD = [
  HEADER,
  "| PL-01 | Dzień Matki is 26 May | occasion row mothers_day | verified | Polish public calendar | founder | 2027-01-04 |",
  "",
].join("\n");
