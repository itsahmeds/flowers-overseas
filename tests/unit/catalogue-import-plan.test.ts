/**
 * T-44, T-46 (preview half), T-48 and T-42 (export round trip) at unit level (spec 012b AC-42,
 * AC-44, AC-46, AC-40; TASK-319): `planImport` over a fixture snapshot. Each case asserts the one
 * outcome and the one rule id it is about. Files go through `parseImportFile` first, so the
 * parser's cell rules and the plan's rules meet as they do in the upload.
 */
import { describe, expect, it } from "vitest";

import {
  type ImportActor,
  type ImportSnapshot,
  type PlanRow,
  type SnapshotProduct,
  ImportRowSchema,
  asciiFoldSlug,
  buildImportFile,
  escapeExportCell,
  floristExportRows,
  matchImportPhoto,
  parseImportFile,
  planImport,
  planImportWrites,
  suggestedPrice,
} from "../../src/modules/catalog";

const TODAY = "2026-12-01";

const DETAILS = {
  product_type: "bouquet",
  primary_flower: "roses",
  colour_primary: "red",
  style: "classic",
  price_tier: "classic",
  substitution_class: "main_flower",
  stem_count: "15",
  vase: "no",
  freshness_days: "7",
  partner_only: "no",
};

const DESCRIPTION = Array.from({ length: 70 }, () => "roses").join(" ");

function product(
  sku: string,
  overrides: Partial<SnapshotProduct> = {},
): SnapshotProduct {
  return {
    sku,
    source: "real",
    firstActive: true,
    exposed: true,
    details: DETAILS,
    tiers: [
      { tierKey: "stems_9", stems: 9, sort: 0, isDefault: false },
      { tierKey: "stems_15", stems: 15, sort: 1, isDefault: true },
    ],
    copy: {
      en: {
        name: "Red roses",
        slug: `red-roses-${sku.slice(-3)}`,
        description: DESCRIPTION,
        seoTitle: "",
        seoDescription: "",
        reviewed: true,
      },
    },
    prices: [
      {
        iso2: "PL",
        tierKey: "stems_15",
        retailMinor: 26900,
        activeFrom: "2026-11-01",
        lowestMinor: 26900,
      },
    ],
    mappings: [
      {
        floristCode: "pl-lipa",
        tierKey: "stems_15",
        payoutMinor: 14900,
        currency: "PLN",
      },
    ],
    ...overrides,
  };
}

const SNAPSHOT: ImportSnapshot = {
  products: new Map([
    ["FO-BQ-041", product("FO-BQ-041")],
    [
      "FO-BQ-042",
      product("FO-BQ-042", {
        prices: [
          {
            iso2: "PL",
            tierKey: "stems_15",
            retailMinor: 26900,
            activeFrom: TODAY,
            lowestMinor: 26900,
          },
        ],
      }),
    ],
    [
      "FO-BQ-046",
      product("FO-BQ-046", { firstActive: false, exposed: false, prices: [] }),
    ],
    ["FO-BQ-001", product("FO-BQ-001", { source: "seed" })],
  ]),
  florists: new Map([
    ["pl-lipa", { code: "pl-lipa", status: "active", currency: "PLN" }],
    ["pl-demo", { code: "pl-demo", status: "demo", currency: "PLN" }],
    ["pl-paused", { code: "pl-paused", status: "paused", currency: "PLN" }],
  ]),
  countries: new Map([
    ["PL", { iso2: "PL", currency: "PLN", vatRateBp: 800, today: TODAY }],
    ["RO", { iso2: "RO", currency: "RON", vatRateBp: null, today: TODAY }],
  ]),
  slugs: new Map([
    [
      "en",
      new Map([
        ["red-roses-041", "FO-BQ-041"],
        ["taken-slug", "FO-BQ-012"],
      ]),
    ],
  ]),
  floristTerms: [],
  rates: { base: "EUR", asOf: TODAY, ratePpm: { PLN: 4_300_000 } },
  production: true,
};

const ADMIN: ImportActor = {
  mayPrice: true,
  maySupplier: true,
  locales: ["en", "en-gb", "de", "pl"],
};

const HEADER =
  "sku,florist,size,size_default,florist_price,florist_currency,country,price,currency,name_en,slug_en,description_en";

