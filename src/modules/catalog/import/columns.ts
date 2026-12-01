/**
 * @purpose `IMPORT_COLUMNS`, the one definition of the bulk upload's columns, and `ImportRowSchema` (012b AC-40, AC-41)
 * @spec 012b
 *
 * Spec 012b §14.2 (TASK-319). Per column: its id, its level (product, size, price), whether a
 * create row needs it, its kind and the zod schema of its normalised cell text. The parser, the
 * template, the florist export and the preview all read this list, so the template's header row
 * cannot drift from what the parser accepts. The amount is all-in for the destination: there is
 * no net-of-VAT column and no buyer-country column (AC-44, `plan/07` §3, §4).
 */
import { z } from "zod";

import {
  SkuSchema,
  colours,
  flowerTypes,
  priceTiers,
  productTypes,
  styles,
  substitutionClasses,
} from "@/config/catalogue/schemas";
import { type LocaleCode, launchLocales } from "@/config/locales";

export type ImportLevel = "product" | "size" | "price";
export type ImportKind =
  | "text"
  | "money"
  | "integer"
  | "yesno"
  | "list"
  | "currency"
  | "country";

export interface ImportColumn {
  readonly id: string;
  readonly level: ImportLevel;
  readonly kind: ImportKind;
  /** A create row needs it (blank on every row of the SKU is a row error). */
  readonly requiredOnCreate: boolean;
  /** The header must carry it, or the file is refused. */
  readonly requiredInHeader: boolean;
  /** The closed values of a `list` or `yesno` column (the template's `lists` sheet). */
  readonly values?: readonly string[];
  /** The copy locale of a per-locale column. */
  readonly locale?: LocaleCode;
  readonly schema: z.ZodType<string>;
}

const YES_NO = ["yes", "no"] as const;
/** `saveTier`'s key: stems_N, size_s|m|l or single (the sizes tab). */
export const SIZE_KEY = /^(?:stems_\d{1,3}|size_[sml]|single)$/u;
const FLORIST_CODE = /^[a-z0-9][a-z0-9-]{1,62}$/u;

const text = z.string().min(1);
const integer = z.string().regex(/^\d{1,4}$/u);

/** Digits only, within the editor's bounds (`ProductEditSchema`, `TierEditSchema`). */
function between(min: number, max: number): z.ZodType<string> {
  return integer.refine((value) => {
    const number = Number.parseInt(value, 10);
    return number >= min && number <= max;
  });
}

function column(
  id: string,
  level: ImportLevel,
  kind: ImportKind,
  options: {
    readonly requiredOnCreate?: boolean;
    readonly requiredInHeader?: boolean;
    readonly values?: readonly string[];
    readonly locale?: LocaleCode;
    readonly schema?: z.ZodType<string>;
  } = {},
): ImportColumn {
  const values = options.values;
  const schema =
    options.schema ??
    (values === undefined
      ? kindSchema(kind)
      : z.string().refine((value) => values.includes(value)));
  return {
    id,
    level,
    kind,
    requiredOnCreate: options.requiredOnCreate ?? false,
    requiredInHeader: options.requiredInHeader ?? false,
    ...(values === undefined ? {} : { values }),
    ...(options.locale === undefined ? {} : { locale: options.locale }),
    schema,
  };
}

function kindSchema(kind: ImportKind): z.ZodType<string> {
  switch (kind) {
    case "integer":
      return integer;
    case "currency":
      return z.string().regex(/^[A-Z]{3}$/u);
    case "country":
      return z.string().regex(/^[A-Z]{2}$/u);
    case "money":
      return z.string().max(32);
    default:
      return text;
  }
}

function list(
  id: string,
  values: readonly string[],
  requiredOnCreate = true,
): ImportColumn {
  return column(id, "product", "list", { values, requiredOnCreate });
}

/** The copy fields of one locale, in the copy tab's order. */
export const IMPORT_COPY_FIELDS = [
  "name",
  "slug",
  "description",
  "seo_title",
  "seo_description",
] as const;
export type ImportCopyField = (typeof IMPORT_COPY_FIELDS)[number];

function copyColumns(locale: LocaleCode): ImportColumn[] {
  return IMPORT_COPY_FIELDS.map((field) =>
    column(`${field}_${locale}`, "product", "text", {
      locale,
      requiredOnCreate:
        locale === "en" && (field === "name" || field === "description"),
    }),
  );
}

export const IMPORT_COLUMNS: readonly ImportColumn[] = Object.freeze([
  column("sku", "product", "text", {
    requiredOnCreate: true,
    requiredInHeader: true,
    schema: SkuSchema,
  }),
  column("florist", "product", "text", {
    requiredOnCreate: true,
    requiredInHeader: true,
    schema: z.string().regex(FLORIST_CODE),
  }),
  list("product_type", productTypes),
  list("primary_flower", flowerTypes),
  list("colour_primary", colours),
  list("style", styles),
  list("price_tier", priceTiers),
  list("substitution_class", substitutionClasses),
  column("stem_count", "product", "integer", { schema: between(1, 999) }),
  column("vase", "product", "yesno", { values: YES_NO, requiredOnCreate: true }),
  column("freshness_days", "product", "integer", {
    requiredOnCreate: true,
    schema: between(1, 60),
  }),
  column("partner_only", "product", "yesno", {
    values: YES_NO,
    requiredOnCreate: true,
  }),
  column("size", "size", "text", {
    requiredOnCreate: true,
    requiredInHeader: true,
    schema: z.string().regex(SIZE_KEY),
  }),
  column("size_stems", "size", "integer", { schema: between(1, 999) }),
  column("size_sort", "size", "integer", { schema: between(0, 99) }),
  column("size_default", "size", "yesno", { values: YES_NO }),
  column("florist_price", "size", "money"),
  column("florist_currency", "size", "currency"),
  column("country", "price", "country"),
  column("price", "price", "money"),
  column("currency", "price", "currency"),
  ...launchLocales.flatMap(copyColumns),
  column("primary_photo", "product", "text"),
  ...launchLocales.map((locale) =>
    column(`primary_alt_${locale}`, "product", "text", { locale }),
  ),
]);

export const IMPORT_COLUMN_IDS: readonly string[] = IMPORT_COLUMNS.map(
  (item) => item.id,
);

const BY_ID = new Map(IMPORT_COLUMNS.map((item) => [item.id, item]));

export function importColumn(id: string): ImportColumn | undefined {
  return BY_ID.get(id);
}

/** The money columns: text cells only, parsed by `parseMinorInput` (the template formats them `@`). */
export const MONEY_COLUMN_IDS: readonly string[] = IMPORT_COLUMNS.filter(
  (item) => item.kind === "money",
).map((item) => item.id);

/** One data row as normalised cell text, keyed by column id; a blank cell is absent. */
export const ImportRowSchema = z
  .object(
    Object.fromEntries(
      IMPORT_COLUMN_IDS.map((id) => [id, z.string().min(1).optional()]),
    ),
  )
  .strict();
export type ImportRow = Readonly<Record<string, string | undefined>>;
