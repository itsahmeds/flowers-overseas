/**
 * `pnpm check:no-db` (spec 003 AC-2 / T-02, TASK-033).
 *
 * Spec 003 is implementable while spec 002's provisioning is parked precisely because nothing it
 * adds touches Postgres (§1 "No database", §3 "Non-goals"). This script is the assertion behind
 * that claim: for the spec 003 file set it reports
 *
 *  1. any import of the database client, an ORM or a Postgres driver, and
 *  2. any read of `DATABASE_URL`.
 *
 * (2) is how AC-2's "`pnpm build` and `pnpm test` succeed with `DATABASE_URL` unset/placeholder"
 * clause is met **without weakening `src/lib/env.schema.ts`**, which still requires the key for
 * the application as a whole (the CI `build` job builds against `.env.example`): the modules this
 * spec adds never read it, so their behaviour cannot depend on it.
 *
 * `SCANNED_PATHS` is the explicit, extendable file set: a later spec-003 task that adds a
 * directory (or a spec that wants the same guarantee) adds it to this list and nothing else. An
 * entry may be a directory (walked recursively) or a single file, because spec 006's generator is
 * one file in a directory whose other halves — `seed/index.ts`, `seed/upload.ts` — will import the
 * database client on purpose once spec 002 unparks (spec 006 §2.6).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The scanned file set. Extend this, not the caller.
 *
 * `src/config` and `src/modules/i18n` are spec 003's (§5.2's file list). `src/modules/catalog` is
 * spec 005's (AC-2, TASK-060): the catalogue and pricing module is written against three provider
 * interfaces precisely so that it is readable, testable and demoable while spec 002's
 * provisioning is parked, and this is the assertion behind that claim. The dataset directory
 * `src/config/catalogue/**` (TASK-061) is covered by the `src/config` entry, which is recursive —
 * listing it again would report every hit in it twice.
 */