function plan(
  lines: readonly string[],
  actor: ImportActor = ADMIN,
  header = HEADER,
): PlanRow[] {
  const parsed = parseImportFile(
    new TextEncoder().encode(`${header}\n${lines.join("\n")}\n`),
    "csv",
  );
  if (!parsed.ok) throw new Error(`refused: ${parsed.refusal.code}`);
  return planImport(parsed.parsed, SNAPSHOT, actor).rows;
}

function rules(row: PlanRow | undefined): string[] {
  return (row?.issues ?? []).map((issue) => issue.rule);
}

const NEW = `FO-BQ-047,pl-lipa,stems_15,yes,149.00,PLN,PL,,PLN,Red roses,,${DESCRIPTION}`;
const NEW_DETAILS_HEADER = `${HEADER},product_type,primary_flower,colour_primary,style,price_tier,substitution_class,vase,freshness_days,partner_only`;
const NEW_DETAILS = ",bouquet,roses,red,classic,classic,main_flower,no,7,no";

describe("outcomes (T-44)", () => {
  it("one outcome per row: create, update, skip, error", () => {
    const rows = plan(
      [
        NEW + NEW_DETAILS,
        "FO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,",
        "FO-BQ-041,pl-lipa,stems_9,,,,,,,,,",
        "FO-BQ-001,pl-lipa,stems_15,,,,PL,279.00,PLN,,,",
      ],
      ADMIN,
      NEW_DETAILS_HEADER,
    );
    expect(rows.map((row) => row.outcome)).toEqual([
      "create",
      "update",
      "skip",
      "error",
    ]);
    expect(rules(rows[3])).toEqual(["import.seed_sku"]);
  });

  it("a create row with no price takes the suggested price, marked suggested", () => {
    const [row] = plan([NEW + NEW_DETAILS], ADMIN, NEW_DETAILS_HEADER);
    expect(row?.price).toMatchObject({
      newMinor: suggestedPrice(14900, "PLN", 800),
      suggested: true,
      oldMinor: null,
    });
    expect(row?.price?.newMinor).toBe(26900);
  });

  it("a create row missing a required column is an error naming it", () => {
    const [row] = plan([NEW]);
    expect(row?.outcome).toBe("error");
    expect(row?.issues).toContainEqual({
      rule: "import.required",
      column: "product_type",
      severity: "hard",
    });
  });
});

