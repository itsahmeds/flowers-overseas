/**
 * Currency and time zone of every destination (spec 051 §2.1 bullet 2, §5.2, AC-3, AC-5;
 * TASK-657, TASK-658).
 *
 * One row per destination of `src/config/countries.ts`: its ISO 4217 currency and the IANA zone of
 * its capital (spec 051 Appendix C for the 21; the seven keep the zones `seed/plan.ts` gave them).
 * Two readers: the seed, which writes `country.currency_code` and `country.iana_zone` from it for
 * a country with no operations block, and the migration's parity test
 * (`tests/integration/more-destinations-migration.test.ts`), which holds `0073`'s rows equal to it.
 * Neither a cutoff nor a delivery day is a fact of this file: those are agreed with a florist and
 * live in the registry's `operations` block.
 *
 * Parsed at module load under `destinationFactsSchemaFor()`, which refuses, naming the code:
 *
 *  - a currency outside `src/config/currencies.ts`, or a zone the runtime's tzdb does not name;
 *  - a registry destination with no row (the seed would have no zone to write);
 *  - a row for a code the registry does not hold (a stranger);
 *  - a priced destination whose currency differs from its pricing record's
 *    (`src/config/catalogue/prices.data.ts`), so the seed's `currency_code` and the prices it
 *    writes can never disagree.
 */
import { z } from "zod";

import { DESTINATION_PRICING } from "./catalogue/prices.data.ts";
import { COUNTRIES } from "./countries.ts";
import { CURRENCY_CODES } from "./currencies.ts";

let ianaZones: ReadonlySet<string> | undefined;

/** Whether the runtime's time-zone database names `zone`. */
function isIanaZone(zone: string): boolean {
  ianaZones ??= new Set(Intl.supportedValuesOf("timeZone"));
  return ianaZones.has(zone);
}

/** One destination's facts. */
export const DestinationFactsSchema = z
  .object({
    iso2: z.string().regex(/^[A-Z]{2}$/u, "must be an ISO-3166-1 alpha-2 code"),
    currency: z
      .string()
      .refine(
        (code) => CURRENCY_CODES.includes(code),
        "must be an ISO 4217 code of src/config/currencies.ts",
      ),
    ianaZone: z
      .string()
      .refine(isIanaZone, "must be an IANA time zone such as Europe/Vienna"),
  })
  .strict();
export type DestinationFacts = z.infer<typeof DestinationFactsSchema>;

/** What the refinements read: the registry's codes and each pricing record's currency. */
export interface DestinationFactsContext {
  readonly destinations: readonly string[];
  readonly pricing: readonly {
    readonly countryIso2: string;
    readonly currency: string;
  }[];
}

/** The file's schema against one registry and its pricing records (see the header). */
export function destinationFactsSchemaFor(context: DestinationFactsContext) {
  return z.array(DestinationFactsSchema).superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      if (seen.has(row.iso2)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "iso2"],
          message: `duplicate facts row for \`${row.iso2}\``,
        });
      }
      seen.add(row.iso2);
      if (!context.destinations.includes(row.iso2)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "iso2"],
          message: `facts row for \`${row.iso2}\`, which is not a destination of src/config/countries.ts`,
        });
      }
      const record = context.pricing.find(
        (pricing) => pricing.countryIso2 === row.iso2,
      );
      if (record !== undefined && record.currency !== row.currency) {
        ctx.addIssue({
          code: "custom",
          path: [index, "currency"],
          message: `\`${row.iso2}\` is priced in ${record.currency} but its facts row says ${row.currency}`,
        });
      }
    });
    for (const iso2 of context.destinations) {
      if (!seen.has(iso2)) {
        ctx.addIssue({
          code: "custom",
          path: [],
          message: `destination \`${iso2}\` has no facts row (currency and IANA zone)`,
        });
      }
    }
  });
}

const destinationFacts = [
  { iso2: "PL", currency: "PLN", ianaZone: "Europe/Warsaw" },
  { iso2: "DE", currency: "EUR", ianaZone: "Europe/Berlin" },
  { iso2: "FR", currency: "EUR", ianaZone: "Europe/Paris" },
  { iso2: "ES", currency: "EUR", ianaZone: "Europe/Madrid" },
  { iso2: "IT", currency: "EUR", ianaZone: "Europe/Rome" },
  { iso2: "RO", currency: "RON", ianaZone: "Europe/Bucharest" },
  { iso2: "NL", currency: "EUR", ianaZone: "Europe/Amsterdam" },
  // Spec 051 Appendix C.
  { iso2: "AT", currency: "EUR", ianaZone: "Europe/Vienna" },
  { iso2: "BE", currency: "EUR", ianaZone: "Europe/Brussels" },
  { iso2: "BG", currency: "EUR", ianaZone: "Europe/Sofia" },
  { iso2: "HR", currency: "EUR", ianaZone: "Europe/Zagreb" },
  { iso2: "CY", currency: "EUR", ianaZone: "Asia/Nicosia" },
  { iso2: "CZ", currency: "CZK", ianaZone: "Europe/Prague" },
  { iso2: "DK", currency: "DKK", ianaZone: "Europe/Copenhagen" },
  { iso2: "EE", currency: "EUR", ianaZone: "Europe/Tallinn" },
  { iso2: "FI", currency: "EUR", ianaZone: "Europe/Helsinki" },
  { iso2: "GR", currency: "EUR", ianaZone: "Europe/Athens" },
  { iso2: "HU", currency: "HUF", ianaZone: "Europe/Budapest" },
  { iso2: "IE", currency: "EUR", ianaZone: "Europe/Dublin" },
  { iso2: "LV", currency: "EUR", ianaZone: "Europe/Riga" },
  { iso2: "LT", currency: "EUR", ianaZone: "Europe/Vilnius" },
  { iso2: "LU", currency: "EUR", ianaZone: "Europe/Luxembourg" },
  { iso2: "MT", currency: "EUR", ianaZone: "Europe/Malta" },
  { iso2: "PT", currency: "EUR", ianaZone: "Europe/Lisbon" },
  { iso2: "SK", currency: "EUR", ianaZone: "Europe/Bratislava" },
  { iso2: "SI", currency: "EUR", ianaZone: "Europe/Ljubljana" },
  { iso2: "SE", currency: "SEK", ianaZone: "Europe/Stockholm" },
  { iso2: "GB", currency: "GBP", ianaZone: "Europe/London" },
] as const;

/** Parsed at module load: a fault throws on first import, never at seed time. */
export const DESTINATION_FACTS: readonly DestinationFacts[] =
  destinationFactsSchemaFor({
    destinations: COUNTRIES.map((country) => country.iso2),
    pricing: DESTINATION_PRICING,
  }).parse(destinationFacts);

const byIso2 = new Map(DESTINATION_FACTS.map((row) => [row.iso2, row]));

/** The facts of one destination. Throws on a code with no row: the set is closed data. */
export function destinationFactsFor(iso2: string): DestinationFacts {
  const row = byIso2.get(iso2);
  if (row === undefined) {
    throw new Error(`no destination facts for ${iso2}`);
  }
  return row;
}