export const SCANNED_PATHS = [
  "src/config",
  "src/modules/i18n",
  "src/modules/catalog",
  // spec 006 AC-1 (TASK-072): the seed dataset's schemas and its deterministic projector. The
  // Phase-0 half of spec 006 (§2.2–§2.5) is buildable and testable with no database at all, and
  // this is the assertion behind that claim. The paths are named individually rather than as
  // `seed` because §2.6's `seed/index.ts` and `seed/upload.ts` are the importer and the uploader:
  // they *will* import the client the day Neon exists, and a blanket `seed` entry would either
  // fail then or be quietly widened. The whole-seam assertion over the files spec 006 adds is
  // AC-1 on TASK-081.
  "seed/schema",
  "seed/project.ts",
  // spec 006 AC-1 (TASK-073): the copy rules and the catalogue half of `pnpm i18n:draft`. Both
  // are pure functions of the dataset and the message catalogues.
  "seed/copy.ts",
  "seed/copy-draft.ts",
  // TASK-078: the variant CLI. It reads `seed/data/media.json`, the git-ignored originals and its
  // own manifest and nothing else — no database, no network, no clock — which is why
  // `pnpm media:variants --check` is a CI gate that needs no service (spec 006 AC-1, AC-14).
  "seed/media-variants.ts",
  // TASK-082: the ladder `seed/media-variants.ts` re-exports, moved out so the derive worker can
  // share it; the same no-database property, now asserted on the file that holds the code.
  "seed/derive.ts",
  // spec 006 AC-1 (TASK-075): the dataset gate, its byte budgets and its fixture-overlay tooling.
  // `pnpm seed:check` runs on every pull request with `DATABASE_URL` unset and must keep working
  // that way for as long as spec 002's provisioning is parked — and afterwards, because a gate
  // that needs a database is a gate that stops running.
  "seed/check.ts",
  "seed/check-cases.ts",
  // TASK-534: the stem-count rule `seed:check` runs, a pure function of the copy records.
  "seed/stem-counts.ts",
  "seed/budgets.ts",
  // spec 006 AC-1 (TASK-076): the differ and its targets. `pnpm seed:diff` must keep running with
  // no database for as long as spec 002's provisioning is parked — and afterwards, because the
  // snapshot target is the offline half of "one differ, two targets": `seed/target.ts`'s `dbTarget`
  // (TASK-083) will live beside `seed/index.ts`, which is deliberately outside this set.
  "seed/diff.ts",
  "seed/target.ts",
  // spec 006 AC-1, the whole-seam close (TASK-081): the two §2.2–§2.5 files the entries above
  // did not reach. The demo watermark and its pixel check (§2.5, TASK-080) and the prompt
  // records' generator for the remaining imagery (§2.4, §14 A7, TASK-144) read committed data and
  // `sharp` only. `seed/index.ts` (the importer), `seed/plan.ts` (spec 002's seed plan, which it
  // feeds) and `scripts/media-upload.ts` (§2.6, the bucket) stay outside the set by design;
  // `tests/unit/seed-no-db-seam.test.ts` names every spec 006 file and fails one that is in
  // neither list.
  "seed/watermark.ts",
  "scripts/imagery-prompts-remaining.ts",
  // spec 004 AC-2 (TASK-056): **the whole of `src/modules/ui`**, which is the rest of what spec
  // 004 added — tokens, primitives, icons, fonts, chrome, the home sections, the consent sheet and
  // the notice shell. TASK-079 could only name `media/` because the module was still being
  // written; AC-2 asks for "every file this spec adds", and the last task of the spec is where
  // that becomes checkable. `src/modules/ui/media` is no longer listed separately: this entry is
  // recursive and listing it twice would report every hit in it twice.
  "src/modules/ui",
  // spec 011 task 1 (TASK-210): the florists' public pages and the inbox's presentational half
  // ship with no database. `src/modules/partners` will gain the read models and commands that
  // read Postgres (TASK-214, TASK-215), so the no-database files are named, not the module.
  "src/modules/partners/index.ts",
  "src/modules/partners/inbox",
  "src/modules/partners/public",
  "src/modules/partners/ui",
  // spec 004 AC-2 (TASK-056): the route tree the spec added or rewrote. Named file by file rather
  // than as `src/app`, for the reason the seed entries give: `src/app/api/` grows handlers that
  // *will* read the database the day spec 002 unparks (spec 013's checkout, spec 012's admin), and
  // a blanket entry would either fail then or be quietly widened. What is listed is what must
  // never need one — the documents, the route groups, and the two Phase-0 endpoints whose
  // whole design is that they write to a log line and nothing else (`docs/compliance/ropa.md`
  // rows 3 and 5).
  "src/app/(dev)",
  "src/app/[locale]",
  "src/app/layout.tsx",
  "src/app/not-found.tsx",
  "src/app/global-error.tsx",
  "src/app/robots.ts",
  "src/app/api/consent",
  "src/app/api/csp-report",
  // spec 004 §5.2's server-side halves: the CSP and security-header builder, the Consent Mode
  // bootstrap the hash is computed from, the consent policy version and the cookie-writing rules.
  "src/lib/csp.ts",
  "src/lib/consent.ts",
  "src/lib/consent-bootstrap.ts",
  "src/lib/robots-headers.ts",
  "src/lib/media-headers.ts",
  // TASK-138: the media origin every image URL and the CSP `img-src` allowance are built from.
  // A constant with no import at all today, and listed so it stays that way — the day it reads
  // a database for a per-tenant host is the day the no-database render is over.
  "src/lib/media-origin.ts",
  // spec 004 §2 "Analytics": the gated GA4 loader. It reads one env variable and renders two
  // script elements; a database import here would be a surprise of the worst kind. Named file by
  // file since spec 023 (TASK-491) gave the module its two server-side database halves, which
  // stay outside the set: `record.ts` (the order-context insert) and `outbox/` (the Measurement
  // Protocol job handler).
  "src/modules/analytics/client",
  "src/modules/analytics/client.ts",
  "src/modules/analytics/consent-sources.ts",
  "src/modules/analytics/context.ts",
  "src/modules/analytics/discount-events.ts",
  "src/modules/analytics/events.ts",
  "src/modules/analytics/ga4.ts",
  "src/modules/analytics/index.ts",
  "src/modules/analytics/items.ts",
  "src/modules/analytics/location.ts",
  "src/modules/analytics/money.ts",
  "src/modules/analytics/mp",
  "src/modules/analytics/page.ts",
  "src/modules/analytics/search-event.ts",
  "src/modules/analytics/ui",
  "src/modules/analytics/views.ts",
  // spec 007 AC-1 (TASK-087): the corridor content model, its provider seam and its gate. The
  // whole of spec 007's Phase 0 is buildable and testable with no database — the corpus is
  // committed markdown read at build time — and `dbCountryContentProvider` arrives as a *second*
  // implementation behind `CountryContentProvider`, inside `src/modules/geo/content/provider.ts`,
  // which is why the module is named as a whole rather than file by file.
  "src/modules/geo",
  // spec 007 AC-1 again, for the surfaces TASK-090/094 added: the indexability engine, the
  // canonical builder, the robots policy and the sitemap tree are pure functions over committed
  // data, and the two sitemap route handlers are the only place spec 007 answers a request. A
  // database import in any of them would mean a sitemap that cannot be built without Neon — the
  // opposite of "buildable with `DATABASE_URL` unset".
  "src/modules/seo",
  "src/app/sitemap.xml",
  "src/app/sitemaps",
  "scripts/corridor-check.ts",
  "scripts/corridor-check-cases.ts",
  // spec 041 §5.1 (TASK-182): the info-page content module and its two scripts.
  "src/modules/content",
  "scripts/pages-check.ts",
  "scripts/pages-index.ts",
  // spec 010 §12 task 1 (TASK-200): the checkout's database-free core. Named file by file, for the
  // `src/app/api/` reason above: `draft.ts`, `place.ts` and the server actions join the same
  // directory with TASK-203 and *will* read the database, so a blanket `src/modules/checkout`
  // entry would fail then or be quietly widened. The barrel is not listed for the same reason.
  // `src/config/checkout.ts` and `checkout-samples.ts` are covered by `src/config`.
  "src/modules/checkout/mode.ts",
  "src/modules/checkout/schemas.ts",
  "src/modules/checkout/address.ts",
  "src/modules/checkout/phone.ts",
  "src/modules/checkout/currency.ts",
  // spec 045 AC-31 (TASK-400, TASK-401): site search's text core and in-process engine. The index
  // is built from the catalogue read API, so search works with `DATABASE_URL` unset exactly as the
  // listings do; `src/config/search.ts` is covered by `src/config`.
  "src/modules/search",
] as const;

