/**
 * **T-30 / AC-29** (spec 009 §9 L299, §10 L334, §5.1, §8, §12 item 13; TASK-133): the product
 * page's documents are current.
 *
 *  - `docs/runbooks/delivery-calendar.md` exists, is indexed, and the numbers, reasons and states
 *    it states are the code's own (the horizon, the cache windows, the reason keys, the three
 *    states, Poland's operations block);
 *  - `docs/architecture.md` §2 names the product route files and §3 the module surfaces, and every
 *    path it names exists;
 *  - `docs/compliance/ropa.md` records the "no new processing" note;
 *  - spec 005 §14, spec 006 §14 and spec 007 §14 record the three amendment requests of spec 009
 *    §5.1, and what each record names exists (the product slug kind, the rule ids in
 *    `seed/check.ts`, the island file).
 *
 * `pnpm codebase:map --check`, `pnpm i18n:check`, `pnpm specs:index --check` and
 * `pnpm check:no-db` are run as their own gates (CI's spine), not re-run from here; the build
 * with `DATABASE_URL` unset is CI's `build` job.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { countryConfig } from "../../src/config/countries.ts";
import {
  LIVE_PRODUCT_REVALIDATE_SECONDS,
  PRODUCT_REVALIDATE_SECONDS,
} from "../../src/lib/cache.ts";
import { resolveSlug, slugFor } from "../../src/modules/catalog";
import {
  DELIVERY_WINDOW_DAYS,
  NEXT_AVAILABLE_HORIZON_DAYS,
  PICKER_NOTICE_KEYS,
  deliveryReasonKeys,
  pickerStates,
} from "../../src/modules/geo/delivery";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(ROOT, path), "utf8");

/** The text from `heading` up to the next heading of the same or a higher level. */
function section(text: string, heading: string): string {
  const start = text.indexOf(heading);
  expect(start, `missing heading: ${heading}`).toBeGreaterThan(-1);
  const level = (/^#+/u.exec(heading)?.[0] ?? "##").length;
  const rest = text.slice(start + heading.length);
  const end = rest.search(new RegExp(`\\n#{1,${String(level)}} `, "u"));
  return text.slice(
    start,
    end === -1 ? undefined : start + heading.length + end,
  );
}

/** A bold `**A…` amendment record, up to the next record or the end of the section. */
function record(amendments: string, opening: string): string {
  const start = amendments.indexOf(opening);
  expect(start, `missing record: ${opening}`).toBeGreaterThan(-1);
  const next = amendments
    .slice(start + opening.length)
    .search(/\n\*\*A|\n- \*\*A/u);
  return amendments.slice(
    start,
    next === -1 ? undefined : start + opening.length + next,
  );
}

describe("T-30 / AC-29: docs/runbooks/delivery-calendar.md", () => {
  const runbook = read("docs/runbooks/delivery-calendar.md");

  it("is listed in the runbook index", () => {
    expect(read("docs/runbooks/README.md")).toContain(
      "| [delivery-calendar](delivery-calendar.md) |",
    );
  });

  it("has the sections an operator needs, in order", () => {
    const headings = runbook
      .split("\n")
      .filter((line) => line.startsWith("## "));
    expect(headings).toEqual([
      "## 1. The three picker states",
      "## 2. Turning a country's calendar on",
      "## 3. Public holidays and the coverage runway",
      "## 4. Cutoffs, zones and the clock change",
      "## 5. Peak days, fees and fully booked dates",
      "## 6. What a cached page may say about time",
      "## 7. Owed before a country goes live",
      "## 8. Pitfalls",
      "## 9. Related",
    ]);
    const owed = section(runbook, "## 7. Owed before a country goes live");
    expect(owed).toContain("manual VoiceOver pass on the picker");
    expect(owed).toContain("`/seo-audit` run");
  });

  it("names the three states and the sentence of each, as the code decides them", () => {
    const states = section(runbook, "## 1. The three picker states");
    for (const state of pickerStates) {
      expect(states, state).toContain(`| \`${state}\` |`);
      expect(states, state).toContain(`\`${PICKER_NOTICE_KEYS[state]}\``);
    }
  });

  it("states Poland's operations block as the registry holds it", () => {
    const operations = countryConfig("PL").operations;
    expect(operations).toEqual({
      ianaZone: "Europe/Warsaw",
      sameDayCutoffLocal: "14:00",
      deliveryDays: [1, 2, 3, 4, 5, 6],
      sundayDelivery: "none",
    });
    expect(section(runbook, "## 1. The three picker states")).toContain(
      "(Europe/Warsaw, 14:00, Monday to Saturday, no Sunday)",
    );
  });

  it("states the horizon and the cache windows the code uses", () => {
    expect(NEXT_AVAILABLE_HORIZON_DAYS).toBe(366);
    expect(
      section(runbook, "## 3. Public holidays and the coverage runway"),
    ).toContain(
      `to **${String(NEXT_AVAILABLE_HORIZON_DAYS)}** days ahead (\`NEXT_AVAILABLE_HORIZON_DAYS\`)`,
    );
    expect(PRODUCT_REVALIDATE_SECONDS).toBe(3600);
    expect(LIVE_PRODUCT_REVALIDATE_SECONDS).toBe(300);
    const cached = section(
      runbook,
      "## 6. What a cached page may say about time",
    );
    expect(cached).toContain(
      `\`revalidate\` **${String(PRODUCT_REVALIDATE_SECONDS)}** s while the destination is not \`live\`, **${String(LIVE_PRODUCT_REVALIDATE_SECONDS)}** s`,
    );
    expect(DELIVERY_WINDOW_DAYS).toBe(14);
  });

  it("names every reason a date can be closed for, and no other", () => {
    const named = [
      ...runbook.matchAll(/`(delivery\.reason\.[a-zA-Z]+)`/gu),
    ].map(([, key]) => key);
    expect([...new Set(named)].sort()).toEqual([...deliveryReasonKeys].sort());
  });

  it("names the seed:check calendar rules, each a rule id in seed/check.ts", () => {
    const holidays = section(
      runbook,
      "## 3. Public holidays and the coverage runway",
    );
    const check = read("seed/check.ts");
    for (const rule of [
      "holiday-coverage",
      "holiday-name-key",
      "undatable-rule",
      "closed-on-holiday",
    ]) {
      expect(holidays, rule).toContain(`\`${rule}\``);
      expect(check, rule).toContain(`rule: "${rule}"`);
    }
  });

  it("every repository path it names exists", () => {
    const paths = [...runbook.matchAll(/`((?:src|seed|docs)\/[^`\s]+)`/gu)].map(
      ([, path]) => path ?? "",
    );
    expect(paths.length).toBeGreaterThanOrEqual(10);
    for (const path of paths) {
      expect(existsSync(resolve(ROOT, path)), path).toBe(true);
    }
  });
});

describe("T-30 / AC-29: docs/architecture.md lists the product route and module surfaces", () => {
  const architecture = read("docs/architecture.md");

  it("§2 names each product route file, and each exists", () => {
    const layout = section(architecture, "## 2. Repository layout");
    for (const route of [
      "src/app/[locale]/-product/[segment]/[child]/[grandchild]/page.tsx",
      "src/app/[locale]/%5Fquery/-product/[segment]/[child]/[grandchild]/page.tsx",
      "src/app/[locale]/product-route.tsx",
      "src/lib/product-rewrites.ts",
    ]) {
      expect(layout, route).toContain(`\`${route}\``);
      expect(existsSync(resolve(ROOT, route)), route).toBe(true);
    }
  });

  it("§3 names the module surfaces, and each file exists", () => {
    const product = section(architecture, "### The product page (spec 009)");
    for (const [dir, files] of [
      ["src/modules/catalog", ["product.ts", "productSchema.ts", "slugs.ts"]],
      [
        "src/modules/geo/delivery",
        [
          "calendar.ts",
          "state.ts",
          "zone.ts",
          "holidays.ts",
          "slots.ts",
          "schemas.ts",
        ],
      ],
      ["src/modules/seo", ["sitemap/products.ts"]],
    ] as const) {
      for (const file of files) {
        expect(product, file).toContain(`\`${file}\``);
        expect(existsSync(resolve(ROOT, dir, file)), `${dir}/${file}`).toBe(
          true,
        );
      }
    }
    for (const component of [
      "ProductPage",
      "Gallery",
      "TierSelector",
      "DeliveryDatePicker",
      "DateChip",
      "AddonPriceList",
      "PriceSummary",
    ]) {
      expect(product, component).toContain(`\`${component}\``);
      expect(
        existsSync(resolve(ROOT, `src/modules/ui/product/${component}.tsx`)),
      ).toBe(true);
    }
    expect(product).toContain("`DateAndTierEnhancer`");
    expect(
      existsSync(
        resolve(ROOT, "src/modules/ui/product/DateAndTierEnhancer.ts"),
      ),
    ).toBe(true);
    expect(product).toContain("`docs/runbooks/delivery-calendar.md`");
  });
});

