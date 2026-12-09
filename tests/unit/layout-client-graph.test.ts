/**
 * The client modules every localised page ships through its layout (spec 004 AC-24's margin;
 * TASK-429).
 *
 * The bundler finds a page's client components by following the server graph's imports: every
 * `"use client"` module reachable from `src/app/[locale]/layout.tsx` through value imports and
 * re-exports (a module index's `export { X } from …` included, used or not) lands in the layout's
 * chunk, on every page. Until TASK-429 the catalog index re-exported `PlanPage` and the partners
 * index `InboxRefresh`, so the plan page's buy form and the florist inbox's refresh shipped
 * before the first paint of the home, the listings and every other page. This walks the same
 * imports the bundler walks and pins the set, so a route-only form that leaks back through an
 * index goes red here instead of in a Lighthouse run.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const LAYOUT = "src/app/[locale]/layout.tsx";

const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveImport(from: string, specifier: string): string | undefined {
  let base: string;
  if (specifier.startsWith("@/"))
    base = resolve(repoRoot, "src", specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else return undefined;
  for (const extension of EXTENSIONS) {
    const candidate = base + extension;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

/** Value imports and re-exports of a module; `import type` and `export type` carry no code. */
function valueSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const statement =
    /(?:^|\n)\s*(import|export)\s+(type\s+)?([^;]*?)\s*from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of source.matchAll(statement)) {
    const bare = match[5] ?? match[6];
    if (bare !== undefined) {
      specifiers.push(bare);
      continue;
    }
    if (match[2] !== undefined) continue;
    const clause = match[3] ?? "";
    const names = /^\{([^}]*)\}$/.exec(clause.trim())?.[1];
    if (names !== undefined) {
      const values = names
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "" && !name.startsWith("type "));
      if (values.length === 0) continue;
    }
    specifiers.push(match[4] ?? "");
  }
  return specifiers;
}

function reachableClientModules(entry: string): string[] {
  const seen = new Set<string>();
  const clients = new Set<string>();
  const stack = [resolve(repoRoot, entry)];
  while (stack.length > 0) {
    const file = stack.pop();
    if (file === undefined || seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    if (/^\s*["']use client["']/.test(source)) {
      clients.add(relative(repoRoot, file));
      continue;
    }
    for (const specifier of valueSpecifiers(source)) {
      const target = resolveImport(file, specifier);
      if (target !== undefined && !seen.has(target)) stack.push(target);
    }
  }
  return [...clients].sort();
}

describe("the localised layout's client modules (TASK-429)", () => {
  it("are the shell's own islands and loaders, and no route-only form", () => {
    const clients = reachableClientModules(LAYOUT);
    expect(clients).not.toContain("src/modules/ui/product/PlanBuyForm.tsx");
    expect(clients).not.toContain(
      "src/modules/partners/ui/inbox/InboxRefresh.tsx",
    );
    // The shell's islands, each deferred or listed in `NOT_DEFERRED` with its reason.
    expect(clients).toEqual([
      "src/modules/i18n/ui/LanguagePopupLoader.tsx",
      "src/modules/referrals/ui/SavedOfferNoteLoader.tsx",
      "src/modules/ui/consent/ConsentBannerLoader.tsx",
      "src/modules/ui/deferred/AfterPaint.tsx",
      "src/modules/ui/deferred/FooterFaceRelease.tsx",
      "src/modules/ui/deferred/MotionLoader.tsx",
      "src/modules/ui/search/SearchSuggestLoader.tsx",
      "src/modules/ui/shop/SortLoader.tsx",
    ]);
  });
});

/**
 * TASK-566: a client module a route imports statically is in the script set of **every** page that
 * route serves. `[segment]` serves the business page beside the destinations hub, and
 * `[segment]/[child]` the plan page beside every corridor, so the two forms reach those routes
 * only through their `React.lazy` loaders, and their chunks load only where a loader renders.
 */
describe("the shared routes' client modules (TASK-566)", () => {
  it("`[segment]` reaches the business form only through its loader", () => {
    const clients = reachableClientModules(
      "src/app/[locale]/[segment]/page.tsx",
    );
    expect(clients).toContain("src/modules/business/ui/BusinessFormLoader.tsx");
    expect(clients).not.toContain("src/modules/business/ui/BusinessForm.tsx");
  });

  it("`[segment]/[child]` reaches the plan buy form only through its loader", () => {
    const clients = reachableClientModules(
      "src/app/[locale]/[segment]/[child]/page.tsx",
    );
    expect(clients).toContain("src/modules/ui/product/PlanBuyFormLoader.tsx");
    expect(clients).not.toContain("src/modules/ui/product/PlanBuyForm.tsx");
  });
});