describe("money cells (AC-44, T-46)", () => {
  const priced = (text: string): PlanRow | undefined =>
    plan([`FO-BQ-046,pl-lipa,stems_15,,,,PL,"${text}",PLN,,,`])[0];

  it("12,50 and 12.50 are the same integer; 1.250,00 is a row error", () => {
    // Below the payout: the plan still reads both decimal styles as 1250.
    expect(priced("12,50")?.issues).toContainEqual({
      rule: "price.below_payout",
      column: "price",
      severity: "hard",
    });
    expect(priced("12.50")?.issues).toContainEqual({
      rule: "price.below_payout",
      column: "price",
      severity: "hard",
    });
    expect(rules(priced("1.250,00"))).toEqual(["price.integer_minor"]);
    expect(rules(priced("229.001"))).toEqual(["price.integer_minor"]);
    expect(rules(priced("1 229"))).toEqual(["price.integer_minor"]);
    expect(rules(priced("2.29e2"))).toEqual(["price.integer_minor"]);
  });

  it("229,00 PLN on a draft is 22900; zero is integer_minor; a negative is formula_lead", () => {
    expect(priced("299,00")?.price?.newMinor).toBe(29900);
    expect(rules(priced("0"))).toEqual(["price.integer_minor"]);
    expect(rules(priced("-5"))).toEqual(["copy.formula_lead"]);
  });

  it("a currency other than the country's and a florist currency other than the payout's", () => {
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,,,PL,299.00,EUR,,,"])[0]),
    ).toEqual(["price.currency"]);
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,149.00,EUR,,,,,,"])[0]),
    ).toEqual(["price.currency"]);
  });

  it("66 % share warns, net at the payout refuses, one minor unit above passes the hard rule", () => {
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,,,PL,239.00,PLN,,,"])[0]),
    ).toEqual(["price.share_over_65"]);
    // 160.92 PLN gross at 8 % VAT is 149.00 net: equal to the payout.
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,,,PL,160.92,PLN,,,"])[0]),
    ).toContain("price.below_payout");
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,,,PL,160.93,PLN,,,"])[0]),
    ).not.toContain("price.below_payout");
  });

  it("a same-day second change on an active product is an error; on a draft it is not", () => {
    expect(
      rules(plan(["FO-BQ-042,pl-lipa,stems_15,,,,PL,279.00,PLN,,,"])[0]),
    ).toEqual(["price.same_day"]);
    expect(
      rules(plan(["FO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,"])[0]),
    ).toEqual([]);
  });

  it("beyond 30 % on an active product warns; 29 % does not; on a draft it is a flag only", () => {
    const over = plan(["FO-BQ-041,pl-lipa,stems_15,,,,PL,359.00,PLN,,,"])[0];
    expect(rules(over)).toEqual(["price.change_over_30"]);
    expect(over?.price?.changeBp).toBe(3346);
    expect(
      rules(plan(["FO-BQ-041,pl-lipa,stems_15,,,,PL,349.00,PLN,,,"])[0]),
    ).toEqual([]);
    const draft = new Map(SNAPSHOT.products);
    draft.set(
      "FO-BQ-041",
      product("FO-BQ-041", { firstActive: false, exposed: false }),
    );
    const parsed = parseImportFile(
      new TextEncoder().encode(
        `${HEADER}\nFO-BQ-041,pl-lipa,stems_15,,,,PL,359.00,PLN,,,\n`,
      ),
      "csv",
    );
    if (!parsed.ok) throw new Error("refused");
    const [row] = planImport(
      parsed.parsed,
      { ...SNAPSHOT, products: draft },
      ADMIN,
    ).rows;
    expect(rules(row)).toEqual([]);
    expect(row?.price?.flagged).toBe(true);
  });

  it("a blank price on a priced size leaves it unchanged; on an unpriced size it is suggested", () => {
    // An open price that is not the suggested one: a blank cell must leave it, not suggest.
    const products = new Map(SNAPSHOT.products);
    products.set(
      "FO-BQ-041",
      product("FO-BQ-041", {
        prices: [
          {
            iso2: "PL",
            tierKey: "stems_15",
            retailMinor: 29900,
            activeFrom: "2026-11-01",
            lowestMinor: 29900,
          },
        ],
      }),
    );
    const parsed = parseImportFile(
      new TextEncoder().encode(
        `${HEADER}\nFO-BQ-041,pl-lipa,stems_15,,,,PL,,PLN,,,\n`,
      ),
      "csv",
    );
    if (!parsed.ok) throw new Error("refused");
    const [priced] = planImport(
      parsed.parsed,
      { ...SNAPSHOT, products },
      ADMIN,
    ).rows;
    expect(priced?.price).toBeNull();
    expect(priced?.outcome).toBe("skip");
    const unpriced = plan([
      "FO-BQ-041,pl-lipa,stems_9,,99.00,PLN,PL,,PLN,,,",
    ])[0];
    expect(unpriced?.price).toMatchObject({
      suggested: true,
      newMinor: suggestedPrice(9900, "PLN", 800),
    });
    const noPayout = plan(["FO-BQ-041,pl-lipa,stems_9,,,,PL,,PLN,,,"])[0];
    expect(rules(noPayout)).toEqual(["price.no_suggestion"]);
  });

  it("a country without a VAT rate makes its price rows errors", () => {
    expect(
      rules(plan(["FO-BQ-046,pl-lipa,stems_15,,,,RO,299.00,RON,,,"])[0]),
    ).toEqual(["price.no_vat_rate"]);
  });

  it("ImportRowSchema has no net-of-VAT and no buyer-country key", () => {
    const keys = Object.keys(ImportRowSchema.shape);
    expect(keys.filter((key) => /net|vat|buyer/u.test(key))).toEqual([]);
  });
});

