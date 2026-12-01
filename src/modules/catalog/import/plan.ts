/**
 * @purpose `planImport(parsed, snapshot, actor)`: every row's outcome, changes and rule ids over a read snapshot, and the plan hash (012b AC-42, AC-44, AC-46)
 * @spec 012b
 *
 * Spec 012b §14.4 to §14.7 (TASK-319). Pure over `ImportSnapshot` (read by the admin module in one
 * read-only pass): no database, no clock, no write. For each row it builds what the single editor
 * would send and runs the **same shared functions with the same rule ids** (`slugViolations`,
 * `slugUniqueViolations`, `tierViolations`, `copyViolations`, `priceViolations`,
 * `parseMinorInput`, `marginView` and `marginVerdict`, `suggestedPrice`, `pricePreview`); what
 * only a file can get wrong has an `import.*` id. Hard rules make the row `error`; soft rules
 * warn and need one reason per rule id before TASK-320's Apply.
 *
 * Blank never clears: on an update a blank cell means "no change". A blank `price` takes the
 * suggested price only where the (product, size, country) has no open price; where it has one
 * the price is left exactly as it is (A-orchestrator-2026-10-21e). A changed price on a product
 * that has been active is a supersede, so a second change the same day in the country's zone is
 * `price.same_day`, and a change beyond ±30 % is the soft `price.change_over_30`; on a draft the
 * ±30 % is a flag only.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

import {
  type CurrencyCode,
  currencyConfig,
  isCurrencyCode,
} from "@/config/currencies";
import { type LocaleCode, launchLocales } from "@/config/locales";

import {
  type DatedRates,
  type Payout,
  marginVerdict,
  marginView,
  suggestedPrice,
} from "../cms/margin";
import { parseMinorInput } from "../cms/money-input";
import { pricePreview } from "../cms/price-change";
import {
  copyViolations,
  priceViolations,
  slugUniqueViolations,
  slugViolations,
  tierViolations,
} from "../validate/catalogue";
import { type RuleId, isHardRule } from "../validate/rules";

import {
  IMPORT_COPY_FIELDS,
  IMPORT_COLUMNS,
  type ImportCopyField,
} from "./columns";
import { type ParsedImport, type ParsedRow } from "./parse";
import { asciiFoldSlug } from "./slug";

/* -------------------------------------------------------------------------- */
/* the snapshot and the actor                                                 */
/* -------------------------------------------------------------------------- */

export interface SnapshotTier {
  readonly tierKey: string;
  readonly stems: number | null;
  readonly sort: number;
  readonly isDefault: boolean;
}

export interface SnapshotCopy {
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly reviewed: boolean;
}

export interface SnapshotPrice {
  readonly iso2: string;
  readonly tierKey: string;
  readonly retailMinor: number;
  /** `YYYY-MM-DD`, in the country's zone. */
  readonly activeFrom: string;
  /** `lowestPriceInLast30Days` before any change, or null with no history. */
  readonly lowestMinor: number | null;
}

export interface SnapshotMapping {
  readonly floristCode: string;
  /** Null: the florist's price covers every size. */
  readonly tierKey: string | null;
  readonly payoutMinor: number;
  readonly currency: string;
}

export interface SnapshotProduct {
  readonly sku: string;
  readonly source: "seed" | "real";
  readonly firstActive: boolean;
  readonly exposed: boolean;
  /** The product-level detail columns as their cell text (`vase`: `yes`/`no`). */
  readonly details: Readonly<Record<string, string>>;
  readonly tiers: readonly SnapshotTier[];
  readonly copy: Readonly<Partial<Record<LocaleCode, SnapshotCopy>>>;
  readonly prices: readonly SnapshotPrice[];
  /** Mappings of active and onboarding florists that can fulfil. */
  readonly mappings: readonly SnapshotMapping[];
}

export interface SnapshotFlorist {
  readonly code: string;
  readonly status: string;
  readonly currency: string;
}

export interface SnapshotCountry {
  readonly iso2: string;
  readonly currency: string;
  readonly vatRateBp: number | null;
  /** Today in the country's zone, `YYYY-MM-DD`. */
  readonly today: string;
}

export interface ImportSnapshot {
  readonly products: ReadonlyMap<string, SnapshotProduct>;
  readonly florists: ReadonlyMap<string, SnapshotFlorist>;
  readonly countries: ReadonlyMap<string, SnapshotCountry>;
  /** Per locale: slug → the SKU that uses it. */
  readonly slugs: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly floristTerms: readonly string[];
  readonly rates: DatedRates;
  readonly production: boolean;
}

