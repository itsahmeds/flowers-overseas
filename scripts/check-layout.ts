/**
 * Layout manifest for `plan/01-architecture.md` §5 (spec 001 AC-3 / T-03).
 *
 * `checkLayout(root)` reports paths the manifest requires but the tree lacks, and top-level
 * directories under `src/modules/` that the manifest does not know. Run directly with
 * `pnpm check-layout` (Node ≥ 24 strips types natively) or import from the unit test.
 * A spec that adds a module must add it here and to `docs/architecture.md` (TASK-012); the same
 * applies to a file added under `src/config/` (`CONFIG_FILES`, TASK-033).
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MODULES = [
  "catalog",
  "geo",
  "orders",
  "payments",
  "partners",
  "customers",
  "notifications",
  "seo",
  "i18n",
  "analytics",
  "admin",
  // spec 004 §2 / §13 Q9 (TASK-045): the design system. A documented addition to `plan/01` §5's
  // domain-shaped module list, because `app/` must stay routes-only while the header and footer
  // are rendered by every route group. Registered here and in `docs/architecture.md` §3 in the
  // same PR, as the rule above requires.
  "ui",
  // spec 047 §5.2 (TASK-445): admin-made discount codes. `plan/01` §5 names no module for
  // promotions; registered in `docs/architecture.md` §3 by TASK-445 and here by TASK-522.
  "discounts",
  // spec 010 §5.2 (TASK-200): the checkout. It orchestrates `catalog`, `geo`, `customers` and
  // `orders` through their barrels and owns the one decision of whether a checkout is closed, a
  // demo, a test or live (`checkoutMode()`); registered here and in `docs/architecture.md` §3 in
  // the same PR, as the rule above requires.
  "checkout",
  // spec 041 §13 Q7 (TASK-182): the trust and legal pages' content, its existence predicate and
  // its view model. A recorded `plan/01` §5 deviation: no listed module owns company and legal
  // content; registered here and in `docs/architecture.md` §3 in the same PR.
  "content",
  // spec 045 §5.2 (TASK-400, TASK-401): site search, `plan/01` §2's "search row". Its text core,
  // its in-process index and its engine belong to no listed module (it reads the catalogue, geo
  // and i18n through their barrels); registered here and in `docs/architecture.md` §3 in the same
  // PR, as the rule above requires.
  "search",
  // spec 022a §2, §5.2 (TASK-368): reviews. Invitations, the form's commands, moderation and the
  // florist rating belong to no listed module (`plan/01` §5 names none for reviews); registered
  // here and in `docs/architecture.md` §3 in the same PR, as the rule above requires.
  "reviews",
  // spec 025 §2, §5.2 (TASK-488, TASK-489): founder alerts. The registry, `raiseAlert`, dispatch,
  // escalation, the monitors and the daily summary belong to no listed module (`plan/01` §5 names
  // none for operations); registered here and in `docs/architecture.md` §3 in the same PR, as the
  // rule above requires.
  "ops",
  // spec 021 §5.2 (TASK-493): fraud pre-checks, the risk score, the review queue and the
  // chargeback evidence pack. `plan/01` §5 names no module for fraud (it sits between `payments`
  // and `orders`); registered here and in `docs/architecture.md` §3 in the same PR, as the rule
  // above requires.
  "risk",
  // spec 018 §5.2 (TASK-341, TASK-342): invoice and credit-note issuing, numbering, VAT per rate
  // and the PDF. `plan/01` §5 names no module for invoicing; registered here and in
  // `docs/architecture.md` §3 by TASK-522.
  "invoices",
  // spec 049 §5.2 (TASK-481): monthly flowers, prepaid plans whose deliveries become ordinary
  // orders. `plan/01` §5 names no module for subscriptions (it sits on `orders` and `payments`);
  // registered here and in `docs/architecture.md` §3 in the same PR, as the rule above requires.
  "subscriptions",
  // spec 048 §5.2 (TASK-479, TASK-480): business gifting, the enquiry form, its write, the founder
  // alert and the admin reads. `plan/01` §5 names no module for business enquiries; registered here
  // and in `docs/architecture.md` §3 by TASK-528.
  "business",
  // spec 050 §5.2 (TASK-484, TASK-485): referrals, the codes, the store credit ledger, the friend's
  // offer and credit at checkout. `plan/01` §5 names no module for referrals (it sits beside
  // `discounts` and `customers`); registered here and in `docs/architecture.md` §3 by TASK-528.
  "referrals",
] as const;

export const REQUIRED_DIRS = [
  "src/app",
  "src/modules",
  "src/lib",
  "src/jobs",
  "src/emails",
  "src/config",
  "tests/unit",
  "tests/integration",
  "tests/e2e",
  "tests/contract",
  "tests/visual",
  "tests/fixtures",
  // spec 002 §13 Q2 option A (ADR-0015, TASK-014): the data layer lives at the repository root
  // under `db/`, not in a vendor's directory. `db/migrations/` holds `NNNN_name.sql` with its
  // hand-written `NNNN_name.down.sql`; `db/schema/` holds the Drizzle table definitions that
  // `drizzle.config.ts` generates from and `pnpm db:check` compares against. `supabase/` is gone:
  // nothing in the stack is Supabase any more, and a directory named after a dead dependency is
  // a direction sign pointing at a wall.
  "db/migrations",
  "db/schema",
  "seed",
  // spec 006 §2.2 (TASK-072): the seed dataset and the schemas it parses under. `seed/schema/`
  // holds every `Seed*Schema` and every `to*Row()` projection onto spec 002 §5.1's columns;
  // `seed/data/` is the versioned, zod-validated dataset spec 002's importer reads (spec 002
  // §14 A1 (d)). Both are required, not optional: without them there is no catalogue to seed.
  "seed/schema",
  "seed/data",
  "messages",
  "scripts",
] as const;

/**
 * Config modules that other specs read rather than restate (spec 003 §5.2, TASK-033). They are
 * required files, not optional data: `toLocaleRow()`/`toCurrencyRow()` are how spec 002's seed
 * gets the locale and currency sets, and the address formats are how a new destination country
 * becomes data. `docs/architecture.md` §2 lists the same set (`tests/unit/architecture-doc.test.ts`).
 */
