/**
 * The committed sitemap fixtures are the generator's real output (spec 007 §2 "Sitemaps", §11,
 * AC-13 / AC-14, T-14; TASK-094) — the sitemap half of what
 * `tests/unit/i18n-alternates.test.ts` does for the hreflang fixtures.
 *
 * `pnpm seo:validate` runs `validate-sitemap` over `tests/fixtures/seo/sitemap/` in CI. Those
 * documents are only worth validating if they are *this repository's* sitemap, so this test
 * regenerates them in memory and compares byte for byte: publish a country, review a guide, add a
 * locale or change the XML and the fixtures must move in the same commit.
 *
 * It is also the generator's CLI, for the reason
 * `scripts/seo/generate-sitemap-fixtures.ts` records (the builders' import graph reaches a Server
 * Component, which Node cannot load):
 *
 *     UPDATE_SEO_FIXTURES=1 pnpm test tests/unit/sitemap-fixtures.test.ts
 *
 * The write happens **before** the comparison, so a refresh run is green and a normal run never
 * touches the tree.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import {
  FIXTURE_DIR,
  fixturePath,
  generateSitemapFixtures,
  noindexInfoPageUrls,
  noindexUrlSet,
  writeSitemapFixtures,
} from "../../scripts/seo/generate-sitemap-fixtures.ts";

const fixtures = await generateSitemapFixtures();
/** The declined set once, at load: each call walks every listing page (seconds, not ms). */
const declinedUrls = await noindexUrlSet();

beforeAll(async () => {
  if (process.env["UPDATE_SEO_FIXTURES"] === "1") await writeSitemapFixtures();
});

