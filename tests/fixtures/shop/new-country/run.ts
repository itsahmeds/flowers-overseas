/**
 * Applies the new-country fixture, checks the build it produced, and reverts it (spec 004 AC-73,
 * T-79's build half; TASK-398). Run inside the build slot:
 *
 *   node tests/fixtures/shop/new-country/run.ts apply
 *   pnpm build
 *   node tests/fixtures/shop/new-country/run.ts check            # the build output and the diff
 *   pnpm start -p 3398 &                                         # then, with its PID noted:
 *   node tests/fixtures/shop/new-country/run.ts serve http://localhost:3398
 *   node tests/fixtures/shop/new-country/run.ts revert
 *
 * `check` fails unless every changed file under `src/` is registry data by the scan's own rule
 * (`REGISTRY_DATA` in `tests/support/registry-data.ts`: no code file changed) and the build
 * prerendered the new country's shop pages, with the home's picker and the Destinations panel
 * linking them. `serve` fails unless the chooser lists the country and its shop root answers 200
 * with a price.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";

import { REGISTRY_DATA } from "../../../support/registry-data.ts";

import { COUNTRY_ROW, NEW_COUNTRY, PRICING_ROW, guideFrom } from "./fixture.ts";

const ROOT = join(import.meta.dirname, "../../../..");
const COUNTRIES_FILE = "src/config/countries.ts";
const PRICES_FILE = "src/config/catalogue/prices.data.ts";
const CATALOGUES = ["en", "de", "pl"] as const;
const ADMIN_CATALOGUE = "messages/admin/en.json";
const GUIDE_LOCALES = ["en", "en-gb"] as const;
const GUIDES = GUIDE_LOCALES.map(
  (locale) =>
    `content/corridors/${locale}/${NEW_COUNTRY.iso2.toLowerCase()}-guide.md`,
);
const CORPUS = "src/modules/geo/content/corpus.generated.ts";
const TOUCHED = [
  COUNTRIES_FILE,
  PRICES_FILE,
  ...CATALOGUES.map((locale) => `messages/${locale}.json`),
  ADMIN_CATALOGUE,
  CORPUS,
];

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function fail(message: string): never {
  console.error(`new-country fixture: ${message}`);
  process.exit(1);
}

/** Insert `row` before the `] as const;` that closes the array opened by `opener`. */
function appendRow(file: string, opener: string, row: string): void {
  const path = join(ROOT, file);
  const source = readFileSync(path, "utf8");
  const start = source.indexOf(opener);
  if (start < 0) fail(`${file} has no \`${opener}\``);
  const end = source.indexOf("\n] as const;", start);
  if (end < 0) fail(`${file}: \`${opener}\` is not closed by \`] as const;\``);
  writeFileSync(
    path,
    `${source.slice(0, end + 1)}${row}${source.slice(end + 1)}`,
  );
}

