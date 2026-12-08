/**
 * No cached page reads coverage (spec 010 §14 A3.5 **AC-50**, the source-scan half of **T-50**;
 * TASK-208).
 *
 * The coverage seam (`canServe`, in `src/modules/orders/routing/candidates.ts`) reads the
 * database for one postcode, date and product. Only the checkout's `no-store` actions may call it.
 * This walks the value imports of every file under the product page and the shop's route
 * segments, transitively through `@/…` and relative specifiers (type-only imports carry no code
 * and are skipped), and asserts that no file it reaches outside the orders module names
 * `canServe` or imports `orders/routing` directly.
 *
 * The orders barrel is reachable (`modules/analytics/record.ts` imports `@/modules/orders`, whose
 * index re-exports `routing`), so the seam's module is in the graph as a pass-through; nothing on
 * the path calls it. That is a bundle-weight note for the analytics module, not a coverage read.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const SRC = join(ROOT, "src");
const ORDERS = join(SRC, "modules/orders");
const SEAM = join(ORDERS, "routing/candidates.ts");

/** The product page and the shop's route segments (spec 008, spec 043), with their shared views. */
const ENTRIES = [
  "app/[locale]/-product",
  "app/[locale]/[segment]",
  "app/[locale]/-choose",
  "app/[locale]/-search",
  "app/[locale]/(shop)",
  "app/[locale]/country-shop-root.tsx",
  "app/[locale]/country-listing.tsx",
].map((entry) => join(SRC, entry));

function filesUnder(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return /\.tsx?$/u.test(path) ? [path] : [];
  return readdirSync(path).flatMap((name) => filesUnder(join(path, name)));
}

/** The value-import specifiers of `source`: `import … from`, `export … from`, `import()`. */
function valueSpecifiers(source: string): string[] {
  const out: string[] = [];
  const statement =
    /(?:^|\n)\s*(import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/gu;
  for (const match of source.matchAll(statement)) {
    if (match[2] === undefined && match[3] !== undefined) out.push(match[3]);
  }
  for (const match of source.matchAll(/import\(\s*["']([^"']+)["']\s*\)/gu)) {
    if (match[1] !== undefined) out.push(match[1]);
  }
  return out;
}

function resolveSpecifier(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(dirname(from), specifier)
      : null;
  if (base === null) return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every source file reachable from `entries` by value imports. */
function reachable(entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop();
    if (file === undefined || seen.has(file)) continue;
    seen.add(file);
    for (const specifier of valueSpecifiers(readFileSync(file, "utf8"))) {
      const next = resolveSpecifier(file, specifier);
      if (next !== null && !seen.has(next)) queue.push(next);
    }
  }
  return seen;
}

describe("no cached page reaches the coverage seam (AC-50, T-50)", () => {
  const entries = ENTRIES.flatMap(filesUnder);
  const graph = reachable(entries);

  it("walks a real graph: the product page's route and the catalogue it renders", () => {
    expect(entries.length).toBeGreaterThan(5);
    expect(graph.has(join(SRC, "modules/catalog/index.ts"))).toBe(true);
  });

  it("no file the product page or a shop segment renders names canServe or imports the routing seam", () => {
    const callers = [...graph]
      .filter((file) => !file.startsWith(ORDERS))
      .filter((file) => {
        const source = readFileSync(file, "utf8");
        return (
          /\bcanServe\b/u.test(source) ||
          valueSpecifiers(source).some((specifier) =>
            specifier.includes("orders/routing"),
          )
        );
      })
      .map((file) => relative(ROOT, file));
    expect(callers).toEqual([]);
  });

  it("the scan has a subject: the walk reaches the seam's module, which names canServe", () => {
    expect(graph.has(SEAM)).toBe(true);
    expect(readFileSync(SEAM, "utf8")).toMatch(/\bcanServe\b/u);
  });
});
