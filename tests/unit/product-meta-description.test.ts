/**
 * **The product page's title and meta description name the product and its destination** (QA-18
 * and QA-19 of `docs/audits/qa-2026-12-08.md`; TASK-536, whose brief records the spec 009 AC-36
 * and spec 004 AC-38 wording this replaces).
 *
 * Before: every product page carried one description per locale (`shop.root.demoNotice`, 2,352
 * pages), and the seven country versions of a product shared one title. Now the title is
 * "{name}: {descriptor}, delivered in {country}" and the description is the product's name and
 * country around its own description's opening sentences, within 155 characters.
 *
 * The route reads the real catalogue through next-intl's own translator (the route test mocks
 * `getTranslations` to echo keys, so a reworded key would pass there), and the cases assert the
 * one value for Amber Hour in Poland and the distinctness over the real product set.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { localeProductParams } from "../../src/modules/catalog/index.ts";
import { SEO_DESCRIPTION_MAX_LENGTH } from "../../src/modules/seo/index.ts";

const catalogues: Record<string, Record<string, unknown>> = {
  en: JSON.parse(
    readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8"),
  ) as Record<string, unknown>,
};

vi.mock("next-intl/server", () => ({
  setRequestLocale: (): void => undefined,
  getTranslations: ({
    locale,
    namespace,
  }: {
    readonly locale: string;
    readonly namespace?: string;
  }): Promise<unknown> =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: catalogues[locale] ?? {},
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));

const route =
  await import("../../src/app/[locale]/-product/[segment]/[child]/[grandchild]/page.tsx");

type Params = Awaited<ReturnType<typeof localeProductParams>>[number];

async function headOf(
  params: Params,
): Promise<{ title: unknown; description: unknown }> {
  const metadata = await route.generateMetadata({
    params: Promise.resolve(params),
  });
  return { title: metadata.title, description: metadata.description };
}

const enParams = (await localeProductParams()).filter(
  (params) => params.locale === "en",
);

describe("the product page's head names the product and the destination (QA-18, QA-19)", () => {
  // `canonicalFor` needs an absolute base, as on any deployment.
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://flowersoverseas.com");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("Amber Hour in Poland: the one title and the one description", async () => {
    expect(
      await headOf({
        locale: "en",
        segment: "poland",
        child: "product",
        grandchild: "amber-hour",
      }),
    ).toEqual({
      title: "Amber Hour: hand-tied rose bouquet, delivered in Poland",
      description:
        "Amber Hour, delivered by hand in Poland. Orange roses hand-tied with eucalyptus and a few sprigs of seasonal foliage, wrapped in kraft paper.",
    });
  });

  it("QA-18: every product for Poland has its own description, within 155 characters", async () => {
    const poland = enParams.filter((params) => params.segment === "poland");
    expect(poland.length).toBeGreaterThanOrEqual(84);
    const descriptions = await Promise.all(
      poland.map(async (params) => String((await headOf(params)).description)),
    );
    expect(new Set(descriptions).size).toBe(poland.length);
    for (const description of descriptions) {
      expect([...description].length, description).toBeLessThanOrEqual(
        SEO_DESCRIPTION_MAX_LENGTH,
      );
    }
    // 84 product views; each builds its delivery grid.
  }, 60_000);

  it("QA-19: the country versions of one product have one title each", async () => {
    const amber = enParams.filter(
      (params) => params.grandchild === "amber-hour",
    );
    expect(amber.length).toBeGreaterThanOrEqual(7);
    const titles = await Promise.all(
      amber.map(async (params) => String((await headOf(params)).title)),
    );
    expect(new Set(titles).size).toBe(amber.length);
  });
});