describe("within-file conflicts mark every row involved (AC-42)", () => {
  it("two rows for one (SKU, size, country)", () => {
    const rows = plan([
      "FO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,",
      "FO-BQ-041,pl-lipa,stems_15,,,,PL,289.00,PLN,,,",
    ]);
    expect(
      rows.map((row) => rules(row).includes("import.duplicate_row")),
    ).toEqual([true, true]);
  });

  it("a product-level value differing between rows of one SKU", () => {
    const rows = plan([
      "FO-BQ-041,pl-lipa,stems_15,,,,,,,,,",
      "FO-BQ-041,pl-demo,stems_9,,,,,,,,,",
    ]);
    expect(
      rows.map((row) => rules(row).includes("import.level_mismatch")),
    ).toEqual([true, true]);
  });

  it("two default sizes for one SKU", () => {
    const rows = plan([
      "FO-BQ-041,pl-lipa,stems_9,yes,,,,,,,,",
      "FO-BQ-041,pl-lipa,stems_15,yes,,,,,,,,",
    ]);
    expect(rows.map((row) => rules(row).includes("tier.default_one"))).toEqual([
      true,
      true,
    ]);
  });

  it("one slug for two SKUs in a locale, and a slug taken in the database", () => {
    const rows = plan(
      [
        `FO-BQ-047,pl-lipa,stems_15,yes,149.00,PLN,,,,Red roses,same-slug,${DESCRIPTION}${NEW_DETAILS}`,
        `FO-BQ-048,pl-lipa,stems_15,yes,149.00,PLN,,,,Red roses,same-slug,${DESCRIPTION}${NEW_DETAILS}`,
      ],
      ADMIN,
      NEW_DETAILS_HEADER,
    );
    expect(rows.map(rules)).toEqual([["slug.unique"], ["slug.unique"]]);
    const taken = plan(
      [
        `FO-BQ-047,pl-lipa,stems_15,yes,149.00,PLN,,,,Red roses,taken-slug,${DESCRIPTION}${NEW_DETAILS}`,
      ],
      ADMIN,
      NEW_DETAILS_HEADER,
    );
    expect(rules(taken[0])).toEqual(["slug.unique"]);
  });
});

describe("florists, permissions, locales (AC-45, AC-47 preview half)", () => {
  it("an unknown florist, a demo florist in production, a paused florist", () => {
    expect(rules(plan(["FO-BQ-041,pl-nobody,stems_15,,,,,,,,,"])[0])).toEqual([
      "import.unknown_florist",
    ]);
    expect(rules(plan(["FO-BQ-041,pl-demo,stems_15,,,,,,,,,"])[0])).toEqual([
      "import.unknown_florist",
    ]);
    expect(rules(plan(["FO-BQ-041,pl-paused,stems_15,,,,,,,,,"])[0])).toEqual([
      "import.florist_inactive",
    ]);
  });

  it("a price row without price.edit and a florist price without catalogue.supplier", () => {
    const content: ImportActor = {
      mayPrice: false,
      maySupplier: false,
      locales: ["en"],
    };
    expect(
      rules(
        plan(["FO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,"], content)[0],
      ),
    ).toEqual(["import.permission"]);
    expect(
      rules(plan(["FO-BQ-041,pl-lipa,stems_15,,159.00,PLN,,,,,,"], content)[0]),
    ).toEqual(["import.permission"]);
  });

  it("a copy column outside the uploader's locales", () => {
    const enOnly: ImportActor = { ...ADMIN, locales: ["en", "en-gb"] };
    const [row] = plan(
      ["FO-BQ-041,pl-lipa,stems_15,,,,,,,,,,Bukiet róż"],
      enOnly,
      `${HEADER},name_pl`,
    );
    expect(row?.issues).toEqual([
      {
        rule: "copy.locale_not_granted",
        column: "name_pl",
        severity: "hard",
        locale: "pl",
      },
    ]);
  });
});

