/**
 * Spec 045's documents (AC-33, T-33; TASK-408): the two RoPA rows as §8 words them, the search
 * runbook's sections, the insights alert's runbook anchor, and the runbook index entry.
 * `.env.example` is unchanged by the insights tasks (no new variable), and `pnpm env:check` and
 * `pnpm codebase:map --check` are run as gates.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALERT_REGISTRY } from "../../src/modules/ops/registry.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

/** The RoPA table row whose activity starts with `name`. */
function ropaRow(name: string): string {
  const row = read("docs/compliance/ropa.md")
    .split("\n")
    .find((line) => line.includes(`| **${name}**`));
  if (row === undefined) throw new Error(`no RoPA row ${name}`);
  return row;
}

describe("the RoPA rows (AC-33)", () => {
  it("records Site search insights as §8 words it", () => {
    const row = ropaRow("Site search insights");
    for (const phrase of [
      "Site visitors who search",
      "isStorableQuery",
      "per day, locale and destination",
      "No IP address, user agent, cookie, session, account or time of day",
      "Improving the catalogue and the search: what buyers want and cannot find",
      "Art. 6(1)(f) legitimate interest",
      "`k = 3`",
      "90-day retention",
      "Art. 11",
      "Neon",
      "Railway's HTTP logs",
      "90 days after their day",
      "400 days after their day",
      "retention.sweep",
    ]) {
      expect(row, phrase).toContain(phrase);
    }
  });

  it("keeps the Search abuse protection row", () => {
    const row = ropaRow("Search abuse protection");
    for (const phrase of [
      "HMAC",
      "never stored, logged",
      "Art. 6(1)(f)",
      "Recital 49",
      "No retention beyond the window",
    ]) {
      expect(row, phrase).toContain(phrase);
    }
  });
});

describe("docs/runbooks/search.md (AC-33)", () => {
  const runbook = read("docs/runbooks/search.md");
  const headings = runbook
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.replace(/<a id="[^"]+"><\/a>/u, ""));

  it("covers the insights page, the margin preference, Cloudflare, the engine switch and stop words", () => {
    expect(headings).toEqual([
      "## Reading the insights page",
      "## `search.insights_flush_failed` (P3)",
      "## `search.rank_signals_failed` (P3)",
      "## Turning the margin preference off",
      "## Cloudflare: cache bypass and rate limit",
      "## When to switch the engine",
      "## Adding a locale's stop words",
    ]);
    expect(runbook).toContain("ranking.margin_preference");
    expect(runbook).toContain("Bypass cache");
    expect(runbook).toContain("Rate limiting rules");
    expect(runbook).toContain("20,000 (product, locale) documents");
    expect(runbook).toContain("SEARCH_CONFIG.stopWords");
  });

  it("holds the anchor the insights alert points to, and is listed in the index", () => {
    const definition = ALERT_REGISTRY["search.insights_flush_failed"];
    expect(definition.runbook).toBe(
      "docs/runbooks/search.md#search-insights-flush-failed",
    );
    expect(runbook).toContain('<a id="search-insights-flush-failed"></a>');
    expect(read("docs/runbooks/README.md")).toContain("[search](search.md)");
    expect(read("docs/runbooks/alerts.md")).toContain(
      "search.md#search-insights-flush-failed",
    );
  });

  it("has no em or en dash", () => {
    expect(runbook).not.toMatch(/[–—]/u);
  });
});