describe(`${FIXTURE_DIR} is generated, not written`, () => {
  for (const { dir, file, contents } of fixtures) {
    it(`${dir}/${file} matches the generator byte for byte`, () => {
      const path = fixturePath(dir, file);
      expect(existsSync(path), `${file} is missing`).toBe(true);
      expect(readFileSync(path, "utf8")).toBe(contents);
    });
  }

  it("carries no sitemap fixture the generator no longer produces", () => {
    const expected = new Set(
      fixtures
        .filter((fixture) => fixture.dir === FIXTURE_DIR)
        .map((fixture) => fixture.file),
    );
    const found = readdirSync(fixturePath(FIXTURE_DIR, ".")).filter(
      (name) => !name.startsWith("."),
    );
    for (const name of found) expect(expected.has(name), name).toBe(true);
  });

  it("announces the two English locales and their four children each", () => {
    expect(fixtures.map((fixture) => fixture.file)).toEqual([
      "sitemap.xml",
      "en-index.xml",
      "en-static.xml",
      "en-corridors.xml",
      // Spec 008 AC-19 (TASK-116): the reviewed hubs on the indexing deployment.
      "en-categories.xml",
      "en-occasions.xml",
      "en-gb-index.xml",
      "en-gb-static.xml",
      "en-gb-corridors.xml",
      "en-gb-categories.xml",
      "en-gb-occasions.xml",
      "noindex.json",
      // The hreflang validator's copy of the same clusters (AC-11's contract half).
      "corridor-clusters.json",
      // Spec 008 AC-16 (TASK-117): the listing rows' clusters, for the same validator.
      "listing-clusters.json",
    ]);
  });

  it("lists the unannounced hubs as noindex, and none of them as a <loc>", async () => {
    const noindex = declinedUrls;
    expect(noindex).toContain(
      "https://flowersoverseas.com/de/blumen-verschicken",
    );
    expect(noindex).toContain("https://flowersoverseas.com/pl/wyslij-kwiaty");

    const locs = fixtures
      .filter((fixture) => fixture.file.endsWith(".xml"))
      .flatMap((fixture) =>
        [...fixture.contents.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
          (match) => match[1] ?? "",
        ),
      );
    for (const url of noindex) expect(locs).not.toContain(url);
  });

  it("lists every info page the engine serves noindex: the 18 de/pl drafts among them (spec 041 AC-23; TASK-184)", async () => {
    const info = noindexInfoPageUrls();
    const declined = declinedUrls;
    // Seven spec 041 pages exist per locale before registration, none reviewed yet, plus spec 011's
    // florists' pages (TASK-210): the landing in every locale and the `de`/`pl` walkthrough drafts.
    // Spec 022a's review policy (TASK-373), a legal document `noindex` until a lawyer signs it,
    // adds one per launch locale: never in a sitemap, whether or not its data condition holds.
    // Spec 050 §6 (TASK-487): the referral programme terms, `noindex` always, one per locale.
    // TASK-576 recorded how it works, guarantee and the florists' landing in `en` (en-gb extends
    // them): those six English URLs left the list for the sitemaps.
    // TASK-624 (PR 831) published the imprint, terms and privacy in every launch locale once the
    // committed identity carried the support mailbox: twelve more pages, each `noindex` until a
    // lawyer signs it (spec 041 §2, §13 Q3), so 36 became 48 (TASK-633).
    // The link building page is `never`, one more in each of the four locales (TASK-678).
    expect(info).toHaveLength(52);
    expect(info).toContain("https://flowersoverseas.com/en/legal/referral");
    for (const url of [
      "https://flowersoverseas.com/en/how-it-works",
      "https://flowersoverseas.com/en-gb/guarantee",
      "https://flowersoverseas.com/en/for-florists",
    ]) {
      expect(info, url).not.toContain(url);
      expect(declined, url).not.toContain(url);
    }
    for (const url of [
      "https://flowersoverseas.com/de/hilfe",
      "https://flowersoverseas.com/de/rechtliches/widerruf",
      "https://flowersoverseas.com/pl/pomoc",
      "https://flowersoverseas.com/pl/informacje-prawne/cookies",
      "https://flowersoverseas.com/en/help",
    ]) {
      expect(info, url).toContain(url);
      // The committed file `validate-sitemap` reads carries it too.
      expect(declined, url).toContain(url);
    }
  });

  it("lists the published imprint, terms and privacy as noindex in every launch locale, and none as a <loc> (spec 041 §2; TASK-633)", () => {
    // Live since TASK-624, unsigned by a lawyer: rendered and linked, outside every sitemap.
    const legal = [
      "https://flowersoverseas.com/en/imprint",
      "https://flowersoverseas.com/en/legal/terms",
      "https://flowersoverseas.com/en/legal/privacy",
      "https://flowersoverseas.com/en-gb/imprint",
      "https://flowersoverseas.com/en-gb/legal/terms",
      "https://flowersoverseas.com/en-gb/legal/privacy",
      "https://flowersoverseas.com/de/impressum",
      "https://flowersoverseas.com/de/rechtliches/agb",
      "https://flowersoverseas.com/de/rechtliches/datenschutz",
      "https://flowersoverseas.com/pl/dane-firmy",
      "https://flowersoverseas.com/pl/informacje-prawne/regulamin",
      "https://flowersoverseas.com/pl/informacje-prawne/polityka-prywatnosci",
    ];
    const info = noindexInfoPageUrls();
    // The file `validate-sitemap` reads in CI, not only the generator's memory.
    const committed = JSON.parse(
      readFileSync(fixturePath(FIXTURE_DIR, "noindex.json"), "utf8"),
    ) as unknown;
    const locs = fixtures
      .filter((fixture) => fixture.file.endsWith(".xml"))
      .map((fixture) => fixture.contents)
      .join("\n");
    for (const url of legal) {
      expect(info, url).toContain(url);
      expect(declinedUrls, url).toContain(url);
      expect(JSON.stringify(committed), url).toContain(JSON.stringify(url));
      expect(locs, url).not.toContain(`<loc>${url}</loc>`);
    }
  });

  it("lists the bare origin in no sitemap and as no noindex page (spec 003 §14 A16 clause 3)", async () => {
    // `/` is a 308 to `/en`: neither a `<loc>` nor a document with a robots answer.
    const origin = "https://flowersoverseas.com/";
    expect(declinedUrls).not.toContain(origin);
    for (const fixture of fixtures) {
      expect(fixture.contents, fixture.file).not.toContain(
        `<loc>${origin}</loc>`,
      );
      expect(fixture.contents, fixture.file).not.toMatch(
        /<loc>https:\/\/flowersoverseas\.com\/?<\/loc>/u,
      );
    }
  });
});
