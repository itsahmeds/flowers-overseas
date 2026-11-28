/**
 * @purpose The supply pieces the Supply matrix, the florist's Products and prices tab and the product editor's Made by tab share
 * @spec 030b
 *
 * Spec 030b §14.2 B, §14.5 (TASK-443): the flag chips, the saleability text, the coverage line,
 * the size label and the figures of one mapping (`mappingMarginRow`, read, never recomputed).
 * Server components only; every string is an `admin.supply.*` key.
 */
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";
import type { MappingMarginFigures } from "@/modules/admin/finance";
import type {
  SaleReason,
  SupplyCoverage,
  SupplyFlag,
} from "@/modules/admin/supply";
import { payoutShareWarningBp } from "@/modules/catalog";
import { AdminChip, AdminCode } from "@/modules/ui/admin/AdminData";

import { day, native, percent } from "../finance/view";

export const SUPPLY_PATH = "/admin/supply";
export const SUPPLY_EXPORT_PATH = "/admin/supply/export";

/** A flag's label; the share limit is spec 012b's warning constant, read, never copied. */
export function flagText(flag: SupplyFlag): string {
  return adminT(`admin.supply.flag.${flag}`, {
    limit: percent(BigInt(payoutShareWarningBp())),
  });
}

export function FlagChips({
  flags,
}: {
  readonly flags: readonly SupplyFlag[];
}): ReactElement | null {
  if (flags.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-[4px]">
      {flags.map((flag) => (
        <AdminChip
          key={flag}
          tone={flag === "no_active_florist" ? "bad" : "warn"}
        >
          {flagText(flag)}
        </AdminChip>
      ))}
    </span>
  );
}

/** "Yes", or the reason the mapping does not sell there. */
export function saleText(reason: SaleReason | null): string {
  return reason === null
    ? adminT("admin.supply.saleable")
    : adminT(`admin.supply.reason.${reason}`);
}

export function SaleChip({
  reason,
}: {
  readonly reason: SaleReason | null;
}): ReactElement {
  return (
    <AdminChip tone={reason === null ? "ok" : "plain"}>
      {saleText(reason)}
    </AdminChip>
  );
}

/** "Kraków, Wieliczka (2 areas)" for one country, or "No coverage there". */
export function coverageText(coverage: SupplyCoverage | null): string {
  if (coverage === null) return adminT("admin.supply.reason.no_coverage");
  return adminT("admin.supply.coverage", {
    names: coverage.names.join(", "),
    count: coverage.areas,
  });
}

export function SizeLabel({
  tierKey,
}: {
  readonly tierKey: string;
}): ReactElement {
  return tierKey === "" ? (
    <span>{adminT("admin.supply.oneSize")}</span>
  ) : (
    <AdminCode>{tierKey}</AdminCode>
  );
}

export function yesNo(value: boolean): string {
  return adminT(value ? "admin.supply.yes" : "admin.supply.no");
}

export function amount(minor: number, currency: string): string {
  return native(BigInt(minor), currency);
}

/** The figure columns of one mapping in one country, in table order. */
export function figureTexts(figures: MappingMarginFigures): {
  readonly gross: string;
  readonly vat: string;
  readonly net: string;
  readonly payout: string;
  readonly margin: string;
  readonly share: string;
} {
  const none = adminT("admin.supply.noRate");
  return {
    gross: amount(figures.grossMinor, figures.currency),
    vat: amount(figures.vatMinor, figures.currency),
    net: amount(figures.netMinor, figures.currency),
    payout:
      figures.payoutMinor === null
        ? none
        : amount(figures.payoutMinor, figures.currency),
    margin:
      figures.marginMinor === null
        ? none
        : amount(figures.marginMinor, figures.currency),
    share:
      figures.payoutShareBp === null
        ? none
        : percent(BigInt(figures.payoutShareBp)),
  };
}

/** The converted florist price's rate date, under the amount. */
export function RateDate({
  figures,
}: {
  readonly figures: MappingMarginFigures;
}): ReactElement | null {
  if (figures.rate === null) return null;
  return (
    <span className="text-ink-3 block text-[12px] whitespace-nowrap">
      {adminT("admin.supply.rate", {
        from: figures.rate.from,
        date: day(figures.rate.asOf),
      })}
    </span>
  );
}
