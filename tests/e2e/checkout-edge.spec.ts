/**
 * The checkout and the basket at the Cloudflare edge, on `staging.` (spec 010 **AC-31** / **T-31**;
 * §14 A-founder-2026-10-22 **AC-72** staging half / **T-72**; TASK-208).
 *
 * The same targets and the same refusals as `cloudflare-edge.spec.ts` (spec 040): `STAGING_URL`
 * is staging through Cloudflare; unset or unreachable, every case skips with the reason; a
 * production host fails every case. `EDGE_HIT_URL` names the one cached host for the PDP's `HIT`
 * half (staging itself is never cached, TASK-101 E-4), so that half runs at the cutover.
 *
 *  - `/{locale}/checkout`, `/{locale}/checkout/done`, `POST /api/checkout/start`,
 *    `/{locale}/basket` and `/basket` answer `cf-cache-status` `BYPASS` or `DYNAMIC`, twice in a
 *    row (a second request is where a cached answer would show);
 *  - a product page on the cached host answers `HIT` on its second request, with no `Set-Cookie`.
 *
 *     STAGING_URL=https://staging.flowersoverseas.com STAGING_BASIC_AUTH="$STAGING_BASIC_AUTH" \
 *       pnpm exec playwright test --project=e2e-desktop tests/e2e/checkout-edge.spec.ts
 */
import { type APIRequestContext, expect, test } from "@playwright/test";

import { hostOf, productionRefusal } from "./cloudflare-edge-target.ts";

const STAGING_URL = process.env.STAGING_URL ?? "";
const CREDENTIAL = process.env.STAGING_BASIC_AUTH ?? "";
const EDGE_HIT_URL = process.env.EDGE_HIT_URL ?? "";
const [username = "", password = ""] = CREDENTIAL.split(":");

const NEVER_CACHED = ["BYPASS", "DYNAMIC"];
const DOCUMENTS = [
  "/en-gb/checkout",
  "/pl/checkout",
  "/en-gb/checkout/done",
  "/pl/checkout/done",
  "/en-gb/basket",
  "/pl/basket",
  "/basket",
];
const PDP = "/en-gb/poland/product/amber-hour";

async function edgeOf(
  playwright: {
    request: { newContext: (options: object) => Promise<APIRequestContext> };
  },
  baseURL: string,
): Promise<APIRequestContext> {
  return playwright.request.newContext({
    baseURL,
    ...(CREDENTIAL === ""
      ? {}
      : { httpCredentials: { username, password, send: "always" } }),
  });
}

let unreachable = "";

test.describe
  .serial("the checkout and the basket at the edge (AC-31, AC-72)", () => {
  test.beforeAll(async ({}, testInfo) => {
    testInfo.skip(
      testInfo.project.name !== "e2e-desktop",
      "desktop project only: one run against the edge is enough",
    );
    testInfo.skip(
      STAGING_URL === "",
      "STAGING_URL is not set: the edge checks run against staging through Cloudflare only",
    );
    const refusal = productionRefusal(STAGING_URL);
    if (refusal !== undefined) throw new Error(refusal);
    try {
      const response = await fetch(new URL("/api/health", STAGING_URL), {
        signal: AbortSignal.timeout(10_000),
      });
      await response.arrayBuffer();
    } catch (error) {
      unreachable = `STAGING_URL (${hostOf(STAGING_URL)}) is not reachable from this runner (${error instanceof Error ? error.name : "unknown error"})`;
    }
    testInfo.skip(unreachable !== "", unreachable);
  });

  test("T-31, T-72: the checkout paths and the basket are never served from the cache", async ({
    playwright,
  }) => {
    const edge = await edgeOf(playwright, STAGING_URL);
    for (const path of DOCUMENTS) {
      for (const attempt of [1, 2]) {
        const response = await edge.get(path, { maxRedirects: 0 });
        expect(
          NEVER_CACHED,
          `${path} (request ${String(attempt)}): ${String(response.headers()["cf-cache-status"])}`,
        ).toContain(response.headers()["cf-cache-status"]);
      }
    }
    for (const attempt of [1, 2]) {
      const response = await edge.post("/api/checkout/start", {
        maxRedirects: 0,
        form: { locale: "en-gb" },
      });
      expect(
        NEVER_CACHED,
        `POST /api/checkout/start (request ${String(attempt)})`,
      ).toContain(response.headers()["cf-cache-status"]);
    }
    await edge.dispose();
  });

  test("T-31: a cached product page answers HIT with no Set-Cookie", async ({
    playwright,
  }) => {
    test.skip(
      EDGE_HIT_URL === "",
      "EDGE_HIT_URL is not set: staging is never cached, so the HIT half runs on the cached host at the cutover (TASK-104)",
    );
    const edge = await edgeOf(playwright, EDGE_HIT_URL);
    await edge.get(PDP);
    const second = await edge.get(PDP);
    expect(second.headers()["cf-cache-status"]).toBe("HIT");
    expect(
      second
        .headersArray()
        .filter((header) => header.name.toLowerCase() === "set-cookie"),
    ).toEqual([]);
    await edge.dispose();
  });
});