describe("copy and slugs (AC-42, AC-46, T-48)", () => {
  it("Bukiet róż folds to bukiet-roz exactly; ü and ß follow the slug rule's own fold", () => {
    expect(asciiFoldSlug("Bukiet róż")).toBe("bukiet-roz");
    const [row] = plan(
      [
        `FO-BQ-047,pl-lipa,stems_15,yes,149.00,PLN,,,,Red roses,,${DESCRIPTION}${NEW_DETAILS},Bukiet róż`,
      ],
      ADMIN,
      `${NEW_DETAILS_HEADER},name_pl`,
    );
    expect(row?.derivedSlugs).toEqual([
      { locale: "en", slug: "red-roses" },
      { locale: "pl", slug: "bukiet-roz" },
    ]);
    expect(asciiFoldSlug("Grüße aus Köln")).toMatch(/^[a-z0-9-]+$/u);
  });

  it("a malformed typed slug is slug.shape, never suffixed", () => {
    const [row] = plan(
      [
        `FO-BQ-047,pl-lipa,stems_15,yes,149.00,PLN,,,,Red roses,Bad Slug,${DESCRIPTION}${NEW_DETAILS}`,
      ],
      ADMIN,
      NEW_DETAILS_HEADER,
    );
    expect(rules(row)).toEqual(["slug.shape"]);
  });

  it("a slug change on an exposed product is locked", () => {
    expect(
      rules(plan(["FO-BQ-041,pl-lipa,stems_15,,,,,,,,new-slug,"])[0]),
    ).toContain("copy.slug_locked");
  });

  it("changing approved English text is a copy.reopens_approved warning naming en", () => {
    const [row] = plan([
      `FO-BQ-041,pl-lipa,stems_15,,,,,,,,,${DESCRIPTION} today`,
    ]);
    expect(row?.outcome).toBe("update");
    expect(row?.issues).toEqual([
      {
        rule: "copy.reopens_approved",
        column: "description_en",
        severity: "soft",
        locale: "en",
      },
    ]);
  });

  it("copy rules come from the shared validators with their ids", () => {
    const [row] = plan([
      "FO-BQ-041,pl-lipa,stems_15,,,,,,,Roses from www.example.com,,",
    ]);
    expect(rules(row)).toContain("copy.contact");
  });
});

describe("the florist export (AC-40, T-42)", () => {
  it("uploading the export unchanged previews every row as skip", () => {
    const exported = floristExportRows(SNAPSHOT, "pl-lipa", ADMIN.locales);
    expect(
      exported.map(
        (row) =>
          `${row["sku"] ?? ""}/${row["size"] ?? ""}/${row["country"] ?? ""}`,
      ),
    ).toEqual(["FO-BQ-041/stems_15/PL", "FO-BQ-042/stems_15/PL"]);
    for (const format of ["csv", "xlsx"] as const) {
      const bytes = buildImportFile({
        format,
        rows: exported,
        instructions: [],
      });
      const parsed = parseImportFile(bytes, format);
      if (!parsed.ok) throw new Error(parsed.refusal.code);
      const result = planImport(parsed.parsed, SNAPSHOT, ADMIN);
      expect(result.rows.map((row) => row.outcome)).toEqual(["skip", "skip"]);
    }
  });

  it("the plan hash is stable and moves with the data", () => {
    const parsed = parseImportFile(
      new TextEncoder().encode(
        `${HEADER}\nFO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,\n`,
      ),
      "csv",
    );
    if (!parsed.ok) throw new Error("refused");
    const first = planImport(parsed.parsed, SNAPSHOT, ADMIN);
    expect(planImport(parsed.parsed, SNAPSHOT, ADMIN).hash).toBe(first.hash);
    const moved = new Map(SNAPSHOT.products);
    moved.set(
      "FO-BQ-041",
      product("FO-BQ-041", {
        prices: [
          {
            iso2: "PL",
            tierKey: "stems_15",
            retailMinor: 27900,
            activeFrom: "2026-11-01",
            lowestMinor: 26900,
          },
        ],
      }),
    );
    expect(
      planImport(parsed.parsed, { ...SNAPSHOT, products: moved }, ADMIN).hash,
    ).not.toBe(first.hash);
  });
});

describe("export escaping (AC-40, T-42)", () => {
  it.each(["=1+1", "+48", "-5", "@SUM", "\tx", "\rx"])(
    "%j is exported with a leading '",
    (value) => {
      expect(escapeExportCell(value)).toBe(`'${value}`);
    },
  );

  it("plain values are untouched, and the CSV export carries the prefix", () => {
    expect(escapeExportCell("Red roses")).toBe("Red roses");
    const text = new TextDecoder().decode(
      buildImportFile({
        format: "csv",
        rows: [{ name_en: "=HYPERLINK(1)" }],
        instructions: [],
      }),
    );
    expect(text).toContain("'=HYPERLINK(1)");
  });
});

/* -------------------------------------------------------------------------- */
/* TASK-320: the writes Apply makes, and the photo step's match                */
/* -------------------------------------------------------------------------- */

function parsed(lines: readonly string[], header = HEADER) {
  const result = parseImportFile(
    new TextEncoder().encode(`${header}\n${lines.join("\n")}\n`),
    "csv",
  );
  if (!result.ok) throw new Error(`refused: ${result.refusal.code}`);
  return result.parsed;
}