export const CONFIG_FILES = [
  "src/config/locales.ts",
  // The authored locale rows as plain constants, imported by `locales.ts` (which validates them)
  // and by the 500 document's copy path (which must reach no zod) — TASK-046.
  "src/config/locales.data.ts",
  "src/config/currencies.ts",
  "src/config/address-formats.ts",
  // The cookie register: every cookie and storage key the app sets or intends to set, with its
  // category, lifetime and purpose message key. The settings panel, spec 007's cookie policy,
  // `docs/compliance/cookie-register.md`'s generated table and AC-22's session check all read it
  // — TASK-050.
  "src/config/cookies.ts",
  // The Phase 0 data registries of spec 004 §2/§5.1 (TASK-047): the destination list with its
  // `toCountryRow()` projection, the header/footer link registry behind `isPublished()`, and the
  // company identity behind `registered`.
  "src/config/countries.ts",
  "src/config/site-links.ts",
  // The occasion registry of spec 004 §13's resolution note (TASK-053): the six homepage tiles
  // with their per-locale slugs behind `published: false` (spec 008 publishes the pages), and the
  // destination's dated occasions with the order-by cutoffs the "Coming up in Poland" strip
  // prints.
  "src/config/occasions.ts",
  // The mega menu's shape (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383): which taxonomy
  // keys each panel reads, in which order, and its label keys. It replaced the category row.
  "src/config/mega-menu.ts",
  // The five SKUs the "Most sent this week" row shows until real orders rank it (TASK-054). It
  // holds references and no product knowledge: spec 004 §3 ships nothing that knows what a
  // product is, so the names are read from the committed catalogue and emptying the array hides
  // the row with no code change.
  "src/config/trending.ts",
  "src/config/company.ts",
  // The trading name as an import-free constant, imported by `company.ts` (which validates the
  // identity around it) and by the two 500 boundaries, which print the wordmark and may reach
  // neither zod nor the registry — the same trade `locales.data.ts` makes (TASK-055).
  "src/config/company.data.ts",
  // The payment methods the colophon may name, each with `available: false` until spec 013/014
  // configures a processor — spec 004 §8's third-party-trademark and live-method rule as data
  // (TASK-049).
  "src/config/payment-methods.ts",
  // The authored catalogue dataset of spec 005 §2 / §13 Q9 (TASK-061): the single source of the
  // Phase 0 products, tiers, categories, occasions and add-ons, with `projections.ts` projecting
  // each onto spec 002 §5.1's row shapes so the seed (spec 002) and the importer (spec 006) read
  // it rather than restating 84 products (ADR-0017), plus the price half TASK-062 authored:
  // `prices.data.ts` (the per-destination bands, ladders, VAT rates, surcharges and add-on
  // prices, expanded into `country_price`/`addon_country_price` rows) and `fx.data.ts` (one dated
  // ECB euro-reference snapshot). `pnpm catalogue:check` is the gate over all of them.
  "src/config/catalogue/schemas.ts",
  "src/config/catalogue/projections.ts",
  "src/config/catalogue/products.data.ts",
  "src/config/catalogue/tiers.data.ts",
  "src/config/catalogue/categories.data.ts",
  "src/config/catalogue/occasions.data.ts",
  "src/config/catalogue/addons.data.ts",
  "src/config/catalogue/prices.data.ts",
  "src/config/catalogue/fx.data.ts",
] as const;

export const REQUIRED_FILES = [
  ...MODULES.map((m) => `src/modules/${m}/index.ts`),
  ...CONFIG_FILES,
];

export interface LayoutReport {
  missing: string[];
  extraModules: string[];
}

function isDir(p: string): boolean {
  return existsSync(p) && statSync(p).isDirectory();
}

function isFile(p: string): boolean {
  return existsSync(p) && statSync(p).isFile();
}

export function checkLayout(root: string): LayoutReport {
  const missing: string[] = [];
  for (const dir of REQUIRED_DIRS) {
    if (!isDir(join(root, dir))) missing.push(`${dir}/`);
  }
  for (const file of REQUIRED_FILES) {
    if (!isFile(join(root, file))) missing.push(file);
  }

  const modulesDir = join(root, "src/modules");
  const known: ReadonlySet<string> = new Set(MODULES);
  const extraModules = isDir(modulesDir)
    ? readdirSync(modulesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !known.has(entry.name))
        .map((entry) => `src/modules/${entry.name}/`)
    : [];

  return { missing, extraModules };
}

export function formatReport(report: LayoutReport): string {
  const lines: string[] = [];
  for (const m of report.missing) lines.push(`missing: ${m}`);
  for (const e of report.extraModules)
    lines.push(
      `unknown module (add to scripts/check-layout.ts manifest): ${e}`,
    );
  return lines.join("\n");
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const root = resolve(process.argv[2] ?? process.cwd());
  const report = checkLayout(root);
  const problems = report.missing.length + report.extraModules.length;
  if (problems > 0) {
    process.stderr.write(`${formatReport(report)}\n`);
    process.exit(1);
  }
  process.stdout.write(
    `layout ok: ${String(REQUIRED_DIRS.length)} dirs, ${String(MODULES.length)} module barrels, ${String(CONFIG_FILES.length)} config modules\n`,
  );
}