describe("T-30 / AC-29: the RoPA records spec 009's absence of processing", () => {
  it("has the note, and it adds no row", () => {
    const note = read("docs/compliance/ropa.md")
      .split("\n")
      .find((line) => line.startsWith("**Spec 009 ("));
    expect(note).toBeDefined();
    expect(note).toContain("no new processing.**");
    expect(note).toContain("Spec 009 adds no row.");
  });
});

describe("T-30 / AC-29: spec 009 §5.1's three amendment requests are recorded", () => {
  it('spec 005 §14 A6 records kind "product", and a product slug round-trips', () => {
    const amendments = section(
      read("specs/005-catalogue-pricing-module.md"),
      "## 14. Amendments",
    );
    const a6 = record(amendments, '**A6 — `slugs.ts` gains `kind: "product"`');
    expect(a6).toContain("spec 009 §5.1's amendment request");
    const slug = slugFor("product", "FO-BQ-001", "de");
    expect(slug).toBe("amber-hour");
    expect(resolveSlug("de", "product", slug ?? "")).toBe("FO-BQ-001");
  });

  it("spec 006 §14 A13 records holidays.json and the calendar rules, each a rule id in seed/check.ts", () => {
    const amendments = section(
      read("specs/006-seed-catalogue-import-imagery-pipeline.md"),
      "## 14. Amendments",
    );
    const a13 = record(
      amendments,
      "**A13 — `seed/data/` gains `holidays.json`",
    );
    expect(a13).toContain("spec 009 §5.1 amendment request 2");
    expect(existsSync(resolve(ROOT, "seed/data/holidays.json"))).toBe(true);
    const check = read("seed/check.ts");
    for (const rule of [
      "holiday-coverage",
      "holiday-name-key",
      "undatable-rule",
      "product-slug-required",
    ]) {
      expect(a13, rule).toContain(`\`${rule}\``);
      expect(check, rule).toContain(`rule: "${rule}"`);
    }
  });

  it("spec 007 §14 A-009-Q5 records the island exception, and the island is the file it names", () => {
    const spec = read("specs/007-corridor-pages.md");
    const q5 = record(
      spec,
      "- **A-009-Q5: the one client island on the product page",
    );
    expect(q5).toContain("spec 009 §5.1 item 3");
    expect(q5).toContain("`DateAndTierEnhancer`");
    expect(q5).toContain("≤2 048 B Brotli, no network access of any kind");
    expect(
      existsSync(
        resolve(ROOT, "src/modules/ui/product/DateAndTierEnhancer.ts"),
      ),
    ).toBe(true);
  });
});