function writes(lines: readonly string[], header = HEADER) {
  return planImportWrites(parsed(lines, header), SNAPSHOT, ADMIN).writes;
}

describe("Apply's writes (T-45, T-46, T-47)", () => {
  it("a price-only update writes one supersede and nothing else", () => {
    expect(writes(["FO-BQ-041,pl-lipa,stems_15,,,,PL,279.00,PLN,,,"])).toEqual([
      {
        sku: "FO-BQ-041",
        lines: [2],
        create: false,
        firstActive: true,
        florist: "pl-lipa",
        details: null,
        tiers: null,
        tierRules: [],
        payouts: [],
        copy: [],
        prices: [
          {
            line: 2,
            iso2: "PL",
            tierKey: "stems_15",
            amountMinor: 27900,
            currency: "PLN",
            rules: [],
          },
        ],
      },
    ]);
  });

  it("a new bouquet writes its details, its size, its florist's price, its copy and the suggested price", () => {
    const [write] = writes([NEW + NEW_DETAILS], NEW_DETAILS_HEADER);
    expect(write?.create).toBe(true);
    expect(write?.details).toMatchObject({ vase: "no", freshness_days: "7" });
    expect(write?.tiers).toEqual([
      { tierKey: "stems_15", stems: null, sort: 0, isDefault: true },
    ]);
    expect(write?.payouts).toEqual([
      { line: 2, tierKey: "stems_15", amountMinor: 14900, currency: "PLN" },
    ]);
    expect(write?.copy.map((text) => [text.locale, text.slug])).toEqual([
      ["en", "red-roses"],
    ]);
    expect(write?.prices.map((price) => price.amountMinor)).toEqual([
      suggestedPrice(14900, "PLN", 800),
    ]);
  });

  it("a blank cell never clears: an update of one detail carries every other from the database", () => {
    const [write] = writes(
      ["FO-BQ-041,pl-lipa,stems_15,,,,,,,,,,yes"],
      `${HEADER},vase`,
    );
    expect(write?.details).toEqual({ ...DETAILS, vase: "yes" });
    expect(write?.copy).toEqual([]);
    expect(write?.prices).toEqual([]);
  });

  it("an unchanged row writes nothing", () => {
    expect(writes(["FO-BQ-041,pl-lipa,stems_15,,,,PL,269.00,PLN,,,"])).toEqual([
      expect.objectContaining({
        details: null,
        tiers: null,
        payouts: [],
        copy: [],
        prices: [],
      }),
    ]);
  });

  it("a soft rule's id travels with the write it covers, so its reason lands on that audit row", () => {
    const [write] = writes(["FO-BQ-041,pl-lipa,stems_15,,,,PL,359.00,PLN,,,"]);
    expect(write?.prices.map((price) => price.rules)).toEqual([
      ["price.change_over_30"],
    ]);
  });
});

describe("the photo step's match (T-50)", () => {
  const file = parsed(
    [
      "FO-BQ-047,pl-lipa,stems_15,,,,,,,,,,Róża.jpg,Red roses",
      "FO-BQ-047,pl-lipa,stems_9,,,,,,,,,,Róża.jpg,",
      "FO-BQ-048,pl-lipa,stems_15,,,,,,,,,,shared.jpg,",
      "FO-BQ-049,pl-lipa,stems_15,,,,,,,,,,shared.jpg,",
    ],
    `${HEADER},primary_photo,primary_alt_en`,
  );

  it("matches by name after NFC and lower-casing, with the row's florist and alt text", () => {
    expect(matchImportPhoto(file, "RO\u0301Z\u0307A.JPG")).toEqual({
      kind: "matched",
      sku: "FO-BQ-047",
      florist: "pl-lipa",
      alts: { en: "Red roses" },
    });
  });

  it("refuses a name no row carries, and one carried by two bouquets", () => {
    expect(matchImportPhoto(file, "IMG_2041.jpg")).toEqual({
      kind: "unmatched",
    });
    expect(matchImportPhoto(file, "Shared.JPG")).toEqual({
      kind: "ambiguous",
      skus: ["FO-BQ-048", "FO-BQ-049"],
    });
    expect(matchImportPhoto(file, "  ")).toEqual({ kind: "unmatched" });
  });
});