function apply(): void {
  if (git("status", "--porcelain", "--", ...TOUCHED).trim() !== "") {
    fail(`refusing to apply over uncommitted changes in ${TOUCHED.join(", ")}`);
  }
  appendRow(COUNTRIES_FILE, "const countries = [", COUNTRY_ROW);
  appendRow(PRICES_FILE, "const destinationPricing = [", PRICING_ROW);
  for (const locale of CATALOGUES) {
    const path = join(ROOT, "messages", `${locale}.json`);
    const catalogue = JSON.parse(readFileSync(path, "utf8")) as {
      destinations: Record<string, unknown>;
    };
    catalogue.destinations["at"] = {
      name: NEW_COUNTRY.names[locale],
      in: NEW_COUNTRY.inNames[locale],
    };
    writeFileSync(path, `${JSON.stringify(catalogue, null, 2)}\n`);
  }
  const adminPath = join(ROOT, ADMIN_CATALOGUE);
  const admin = JSON.parse(readFileSync(adminPath, "utf8")) as {
    admin: { flags: { countries: Record<string, string> } };
  };
  admin.admin.flags.countries[NEW_COUNTRY.iso2] = NEW_COUNTRY.names.en;
  writeFileSync(adminPath, `${JSON.stringify(admin, null, 2)}\n`);
  GUIDE_LOCALES.forEach((locale, index) => {
    const source = readFileSync(
      join(ROOT, `content/corridors/${locale}/nl-guide.md`),
      "utf8",
    );
    writeFileSync(
      join(ROOT, GUIDES[index] ?? fail("no guide path")),
      guideFrom(source),
    );
  });
  execFileSync("pnpm", ["corridor:index"], { cwd: ROOT, stdio: "inherit" });
  console.log(
    `new-country fixture: applied ${NEW_COUNTRY.iso2}\n${git("diff", "--stat")}`,
  );
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

function check(): void {
  const changed = git("diff", "--name-only", "--", "src")
    .split("\n")
    .filter((path) => path !== "");
  const code = changed.filter(
    (path) => !REGISTRY_DATA.some((rule) => rule.test(path)),
  );
  console.log(
    `src/ diff: ${changed.join(", ") || "(none)"}; code files: ${code.join(", ") || "(none)"}`,
  );
  if (changed.length === 0) fail("the fixture is not applied");
  if (code.length > 0) fail(`code files changed: ${code.join(", ")}`);

  const app = join(ROOT, ".next/server/app");
  if (!existsSync(app)) fail("no build output in .next/server/app");
  const shopRoot = `/en/${NEW_COUNTRY.slugs.en}/flowers`;
  const href = new RegExp(
    `href="([^"]*/(?:${Object.values(NEW_COUNTRY.slugs).join("|")})(?:/[^"]*)?)"`,
    "gu",
  );
  const pages = htmlFiles(app).map((path) => relative(app, path));
  const countryPages = pages.filter((path) =>
    Object.values(NEW_COUNTRY.slugs).some(
      (slug) =>
        path.split("/").includes(slug) || path.includes(`/${slug}.html`),
    ),
  );
  console.log(
    `prerendered pages for ${NEW_COUNTRY.iso2}: ${String(countryPages.length)}`,
  );
  for (const path of countryPages.slice(0, 12)) console.log(`  ${path}`);
  if (countryPages.length === 0)
    fail("the build prerendered no page for the new country");

  const home = readFileSync(join(app, "en.html"), "utf8");
  const homeLinks = [
    ...new Set([...home.matchAll(href)].map((match) => match[1])),
  ];
  console.log(
    `/en links to ${NEW_COUNTRY.iso2}: ${homeLinks.join(", ") || "(none)"}`,
  );
  if (homeLinks.length === 0)
    fail(
      "the home links no page of the new country (picker, Destinations panel)",
    );
  if (!home.includes(`>${NEW_COUNTRY.names.en}<`))
    fail("the home names the new country nowhere");
  console.log(
    `check: ok (expected shop root ${shopRoot} among the links or pages)`,
  );
}

async function serve(origin: string): Promise<void> {
  const chooser = await fetch(`${origin}/en/choose-country`);
  const chooserHtml = await chooser.text();
  const chip = `data-fo-choose-chip="${NEW_COUNTRY.iso2.toLowerCase()}"`;
  console.log(`GET /en/choose-country: ${String(chooser.status)}`);
  if (chooser.status !== 200 || !chooserHtml.includes(chip)) {
    fail("the chooser does not list the new country");
  }
  const links = [...chooserHtml.matchAll(/href="([^"]+)"/gu)]
    .map((match) => match[1] ?? "")
    .filter((link) => link.includes(`/${NEW_COUNTRY.slugs.en}`));
  console.log(
    `chooser links naming ${NEW_COUNTRY.iso2}: ${links.join(", ") || "(none)"}`,
  );
  const root = await fetch(`${origin}/en/${NEW_COUNTRY.slugs.en}/flowers`, {
    redirect: "manual",
  });
  const rootHtml = await root.text();
  const price = /€\s?\d+|\d+(?:[.,]\d{2})?\s?€/u.exec(rootHtml)?.[0];
  console.log(
    `GET shop root: ${String(root.status)}; first price: ${price ?? "(none)"}`,
  );
  if (root.status !== 200 || price === undefined)
    fail("the new country's shop root does not answer with a price");
}

function revert(): void {
  git("checkout", "--", ...TOUCHED);
  for (const guide of GUIDES) rmSync(join(ROOT, guide), { force: true });
  console.log(
    `new-country fixture: reverted; diff now: ${git("diff", "--stat", "--", ...TOUCHED).trim() || "(none)"}`,
  );
}

const [command, argument] = process.argv.slice(2);
if (command === "apply") apply();
else if (command === "check") check();
else if (command === "serve")
  await serve(argument ?? fail("serve needs an origin"));
else if (command === "revert") revert();
else fail("usage: run.ts apply | check | serve <origin> | revert");
