/**
 * Which locale paths the build prerenders for the business page and its sent page (TASK-617, sweep
 * finding CF-3; spec 041 §14 A15, spec 048 §2), computed by **Next's own** composition:
 * `buildAppStaticPaths` from `next/dist/build/static-paths/app.js`, the function `next build`
 * calls, over the `[locale]` layout's locale list and each route file's `generateStaticParams`.
 *
 * The finding: a route whose `generateStaticParams` answered `[]` (no locale owns
 * `kwiaty-dla-firm` or `blumen-fuer-firmen` while only `en` and `en-gb` have a business page) was
 * prerendered in every locale, because Next keeps the parent entry when a deeper segment answers
 * nothing. Each of those 16 documents was a 404 shipped as `<html id="__next_error__">`. Here each
 * route's prerendered set must be exactly the paths whose page renders, and none for a route no
 * locale owns.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { routableLocaleCodes } from "../../src/modules/i18n";

type Params = { locale: string }[];
type StaticParams = () => Params | Promise<Params>;
type BuildAppStaticPaths = (options: Record<string, unknown>) => Promise<{
  prerenderedRoutes?: { pathname: string }[];
}>;
type ParseRoute = (page: string) => unknown;

let buildAppStaticPaths: BuildAppStaticPaths;
let parseNormalizedAppRoute: ParseRoute;

beforeAll(async () => {
  // Next's server installs this global before any of its build modules load (`node-environment`).
  (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage =
    AsyncLocalStorage;
  ({ buildAppStaticPaths } =
    (await import("next/dist/build/static-paths/app.js")) as unknown as {
      buildAppStaticPaths: BuildAppStaticPaths;
    });
  ({ parseNormalizedAppRoute } =
    (await import("next/dist/shared/lib/router/routes/app.js")) as unknown as {
      parseNormalizedAppRoute: ParseRoute;
    });
});

/** The loader tree of `/[locale]/a/b` as Next builds it: root layout, locale layout, page. */
function loaderTree(below: readonly string[]): unknown {
  let node: unknown = ["__PAGE__", {}, { page: [() => ({}), "page"] }];
  for (const name of [...below].reverse())
    node = [name, { children: node }, {}];
  return [
    "",
    {
      children: [
        "[locale]",
        { children: node },
        { layout: [() => ({}), "locale"] },
      ],
    },
    { layout: [() => ({}), "root"] },
  ];
}

/** The paths `next build` prerenders for the route file at `/[locale]/{below}`. */
async function prerendered(
  below: readonly string[],
  generateStaticParams: StaticParams,
): Promise<string[]> {
  const page = `/[locale]/${below.join("/")}`;
  const result = await buildAppStaticPaths({
    dir: process.cwd(),
    page,
    route: parseNormalizedAppRoute(page),
    distDir: join(tmpdir(), "fo-task-617-next"),
    cacheComponents: false,
    isRoutePPREnabled: false,
    isrFlushToDisk: false,
    requestHeaders: {},
    cacheLifeProfiles: {},
    buildId: "test",
    rootParamKeys: [],
    segmentTree: [],
    ComponentMod: {
      patchFetch: (): void => undefined,
      routeModule: {
        definition: { kind: "APP_PAGE", pathname: page },
        userland: { loaderTree: loaderTree(below) },
      },
    },
    segments: [
      { name: "" },
      {
        name: "[locale]",
        paramName: "locale",
        paramType: "dynamic",
        config: { dynamicParams: false },
        // `src/app/[locale]/layout.tsx`'s list, which every route below it starts from.
        generateStaticParams: () =>
          routableLocaleCodes().map((locale) => ({ locale })),
      },
      ...below.map((name) => ({ name })),
      {
        name: "__PAGE__",
        config: { dynamicParams: false },
        generateStaticParams,
      },
    ],
  });
  return (result.prerenderedRoutes ?? []).map((route) => route.pathname).sort();
}

describe("business routes prerender only the locales whose page renders (TASK-617, CF-3)", () => {
  it("prerenders nothing for a route no locale owns: kwiaty-dla-firm and blumen-fuer-firmen", async () => {
    const routes = [
      [
        "kwiaty-dla-firm",
        await import("../../src/app/[locale]/kwiaty-dla-firm/page.tsx"),
      ],
      [
        "blumen-fuer-firmen",
        await import("../../src/app/[locale]/blumen-fuer-firmen/page.tsx"),
      ],
    ] as const;
    for (const [segment, route] of routes) {
      expect(
        await prerendered([segment], route.generateStaticParams),
        segment,
      ).toEqual([]);
    }
  });

  it("prerenders nothing for their sent pages", async () => {
    const routes = [
      [
        ["kwiaty-dla-firm", "wyslano"],
        await import("../../src/app/[locale]/kwiaty-dla-firm/wyslano/page.tsx"),
      ],
      [
        ["blumen-fuer-firmen", "gesendet"],
        await import("../../src/app/[locale]/blumen-fuer-firmen/gesendet/page.tsx"),
      ],
    ] as const;
    for (const [segments, route] of routes) {
      expect(
        await prerendered(segments, route.generateStaticParams),
        segments.join("/"),
      ).toEqual([]);
    }
  });

  it("prerenders corporate-flowers and its sent page in en and en-gb only", async () => {
    const page =
      await import("../../src/app/[locale]/corporate-flowers/page.tsx");
    const sent =
      await import("../../src/app/[locale]/corporate-flowers/sent/page.tsx");
    expect(
      await prerendered(["corporate-flowers"], page.generateStaticParams),
    ).toEqual(["/en-gb/corporate-flowers", "/en/corporate-flowers"]);
    expect(
      await prerendered(
        ["corporate-flowers", "sent"],
        sent.generateStaticParams,
      ),
    ).toEqual(["/en-gb/corporate-flowers/sent", "/en/corporate-flowers/sent"]);
  });

  it("the composition itself: an answer of [] keeps every parent locale, the empty locale keeps none", async () => {
    // Pins the Next behaviour `src/app/[locale]/locale-static-params.ts` exists for, so a Next
    // upgrade that changes it fails here rather than in the crawl.
    expect(await prerendered(["probe"], () => [])).toEqual(
      routableLocaleCodes()
        .map((locale) => `/${locale}/probe`)
        .sort(),
    );
    expect(await prerendered(["probe"], () => [{ locale: "" }])).toEqual([]);
  });
});
