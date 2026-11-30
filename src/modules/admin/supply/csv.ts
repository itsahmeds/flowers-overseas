/**
 * The supply CSV (spec 030b §14.2 B, §14.4 `supplyCsv`; AC-50; TASK-443): one record per
 * (product, size, florist, country), ordered by SKU, size sort, florist code and country, under
 * the configured header. Written through `src/lib/csv.ts`, so text cells are neutralised against
 * formula injection (a leading `=`, `+`, `-`, `@`) and amounts are unquoted machine decimals with
 * their currency column beside them; CRLF, no BOM. No legal name, email, phone or note is read,
 * so none can be written. Built in memory; nothing goes to disk or to R2.
 */
import { SUPPLY_CONFIG, type SupplyConfig } from "@/config/finance";
import {
  type CsvCell,
  csvAmount,
  csvDocument,
  csvEmpty,
  csvText,
} from "@/lib/csv";

import { exponentOf } from "../finance/margin";

import type { MappingLine } from "./core";

const bool = (value: boolean): CsvCell => csvText(value ? "true" : "false");

function amount(minor: number | null, currency: string | null): CsvCell {
  return minor === null || currency === null
    ? csvEmpty
    : csvAmount(minor, exponentOf(currency));
}

function records(line: MappingLine, iso2?: string): CsvCell[][] {
  return line.countries
    .filter((entry) => iso2 === undefined || entry.iso2 === iso2)
    .map(({ iso2: country, price, cell, flags }) => {
      const figures = cell.figures;
      const retail = price?.currency ?? null;
      return [
        csvText(line.product.sku),
        csvText(line.product.name),
        csvText(line.product.status),
        line.tierKey === "" ? csvEmpty : csvText(line.tierKey),
        csvText(line.partner.code),
        csvText(line.partner.status),
        csvText(country),
        bool(line.mapping.canFulfil),
        bool(cell.reason === null),
        cell.reason === null ? csvEmpty : csvText(cell.reason),
        retail === null ? csvEmpty : csvText(retail),
        amount(price?.grossMinor ?? null, retail),
        amount(figures?.vatMinor ?? null, retail),
        amount(figures?.netMinor ?? null, retail),
        csvText(line.mapping.currency),
        amount(line.mapping.payoutMinor, line.mapping.currency),
        amount(figures?.payoutMinor ?? null, retail),
        amount(figures?.marginMinor ?? null, retail),
        figures?.payoutShareBp == null
          ? csvEmpty
          : csvAmount(figures.payoutShareBp, 2),
        flags.length === 0 ? csvEmpty : csvText(flags.join(";")),
      ];
    });
}

/** The file's text: every line's records, or only those of `iso2`. Lines arrive sorted. */
export function supplyCsv(
  lines: readonly MappingLine[],
  iso2?: string,
  config: SupplyConfig = SUPPLY_CONFIG,
): string {
  return csvDocument(
    config.csvHeader,
    lines.flatMap((line) => records(line, iso2)),
  );
}

/** `supply-{country or florist code}.csv`. */
export function supplyCsvFilename(scope: string): string {
  return `supply-${scope.toLowerCase()}.csv`;
}