/**
 * A scanned module's database adapter directory, left out of the walk (spec 012b §5.2, §12:
 * "`check:no-db` keeps covering `src/modules/catalog` outside `db/`"; TASK-292). The database
 * implementation of a provider seam lives there and nowhere else in the module, so everything else
 * in the module stays provably database-free. `src/modules/geo/db` holds `dbCountryRegistry`,
 * `src/modules/i18n/db` the review ledger's `attest()` (TASK-293); `src/modules/catalog/db` holds
 * the catalogue, price and FX providers (TASK-070).
 */
export const DATABASE_ADAPTER_DIRS = [
  "src/modules/geo/db",
  // spec 012b §2.4 (TASK-293): the review ledger's writer and reads (`attest()`).
  "src/modules/i18n/db",
  // spec 044 §5.2 (TASK-321): the blog's database provider and commands; the rest of
  // `src/modules/content` stays database-free (spec 041 §2).
  "src/modules/content/blog/db",
  // TASK-070: the catalogue, price and FX providers.
  "src/modules/catalog/db",
] as const;

const SCANNED_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx"];

/**
 * Module specifiers no file in the set may import. `@/lib/db*` and any relative path into a
 * `lib/db` directory cover spec 002's client; the rest are the ORM and the drivers ADR-0008 and
 * ADR-0012 put in play.
 */
export const BANNED_MODULE_PATTERNS: readonly {
  label: string;
  pattern: RegExp;
}[] = [
  {
    label: "src/lib/db",
    pattern: /^(?:@\/|(?:\.\.?\/)+)?(?:src\/)?lib\/db(?:$|[/.])/,
  },
  { label: "drizzle", pattern: /^drizzle(?:$|[-/])/ },
  { label: "pg", pattern: /^pg(?:$|\/)/ },
  { label: "postgres", pattern: /^postgres(?:$|[-./])/ },
  { label: "@neondatabase", pattern: /^@neondatabase(?:$|\/)/ },
];

