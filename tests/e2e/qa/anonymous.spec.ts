/**
 * QA sweep, persona (f): nobody signed in (TASK-578, spec 001 §14 A15).
 *
 *  - Every admin page answers a 3xx to `/admin/sign-in` (spec 012 AC-1), and every florist page a
 *    3xx to `/vendor/sign-in` (spec 026a AC-4), the sign-in pages themselves excepted. The list is
 *    read from the route tree, so a page added later is in the sweep without an edit here; a
 *    dynamic segment gets a well-formed value that names no row.
 *  - Every `POST`/`PUT`/`PATCH`/`DELETE` route of the admin and florist surfaces and of
 *    `/api/internal` refuses a same-origin request with no session or secret: a 4xx or 5xx, or a
 *    redirect to a sign-in page (spec 012 AC-1, spec 011 AC-22, spec 002 AC-23). The sign-in
 *    routes (`.../api/auth/...`), whose job is to start or end a session, are left out.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { NO_QA_ORIGIN, QA_ORIGIN } from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

const APP = resolve(process.cwd(), "src/app");
const UUID = "6f1c2e0a-3b7d-4c55-9a1e-2d8f0b7c4e91";

/** A value for a dynamic segment: well formed, naming no row. */
function segmentValue(segment: string): string {
  const name = segment.replace(/^\[+(?:\.\.\.)?|\]+$/gu, "");
  if (name === "iso2") return "PL";
  if (name === "code") return "demo-pl-1";
  return UUID;
}

interface RouteFile {
  readonly file: string;
  readonly url: string;
}

/** Every file called `name` under `src/app/{dir}`, with the URL it serves. */
function routeFiles(dir: string, name: "page.tsx" | "route.ts"): RouteFile[] {
  return readdirSync(join(APP, dir), { recursive: true })
    .map(String)
    .filter((path) => path === name || path.endsWith(`/${name}`))
    .map((path) => {
      const segments = [...dir.split("/"), ...path.split("/").slice(0, -1)]
        .filter((part) => !/^\(.*\)$/u.test(part))
        .filter((part) => !part.startsWith("[[..."))
        .map((part) => (part.startsWith("[") ? segmentValue(part) : part));
      return { file: join(APP, dir, path), url: `/${segments.join("/")}` };
    })
    .toSorted((a, b) => a.url.localeCompare(b.url));
}

const SIGN_IN_PAGE = /^\/(?:admin|vendor)\/sign-in(?:\/confirm)?$/u;
const MUTATING =
  /export\s+(?:async\s+)?(?:function|const)\s+(?:POST|PUT|PATCH|DELETE)\b/u;

function pathOf(location: string): string {
  return location === "" ? "" : new URL(location, QA_ORIGIN).pathname;
}

for (const surface of ["admin", "vendor"] as const) {
  test(`every ${surface} page without a session redirects to /${surface}/sign-in (spec 012 AC-1, spec 026a AC-4)`, async ({
    request,
  }) => {
    test.slow();
    const pages = routeFiles(surface, "page.tsx").filter(
      ({ url }) => !SIGN_IN_PAGE.test(url),
    );
    expect(pages.length, `${surface} pages found`).toBeGreaterThan(0);
    const wrong: string[] = [];
    for (const { url } of pages) {
      const response = await request.get(url, { maxRedirects: 0 });
      const status = response.status();
      const location = response.headers()["location"] ?? "";
      const redirected =
        status >= 300 &&
        status < 400 &&
        pathOf(location) === `/${surface}/sign-in`;
      if (!redirected) wrong.push(`${url}: ${String(status)} ${location}`);
    }
    expect(wrong, "pages that did not redirect to sign-in").toEqual([]);
  });
}

test("every admin, florist and internal mutation route refuses a POST with no session (spec 012 AC-1, spec 011 AC-22, spec 002 AC-23)", async ({
  request,
}) => {
  const targets = [
    ...routeFiles("admin", "route.ts"),
    ...routeFiles("vendor", "route.ts"),
    ...routeFiles("api/internal", "route.ts"),
  ]
    .filter(({ url }) => !url.includes("/api/auth/"))
    .filter(({ file }) => MUTATING.test(readFileSync(file, "utf8")));
  expect(targets.length, "mutation routes found").toBeGreaterThan(0);
  const wrong: string[] = [];
  for (const { url } of targets) {
    const response = await request.post(url, {
      form: { probe: "qa" },
      headers: { origin: QA_ORIGIN ?? "" },
      maxRedirects: 0,
    });
    const status = response.status();
    const location = response.headers()["location"] ?? "";
    const toSignIn =
      status >= 300 &&
      status < 400 &&
      /^\/(?:admin|vendor)\/sign-in$/u.test(pathOf(location));
    if (status < 400 && !toSignIn) {
      wrong.push(`${url}: ${String(status)} ${location}`);
    }
  }
  expect(wrong, "mutation routes that did not refuse").toEqual([]);
});