export interface ImportActor {
  /** `price.edit`. */
  readonly mayPrice: boolean;
  /** `catalogue.supplier` and `partner.payout`. */
  readonly maySupplier: boolean;
  /** The locales whose copy and alt columns the uploader may fill (`reviewer_locale`; admin: all). */
  readonly locales: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* the plan                                                                   */
/* -------------------------------------------------------------------------- */

/** The rule ids only a file can break (the rest are `validate/`'s `RuleId`s). */
export const IMPORT_RULES = [
  "import.formula_cell",
  "price.number_cell",
  "import.cell_format",
  "import.cell_too_long",
  "import.required",
  "import.level_mismatch",
  "import.duplicate_row",
  "import.seed_sku",
  "import.unknown_florist",
  "import.florist_inactive",
  "import.unknown_country",
  "import.permission",
  "copy.locale_not_granted",
  "copy.slug_locked",
  "price.no_vat_rate",
  "price.no_suggestion",
  "price.below_payout",
  "price.same_day",
  "price.share_over_65",
  "price.change_over_30",
  "copy.reopens_approved",
] as const;
export type ImportRuleId = (typeof IMPORT_RULES)[number];
export type PlanRuleId = RuleId | ImportRuleId;

/** The soft import rules: each needs one reason per upload before Apply. */
export const IMPORT_SOFT_RULES: readonly ImportRuleId[] = [
  "price.share_over_65",
  "price.change_over_30",
  "copy.reopens_approved",
];

export function planRuleSeverity(rule: PlanRuleId): "hard" | "soft" {
  if ((IMPORT_SOFT_RULES as readonly string[]).includes(rule)) return "soft";
  if ((IMPORT_RULES as readonly string[]).includes(rule)) return "hard";
  return isHardRule(rule as RuleId) ? "hard" : "soft";
}

export const OUTCOMES = ["create", "update", "skip", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const PlanIssueSchema = z
  .object({
    rule: z.string(),
    column: z.string(),
    severity: z.enum(["hard", "soft"]),
    locale: z.string().optional(),
  })
  .strict();
export type PlanIssue = z.infer<typeof PlanIssueSchema>;

export const PlanChangeSchema = z
  .object({ column: z.string(), old: z.string().nullable(), new: z.string() })
  .strict();
export type PlanChange = z.infer<typeof PlanChangeSchema>;

export const ImportPriceSchema = z
  .object({
    country: z.string(),
    currency: z.string(),
    oldMinor: z.number().int().nullable(),
    newMinor: z.number().int(),
    suggested: z.boolean(),
    changeBp: z.number().int().nullable(),
    lowestMinor: z.number().int().nullable(),
    /** Beyond ±30 % on a draft: shown, not a warning. */
    flagged: z.boolean(),
  })
  .strict();
export type ImportPrice = z.infer<typeof ImportPriceSchema>;

export const PlanRowSchema = z
  .object({
    line: z.number().int().positive(),
    sku: z.string().nullable(),
    size: z.string().nullable(),
    country: z.string().nullable(),
    outcome: z.enum(OUTCOMES),
    changes: z.array(PlanChangeSchema),
    issues: z.array(PlanIssueSchema),
    price: ImportPriceSchema.nullable(),
    /** Slugs made from the name on a create row, per locale. */
    derivedSlugs: z.array(
      z.object({ locale: z.string(), slug: z.string() }).strict(),
    ),
  })
  .strict();
export type PlanRow = z.infer<typeof PlanRowSchema>;

export const ImportPlanSchema = z
  .object({
    rows: z.array(PlanRowSchema),
    counts: z
      .object({
        rows: z.number().int(),
        skus: z.number().int(),
        create: z.number().int(),
        update: z.number().int(),
        skip: z.number().int(),
        error: z.number().int(),
        warning: z.number().int(),
      })
      .strict(),
    hash: z.string().regex(/^[0-9a-f]{64}$/u),
  })
  .strict();
export type ImportPlan = z.infer<typeof ImportPlanSchema>;

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Integer minor units as decimal text (`22900` PLN → `229.00`), by string, never a float. */
export function minorText(amountMinor: number, currency: CurrencyCode): string {
  const exponent = currencyConfig(currency).minorUnitExponent;
  const digits = String(amountMinor).padStart(exponent + 1, "0");
  return exponent === 0
    ? digits
    : `${digits.slice(0, digits.length - exponent)}.${digits.slice(digits.length - exponent)}`;
}

const DETAIL_COLUMNS = [
  "florist",
  "product_type",
  "primary_flower",
  "colour_primary",
  "style",
  "price_tier",
  "substitution_class",
  "stem_count",
  "vase",
  "freshness_days",
  "partner_only",
] as const;

const COPY_KEY: Readonly<Record<ImportCopyField, keyof SnapshotCopy>> = {
  name: "name",
  slug: "slug",
  description: "description",
  seo_title: "seoTitle",
  seo_description: "seoDescription",
};

class RowIssues {
  readonly byLine = new Map<number, PlanIssue[]>();
  add(line: number, rule: PlanRuleId, column: string, locale?: string): void {
    const list = this.byLine.get(line) ?? [];
    if (!list.some((item) => item.rule === rule && item.column === column)) {
      list.push({
        rule,
        column,
        severity: planRuleSeverity(rule),
        ...(locale === undefined ? {} : { locale }),
      });
    }
    this.byLine.set(line, list);
  }
  get(line: number): PlanIssue[] {
    return this.byLine.get(line) ?? [];
  }
}

interface SkuGroup {
  readonly sku: string;
  readonly rows: ParsedRow[];
  /** Column id → the first filled value. */
  readonly values: Map<string, string>;
}

function groupBy(
  rows: readonly ParsedRow[],
  key: (row: ParsedRow) => string | undefined,
): Map<string, ParsedRow[]> {
  const groups = new Map<string, ParsedRow[]>();
  for (const row of rows) {
    const value = key(row);
    if (value === undefined) continue;
    groups.set(value, [...(groups.get(value) ?? []), row]);
  }
  return groups;
}

/** Product- or size-level values differing across `rows` mark every row that carries one. */
function levelMismatches(
  rows: readonly ParsedRow[],
  level: "product" | "size",
  issues: RowIssues,
): Map<string, string> {
  const values = new Map<string, string>();
  for (const column of IMPORT_COLUMNS.filter((item) => item.level === level)) {
    const filled = rows.filter((row) => row.cells[column.id] !== undefined);
    const distinct = new Set(filled.map((row) => row.cells[column.id]));
    const first = filled[0]?.cells[column.id];
    if (first !== undefined) values.set(column.id, first);
    if (distinct.size > 1) {
      for (const row of filled)
        issues.add(row.line, "import.level_mismatch", column.id);
    }
  }
  return values;
}

function intOrNull(text: string | undefined): number | null {
  return text === undefined ? null : Number.parseInt(text, 10);
}

/* -------------------------------------------------------------------------- */
/* planImport                                                                 */
/* -------------------------------------------------------------------------- */

interface ProductPlan {
  readonly create: boolean;
  /** Product-level changes, listed on the first row of the SKU. */
  readonly changes: PlanChange[];
  readonly derivedSlugs: { locale: string; slug: string }[];
  readonly tiers: Map<string, SnapshotTier>;
  /** Each created or changed copy locale, whole, as `saveCopy` takes it. */
  readonly copy: Omit<ImportCopyWrite, "rules">[];
}

function planProduct(
  group: SkuGroup,
  existing: SnapshotProduct | undefined,
  snapshot: ImportSnapshot,
  actor: ImportActor,
  fileSlugs: Map<string, Map<string, Set<string>>>,
  issues: RowIssues,
): ProductPlan {
  const first = group.rows[0];
  const firstLine = first?.line ?? 1;
  const lineOf = (column: string): number =>
    group.rows.find((row) => row.cells[column] !== undefined)?.line ??
    firstLine;
  const create = existing === undefined;
  const changes: PlanChange[] = [];
  const derivedSlugs: { locale: string; slug: string }[] = [];
  const copy: Omit<ImportCopyWrite, "rules">[] = [];

  if (existing?.source === "seed") {
    for (const row of group.rows)
      issues.add(row.line, "import.seed_sku", "sku");
  }
  // The florist: exists, not demo in production, and can make bouquets.
  const floristCode = group.values.get("florist");
  const florist =
    floristCode === undefined ? undefined : snapshot.florists.get(floristCode);
  if (floristCode !== undefined) {
    if (
      florist === undefined ||
      (snapshot.production && florist.status === "demo")
    ) {
      issues.add(lineOf("florist"), "import.unknown_florist", "florist");
    } else if (!(
      florist.status === "active" ||
      florist.status === "onboarding" ||
      florist.status === "demo"
    )) {
      issues.add(lineOf("florist"), "import.florist_inactive", "florist");
    }
  }
  // Required columns of a create row (blank on every row of the SKU).
  if (create) {
    for (const column of IMPORT_COLUMNS.filter(
      (item) => item.requiredOnCreate && item.level === "product",
    )) {
      if (
        !group.values.has(column.id) &&
        !hasCellIssue(group.rows, column.id)
      ) {
        issues.add(firstLine, "import.required", column.id);
      }
    }
  }
  // Details: changed where filled and different.
  for (const id of DETAIL_COLUMNS) {
    const next = group.values.get(id);
    if (next === undefined || id === "florist") continue;
    const old = existing?.details[id] ?? null;
    if (old !== next) changes.push({ column: id, old, new: next });
  }
  // Copy, per locale.
  for (const locale of launchLocales) {
    const filled = IMPORT_COPY_FIELDS.filter((field) =>
      group.values.has(`${field}_${locale}`),
    );
    const altFilled = group.values.has(`primary_alt_${locale}`);
    if (filled.length === 0 && !altFilled) continue;
    if (!actor.locales.includes(locale)) {
      for (const field of filled)
        issues.add(
          lineOf(`${field}_${locale}`),
          "copy.locale_not_granted",
          `${field}_${locale}`,
          locale,
        );
      if (altFilled)
        issues.add(
          lineOf(`primary_alt_${locale}`),
          "copy.locale_not_granted",
          `primary_alt_${locale}`,
          locale,
        );
      continue;
    }
    if (filled.length === 0) continue;
    const before = existing?.copy[locale];
    const value = (field: ImportCopyField): string =>
      group.values.get(`${field}_${locale}`) ??
      (before === undefined ? "" : String(before[COPY_KEY[field]]));
    let slug = value("slug");
    const nameColumn = `name_${locale}`;
    if (value("name") === "") {
      issues.add(firstLine, "import.required", nameColumn, locale);
      continue;
    }
    if (slug === "" && before === undefined) {
      slug = asciiFoldSlug(value("name"));
      derivedSlugs.push({ locale, slug });
    }
    const slugColumn = `slug_${locale}`;
    const slugLine = lineOf(
      group.values.has(slugColumn) ? slugColumn : nameColumn,
    );
    for (const item of slugViolations(slug, slugColumn))
      issues.add(slugLine, item.rule, slugColumn, locale);
    const owner = snapshot.slugs.get(locale)?.get(slug);
    const takenInDb =
      owner !== undefined && owner !== group.sku
        ? new Set([slug])
        : new Set<string>();
    for (const item of slugUniqueViolations(slug, takenInDb, slugColumn))
      issues.add(slugLine, item.rule, slugColumn, locale);
    const inFile = fileSlugs.get(locale) ?? new Map<string, Set<string>>();
    inFile.set(slug, new Set([...(inFile.get(slug) ?? []), group.sku]));
    fileSlugs.set(locale, inFile);
    if (
      before !== undefined &&
      slug !== before.slug &&
      existing?.exposed === true
    ) {
      issues.add(slugLine, "copy.slug_locked", slugColumn, locale);
    }
    const shape = {
      name: value("name"),
      description: value("description"),
      seoTitle: value("seo_title"),
      seoDescription: value("seo_description"),
    };
    const fieldColumn: Readonly<Record<string, ImportCopyField>> = {
      name: "name",
      description: "description",
      seoTitle: "seo_title",
      seoDescription: "seo_description",
    };
    let changed = false;
    for (const field of filled) {
      const old = before === undefined ? null : String(before[COPY_KEY[field]]);
      if (old !== value(field)) {
        changed = true;
        changes.push({
          column: `${field}_${locale}`,
          old: old === "" ? null : old,
          new: value(field),
        });
      }
    }
    if (create || changed) {
      for (const item of copyViolations(shape, {
        floristTerms: snapshot.floristTerms,
      })) {
        const column = `${fieldColumn[item.field] ?? "name"}_${locale}`;
        issues.add(lineOf(column), item.rule, column, locale);
      }
    }
    if (create || changed) copy.push({ locale, slug, ...shape });
    if (changed && before?.reviewed === true) {
      issues.add(
        lineOf(`${filled[0] ?? "name"}_${locale}`),
        "copy.reopens_approved",
        `${filled[0] ?? "name"}_${locale}`,
        locale,
      );
    }
  }
  // Tiers: the database's, overlaid by the file's sizes.
  const tiers = new Map<string, SnapshotTier>(
    (existing?.tiers ?? []).map((tier) => [tier.tierKey, tier]),
  );
  const sizes = groupBy(group.rows, (row) => row.cells["size"]);
  let position = tiers.size;
  for (const [tierKey, rows] of sizes) {
    const values = levelMismatches(rows, "size", issues);
    const before = tiers.get(tierKey);
    const stemsText = values.get("size_stems");
    const sortText = values.get("size_sort");
    const defaultText = values.get("size_default");
    tiers.set(tierKey, {
      tierKey,
      stems:
        stemsText === undefined
          ? (before?.stems ?? null)
          : intOrNull(stemsText),
      sort:
        sortText === undefined
          ? (before?.sort ?? position)
          : (intOrNull(sortText) ?? 0),
      isDefault:
        defaultText === undefined
          ? (before?.isDefault ?? false)
          : defaultText === "yes",
    });
    position += 1;
  }
  const tierBroken = tierViolations([...tiers.values()]);
  for (const item of tierBroken) {
    const index = /^tiers\.(\d+)\./u.exec(item.field)?.[1];
    const tierKey =
      index === undefined
        ? undefined
        : [...tiers.keys()][Number.parseInt(index, 10)];
    const rows =
      tierKey === undefined ? group.rows : (sizes.get(tierKey) ?? group.rows);
    const column = index === undefined ? "size_default" : "size_stems";
    for (const row of rows) issues.add(row.line, item.rule, column);
  }
  return { create, changes, derivedSlugs, tiers, copy };
}

function hasCellIssue(rows: readonly ParsedRow[], column: string): boolean {
  return rows.some((row) =>
    row.issues.some((issue) => issue.column === column),
  );
}

interface RowContext {
  readonly row: ParsedRow;
  readonly existing: SnapshotProduct | undefined;
  readonly product: ProductPlan;
  readonly group: SkuGroup;
  readonly snapshot: ImportSnapshot;
  readonly actor: ImportActor;
  readonly issues: RowIssues;
}

/** The size-level changes of a row (only on the first row of its size). */
function sizeChanges(context: RowContext, firstOfSize: boolean): PlanChange[] {
  const { row, existing } = context;
  const tierKey = row.cells["size"];
  if (!firstOfSize || tierKey === undefined) return [];
  const before = existing?.tiers.find((tier) => tier.tierKey === tierKey);
  const after = context.product.tiers.get(tierKey);
  if (after === undefined) return [];
  if (before === undefined)
    return [{ column: "size", old: null, new: tierKey }];
  const changes: PlanChange[] = [];
  const pairs: [string, string, string][] = [
    [
      "size_stems",
      before.stems === null ? "" : String(before.stems),
      after.stems === null ? "" : String(after.stems),
    ],
    ["size_sort", String(before.sort), String(after.sort)],
    [
      "size_default",
      before.isDefault ? "yes" : "no",
      after.isDefault ? "yes" : "no",
    ],
  ];
  for (const [column, old, next] of pairs) {
    if (row.cells[column] !== undefined && old !== next)
      changes.push({ column, old: old === "" ? null : old, new: next });
  }
  return changes;
}

/** The florist's price for the row's size: the change, and the payout the margin reads. */
function floristPrice(
  context: RowContext,
  firstOfSize: boolean,
): { changes: PlanChange[]; payout: Payout | undefined } {
  const { row, existing, snapshot, actor, issues } = context;
  const code = context.group.values.get("florist");
  const florist = code === undefined ? undefined : snapshot.florists.get(code);
  const tierKey = row.cells["size"];
  const before = existing?.mappings.find(
    (mapping) =>
      mapping.floristCode === code &&
      (mapping.tierKey === tierKey || mapping.tierKey === null),
  );
  const current: Payout | undefined =
    before === undefined || !isCurrencyCode(before.currency)
      ? undefined
      : {
          partnerCode: before.floristCode,
          amountMinor: before.payoutMinor,
          currency: before.currency,
        };
  const text = row.cells["florist_price"];
  const declared = row.cells["florist_currency"];
  if (text !== undefined && code === undefined)
    issues.add(row.line, "import.required", "florist");
  if (florist === undefined || !isCurrencyCode(florist.currency))
    return { changes: [], payout: current };
  if (declared !== undefined && declared !== florist.currency) {
    issues.add(row.line, "price.currency", "florist_currency");
  }
  if (text === undefined) return { changes: [], payout: current };
  if (!actor.maySupplier)
    issues.add(row.line, "import.permission", "florist_price");
  const parsed = parseMinorInput(text, florist.currency);
  if (!parsed.ok || parsed.amountMinor <= 0) {
    issues.add(row.line, "price.integer_minor", "florist_price");
    return { changes: [], payout: current };
  }
  const payout: Payout = {
    partnerCode: florist.code,
    amountMinor: parsed.amountMinor,
    currency: florist.currency,
  };
  const changed =
    current?.amountMinor !== parsed.amountMinor ||
    current.currency !== florist.currency;
  return {
    payout,
    changes:
      changed && firstOfSize
        ? [
            {
              column: "florist_price",
              old:
                current === undefined
                  ? null
                  : `${current.currency} ${minorText(current.amountMinor, current.currency)}`,
              new: `${florist.currency} ${minorText(parsed.amountMinor, florist.currency)}`,
            },
          ]
        : [],
  };
}

/** The selling price of the row's (product, size, country). */
function sellingPrice(
  context: RowContext,
  payout: Payout | undefined,
): ImportPrice | null {
  const { row, existing, snapshot, actor, issues } = context;
  const iso2 = row.cells["country"];
  const tierKey = row.cells["size"];
  const text = row.cells["price"];
  if (iso2 === undefined) {
    if (text !== undefined || row.cells["currency"] !== undefined)
      issues.add(row.line, "import.required", "country");
    return null;
  }
  const country = snapshot.countries.get(iso2);
  if (country === undefined || !isCurrencyCode(country.currency)) {
    issues.add(row.line, "import.unknown_country", "country");
    return null;
  }
  const currency = country.currency;
  const declared = row.cells["currency"];
  if (declared !== undefined && declared !== currency)
    issues.add(row.line, "price.currency", "currency");
  if (text !== undefined && declared === undefined)
    issues.add(row.line, "import.required", "currency");
  const open = existing?.prices.find(
    (price) => price.iso2 === iso2 && price.tierKey === tierKey,
  );
  if (text === undefined && open !== undefined) return null;
  if (country.vatRateBp === null) {
    issues.add(row.line, "price.no_vat_rate", "price");
    return null;
  }
  const others = (existing?.mappings ?? [])
    .filter(
      (mapping) =>
        (mapping.tierKey === tierKey || mapping.tierKey === null) &&
        mapping.floristCode !== payout?.partnerCode,
    )
    .flatMap((mapping): Payout[] =>
      isCurrencyCode(mapping.currency)
        ? [
            {
              partnerCode: mapping.floristCode,
              amountMinor: mapping.payoutMinor,
              currency: mapping.currency,
            },
          ]
        : [],
    );
  const payouts = payout === undefined ? others : [...others, payout];
  let amountMinor: number;
  let suggested = false;
  if (text === undefined) {
    // The margin view converts every payout into the country's currency at the dated rate; its
    // highest is what `suggestedPrice` starts from (the gross is irrelevant to that number).
    const highest = marginView({
      grossMinor: 1,
      currency,
      vatRateBp: country.vatRateBp,
      payouts,
      rates: snapshot.rates,
    }).highestPayoutMinor;
    if (highest === null) {
      issues.add(row.line, "price.no_suggestion", "price");
      return null;
    }
    amountMinor = suggestedPrice(highest, currency, country.vatRateBp);
    suggested = true;
  } else {
    const parsed = parseMinorInput(text, currency);
    if (!parsed.ok) {
      issues.add(row.line, "price.integer_minor", "price");
      return null;
    }
    amountMinor = parsed.amountMinor;
    if (open !== undefined && open.retailMinor === amountMinor) return null;
    for (const item of priceViolations(
      { amountMinor, currency, countryCurrency: currency },
      "price",
    )) {
      issues.add(row.line, item.rule, "price");
    }
    if (amountMinor <= 0) return null;
    const verdict = marginVerdict(
      marginView({
        grossMinor: amountMinor,
        currency,
        vatRateBp: country.vatRateBp,
        payouts,
        rates: snapshot.rates,
      }),
    );
    if (verdict === "below_payout")
      issues.add(row.line, "price.below_payout", "price");
    if (verdict === "share_high")
      issues.add(row.line, "price.share_over_65", "price");
  }
  if (open !== undefined && open.retailMinor === amountMinor) return null;
  if (!actor.mayPrice) issues.add(row.line, "import.permission", "price");
  const preview = pricePreview({
    currency,
    oldMinor: open?.retailMinor ?? null,
    newMinor: amountMinor,
    lowestMinor: open?.lowestMinor ?? null,
    locales: ["en"],
  });
  const firstActive = existing?.firstActive === true;
  if (open !== undefined && firstActive && open.activeFrom === country.today) {
    issues.add(row.line, "price.same_day", "price");
  }
  if (preview.warn && firstActive)
    issues.add(row.line, "price.change_over_30", "price");
  return {
    country: iso2,
    currency,
    oldMinor: open?.retailMinor ?? null,
    newMinor: amountMinor,
    suggested,
    changeBp: preview.changeBp,
    lowestMinor: open?.lowestMinor ?? null,
    flagged: preview.warn && !firstActive,
  };
}

/* -------------------------------------------------------------------------- */
/* the writes Apply makes                                                     */
/* -------------------------------------------------------------------------- */

/** One copy locale as `saveCopy` takes it, with the soft rules whose reasons cover it. */
export interface ImportCopyWrite {
  readonly locale: LocaleCode;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly rules: readonly string[];
}

/** One selling price as `supersedePrice` or `replaceDraftPrice` takes it. */
export interface ImportPriceWrite {
  readonly line: number;
  readonly iso2: string;
  readonly tierKey: string;
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
  readonly rules: readonly string[];
}

/** One florist price (`saveMapping`), in the florist's payout currency. */
export interface ImportPayoutWrite {
  readonly line: number;
  readonly tierKey: string;
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}

/**
 * What Apply writes for one SKU, in the order of §14.5: the product (`details`, null when no
 * detail changed), the whole size set (null when no size changed), the florist's prices, the copy
 * locales, the selling prices. Blank cells are already resolved: a field the file left blank
 * carries the database's value, so a write never clears one.
 */
export interface ImportWrite {
  readonly sku: string;
  readonly lines: readonly number[];
  readonly create: boolean;
  /** `first_active_at` is set: prices supersede; otherwise they replace the draft's. */
  readonly firstActive: boolean;
  readonly florist: string | null;
  readonly details: Readonly<Record<string, string>> | null;
  readonly tiers: readonly SnapshotTier[] | null;
  readonly tierRules: readonly string[];
  readonly payouts: readonly ImportPayoutWrite[];
  readonly copy: readonly ImportCopyWrite[];
  readonly prices: readonly ImportPriceWrite[];
}

const SIZE_COLUMNS = new Set([
  "size",
  "size_stems",
  "size_sort",
  "size_default",
]);

function softRules(
  rows: readonly PlanRow[],
  covers: (issue: PlanIssue) => boolean,
): string[] {
  return [
    ...new Set(
      rows.flatMap((row) =>
        row.issues
          .filter((issue) => issue.severity === "soft" && covers(issue))
          .map((issue) => issue.rule),
      ),
    ),
  ].sort();
}

function skuWrite(
  sku: string,
  plan: {
    group: SkuGroup;
    product: ProductPlan;
    existing: SnapshotProduct | undefined;
  },
  rows: readonly PlanRow[],
  payouts: readonly ImportPayoutWrite[],
): ImportWrite {
  const { group, product, existing } = plan;
  const own = rows.filter((row) => row.sku === sku);
  const changed = (columns: (column: string) => boolean): boolean =>
    own.some((row) => row.changes.some((change) => columns(change.column)));
  const detailIds: readonly string[] = DETAIL_COLUMNS;
  const details =
    product.create || changed((column) => detailIds.includes(column))
      ? {
          ...existing?.details,
          ...Object.fromEntries(
            DETAIL_COLUMNS.filter((id) => id !== "florist").flatMap((id) => {
              const value = group.values.get(id);
              return value === undefined ? [] : [[id, value]];
            }),
          ),
        }
      : null;
  return {
    sku,
    lines: own.map((row) => row.line),
    create: product.create,
    firstActive: existing?.firstActive === true,
    florist: group.values.get("florist") ?? null,
    details,
    tiers:
      product.create || changed((column) => SIZE_COLUMNS.has(column))
        ? [...product.tiers.values()]
        : null,
    tierRules: softRules(own, (issue) => SIZE_COLUMNS.has(issue.column)),
    payouts,
    copy: product.copy.map((text) => ({
      ...text,
      rules: softRules(own, (issue) => issue.locale === text.locale),
    })),
    prices: own.flatMap((row): ImportPriceWrite[] =>
      row.price === null ||
      row.size === null ||
      !isCurrencyCode(row.price.currency)
        ? []
        : [
            {
              line: row.line,
              iso2: row.price.country,
              tierKey: row.size,
              amountMinor: row.price.newMinor,
              currency: row.price.currency,
              rules: softRules([row], (issue) => issue.column === "price"),
            },
          ],
    ),
  };
}

function planHash(rows: readonly PlanRow[]): string {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

/** The preview: one outcome per data row, its changes and rule ids, the counts and the hash. */
export function planImport(
  parsed: ParsedImport,
  snapshot: ImportSnapshot,
  actor: ImportActor,
): ImportPlan {
  return planImportWrites(parsed, snapshot, actor).plan;
}

/**
 * `planImport` and, per SKU, the writes Apply makes from it (§14.5). Apply recomputes both inside
 * its transaction and writes only when the plan's hash equals the preview's, so the writes are
 * never stored: they are a function of the held payload and the locked rows.
 */
export function planImportWrites(
  parsed: ParsedImport,
  snapshot: ImportSnapshot,
  actor: ImportActor,
): { readonly plan: ImportPlan; readonly writes: readonly ImportWrite[] } {
  const issues = new RowIssues();
  for (const row of parsed.rows) {
    for (const issue of row.issues)
      issues.add(row.line, issue.rule, issue.column);
    if (
      row.cells["sku"] === undefined &&
      !row.issues.some((issue) => issue.column === "sku")
    ) {
      issues.add(row.line, "import.required", "sku");
    }
    if (
      row.cells["size"] === undefined &&
      !row.issues.some((issue) => issue.column === "size")
    ) {
      issues.add(row.line, "import.required", "size");
    }
  }
  // Two rows for one (SKU, size, country).
  for (const rows of groupBy(parsed.rows, (row) =>
    row.cells["sku"] === undefined ||
    row.cells["size"] === undefined ||
    row.cells["country"] === undefined
      ? undefined
      : `${row.cells["sku"]}|${row.cells["size"]}|${row.cells["country"]}`,
  ).values()) {
    if (rows.length > 1)
      for (const row of rows)
        issues.add(row.line, "import.duplicate_row", "sku");
  }
  const fileSlugs = new Map<string, Map<string, Set<string>>>();
  const groups = groupBy(parsed.rows, (row) => row.cells["sku"]);
  const plans = new Map<
    string,
    {
      group: SkuGroup;
      product: ProductPlan;
      existing: SnapshotProduct | undefined;
    }
  >();
  for (const [sku, rows] of groups) {
    const group: SkuGroup = {
      sku,
      rows,
      values: levelMismatches(rows, "product", issues),
    };
    const existing = snapshot.products.get(sku);
    plans.set(sku, {
      group,
      existing,
      product: planProduct(group, existing, snapshot, actor, fileSlugs, issues),
    });
  }
  // One slug for two SKUs in a locale: every row of both.
  for (const [locale, bySlug] of fileSlugs) {
    for (const [, skus] of bySlug) {
      if (skus.size < 2) continue;
      for (const sku of skus) {
        for (const row of groups.get(sku) ?? [])
          issues.add(row.line, "slug.unique", `slug_${locale}`, locale);
      }
    }
  }
  const seenSizes = new Set<string>();
  const payouts = new Map<string, ImportPayoutWrite[]>();
  const rows: PlanRow[] = parsed.rows.map((row) => {
    const sku = row.cells["sku"];
    const plan = sku === undefined ? undefined : plans.get(sku);
    const changes: PlanChange[] = [];
    let price: ImportPrice | null = null;
    let derivedSlugs: { locale: string; slug: string }[] = [];
    if (plan !== undefined && sku !== undefined) {
      const firstOfSku = plan.group.rows[0]?.line === row.line;
      const sizeKey = `${sku}|${row.cells["size"] ?? ""}`;
      const firstOfSize = !seenSizes.has(sizeKey);
      seenSizes.add(sizeKey);
      const context: RowContext = {
        row,
        existing: plan.existing,
        product: plan.product,
        group: plan.group,
        snapshot,
        actor,
        issues,
      };
      if (firstOfSku) {
        changes.push(...plan.product.changes);
        derivedSlugs = plan.product.derivedSlugs;
      }
      changes.push(...sizeChanges(context, firstOfSize));
      const florist = floristPrice(context, firstOfSize);
      changes.push(...florist.changes);
      const size = row.cells["size"];
      if (
        florist.changes.length > 0 &&
        florist.payout !== undefined &&
        size !== undefined
      ) {
        payouts.set(sku, [
          ...(payouts.get(sku) ?? []),
          {
            line: row.line,
            tierKey: size,
            amountMinor: florist.payout.amountMinor,
            currency: florist.payout.currency,
          },
        ]);
      }
      price = sellingPrice(context, florist.payout);
    }
    const rowIssues = issues.get(row.line);
    const outcome: Outcome = rowIssues.some(
      (issue) => issue.severity === "hard",
    )
      ? "error"
      : plan?.existing === undefined
        ? "create"
        : changes.length > 0 || price !== null
          ? "update"
          : "skip";
    return {
      line: row.line,
      sku: sku ?? null,
      size: row.cells["size"] ?? null,
      country: row.cells["country"] ?? null,
      outcome,
      changes,
      issues: rowIssues,
      price,
      derivedSlugs,
    };
  });
  const count = (outcome: Outcome): number =>
    rows.filter((row) => row.outcome === outcome).length;
  const plan: ImportPlan = {
    rows,
    counts: {
      rows: rows.length,
      skus: groups.size,
      create: count("create"),
      update: count("update"),
      skip: count("skip"),
      error: count("error"),
      warning: rows.filter((row) =>
        row.issues.some((issue) => issue.severity === "soft"),
      ).length,
    },
    hash: planHash(rows),
  };
  return {
    plan,
    writes: [...plans].map(([sku, item]) =>
      skuWrite(sku, item, rows, payouts.get(sku) ?? []),
    ),
  };
}

/** The soft rule ids of a plan, each with the rows it covers (one reason per id, §14.4). */
export function warningsByRule(plan: ImportPlan): Map<string, PlanRow[]> {
  const out = new Map<string, PlanRow[]>();
  for (const row of plan.rows) {
    for (const issue of row.issues) {
      if (issue.severity !== "soft") continue;
      const list = out.get(issue.rule) ?? [];
      if (!list.includes(row)) list.push(row);
      out.set(issue.rule, list);
    }
  }
  return out;
}

/**
 * `exportFloristRows`' pure half (AC-40): one row per (SKU, size, country with an open price) of
 * the florist's `real` products, with current values as the template's cell text, copy only in
 * `locales` (the uploader's). Uploaded back unchanged, every row plans as `skip`.
 */
export function floristExportRows(
  snapshot: ImportSnapshot,
  floristCode: string,
  locales: readonly string[],
): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  const products = [...snapshot.products.values()]
    .filter(
      (item) =>
        item.source === "real" &&
        item.mappings.some((mapping) => mapping.floristCode === floristCode),
    )
    .sort((a, b) => a.sku.localeCompare(b.sku));
  for (const item of products) {
    const copy: Record<string, string> = {};
    for (const locale of launchLocales.filter((code) =>
      locales.includes(code),
    )) {
      const text = item.copy[locale];
      if (text === undefined) continue;
      for (const field of IMPORT_COPY_FIELDS) {
        const value = String(text[COPY_KEY[field]]);
        if (value !== "") copy[`${field}_${locale}`] = value;
      }
    }
    const tiers = [...item.tiers].sort(
      (a, b) => a.sort - b.sort || a.tierKey.localeCompare(b.tierKey),
    );
    for (const tier of tiers) {
      const mapping = item.mappings.find(
        (entry) =>
          entry.floristCode === floristCode &&
          (entry.tierKey === tier.tierKey || entry.tierKey === null),
      );
      const prices = item.prices
        .filter((price) => price.tierKey === tier.tierKey)
        .sort((a, b) => a.iso2.localeCompare(b.iso2));
      for (const price of prices) {
        const country = snapshot.countries.get(price.iso2);
        if (country === undefined || !isCurrencyCode(country.currency))
          continue;
        const row: Record<string, string> = {
          sku: item.sku,
          florist: floristCode,
          ...Object.fromEntries(
            DETAIL_COLUMNS.filter(
              (id) => id !== "florist" && (item.details[id] ?? "") !== "",
            ).map((id) => [id, item.details[id] ?? ""]),
          ),
          size: tier.tierKey,
          ...(tier.stems === null ? {} : { size_stems: String(tier.stems) }),
          size_sort: String(tier.sort),
          size_default: tier.isDefault ? "yes" : "no",
          country: price.iso2,
          price: minorText(price.retailMinor, country.currency),
          currency: country.currency,
          ...copy,
        };
        if (mapping !== undefined && isCurrencyCode(mapping.currency)) {
          row["florist_price"] = minorText(
            mapping.payoutMinor,
            mapping.currency,
          );
          row["florist_currency"] = mapping.currency;
        }
        rows.push(row);
      }
    }
  }
  return rows;
}