/** `import … from "x"`, `export … from "x"`, `import("x")` and `require("x")`. */
const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/gs,
  /(?:^|\s)import\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

const DATABASE_URL_PATTERN = /\bDATABASE_URL\b/;

export interface ImportHit {
  file: string;
  line: number;
  specifier: string;
  banned: string;
}

export interface EnvHit {
  file: string;
  line: number;
  text: string;
}

function walk(dir: string): string[] {
  const files: string[] = [];
  const stat = statSync(dir, { throwIfNoEntry: false });
  // A `SCANNED_PATHS` entry may name one file (see the header): scan it and stop.
  if (stat?.isFile() === true) {
    return SCANNED_EXTENSIONS.some((ext) => dir.endsWith(ext)) ? [dir] : files;
  }
  if (stat?.isDirectory() !== true) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
      continue;
    }
    if (SCANNED_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
      files.push(full);
    }
  }
  return files;
}

function scannedFiles(
  root: string,
  paths: readonly string[] = SCANNED_PATHS,
): string[] {
  const adapters = DATABASE_ADAPTER_DIRS.map((dir) => `${join(root, dir)}/`);
  return paths
    .flatMap((path) => walk(join(root, path)))
    .filter((file) => !adapters.some((dir) => file.startsWith(dir)));
}

/** Strip a trailing `.ts`/`.js` extension so `./currencies.ts` and `./currencies` compare alike. */
function normaliseSpecifier(specifier: string): string {
  return specifier.replace(/\.(?:m|c)?(?:ts|js)x?$/, "");
}

export function findDatabaseImports(
  root: string,
  paths: readonly string[] = SCANNED_PATHS,
): ImportHit[] {
  const hits: ImportHit[] = [];
  for (const file of scannedFiles(root, paths)) {
    const source = readFileSync(file, "utf8");
    const lines = source.split("\n");
    const seen = new Set<string>();
    for (const pattern of SPECIFIER_PATTERNS) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(source)) !== null) {
        const specifier = match[1];
        if (specifier === undefined) continue;
        const banned = BANNED_MODULE_PATTERNS.find((candidate) =>
          candidate.pattern.test(normaliseSpecifier(specifier)),
        );
        if (banned === undefined) continue;
        const line =
          lines.findIndex((text) => text.includes(specifier)) + 1 || 1;
        const key = `${specifier}:${String(line)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          file: relative(root, file),
          line,
          specifier,
          banned: banned.label,
        });
      }
    }
  }
  return hits.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

export function findDatabaseUrlReads(
  root: string,
  paths: readonly string[] = SCANNED_PATHS,
): EnvHit[] {
  const hits: EnvHit[] = [];
  for (const file of scannedFiles(root, paths)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((text, index) => {
        if (DATABASE_URL_PATTERN.test(text)) {
          hits.push({
            file: relative(root, file),
            line: index + 1,
            text: text.trim(),
          });
        }
      });
  }
  return hits;
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const root = resolve(process.argv[2] ?? process.cwd());
  const imports = findDatabaseImports(root);
  const envReads = findDatabaseUrlReads(root);
  if (imports.length > 0 || envReads.length > 0) {
    for (const hit of imports) {
      process.stderr.write(
        `${hit.file}:${String(hit.line)}: imports \`${hit.specifier}\` (banned: ${hit.banned})\n`,
      );
    }
    for (const hit of envReads) {
      process.stderr.write(
        `${hit.file}:${String(hit.line)}: reads DATABASE_URL: ${hit.text}\n`,
      );
    }
    process.stderr.write(
      `${String(imports.length)} database import(s) and ${String(envReads.length)} DATABASE_URL read(s) in ${SCANNED_PATHS.join(", ")} (spec 003 AC-2 allows none)\n`,
    );
    process.exit(1);
  }
  process.stdout.write(
    `no database import and no DATABASE_URL read in ${SCANNED_PATHS.join(", ")} (AC-2)\n`,
  );
}
