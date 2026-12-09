/**
 * T-30 (spec 007 AC-28; TASK-095): the spec's close-out documents exist and say what they must.
 * `codebase:map --check`, `i18n:check` and `specs:index --check` are the other half of AC-28 and
 * run as their own gates.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (file: string): string =>
  readFileSync(resolve(__dirname, "../..", file), "utf8");

describe("AC-28: spec 007's documents", () => {
  it("the corridor-content runbook exists and is indexed", () => {
    const runbook = read("docs/runbooks/corridor-content.md");
    expect(runbook).toContain("pnpm corridor:check");
    expect(runbook).toContain("pnpm corridor:index");
    expect(runbook).toContain("VoiceOver");
    expect(read("docs/runbooks/README.md")).toContain(
      "[corridor-content](corridor-content.md)",
    );
  });

  it("architecture §2 lists the content directory and the robots and sitemap routes", () => {
    const architecture = read("docs/architecture.md");
    const layout = architecture.slice(
      architecture.indexOf("## 2. Repository layout"),
      architecture.indexOf("## 3. Modules"),
    );
    expect(layout).toMatch(/^content\/corridors\/ {2,}/mu);
    expect(layout).toContain("`src/app/robots.ts`");
    expect(layout).toContain("`src/app/sitemaps/`");
  });

  it("architecture §3 describes the seo module's surfaces, not an empty barrel", () => {
    const architecture = read("docs/architecture.md");
    const row = architecture
      .split("\n")
      .find((line) => line.startsWith("| `seo` |"));
    expect(row).toBeDefined();
    expect(row).not.toContain("empty barrel");
    for (const surface of [
      "isIndexingEnvironment()",
      "pageIndexability()",
      "robots.ts",
      "sitemap/",
      "schema/",
    ]) {
      expect(row, surface).toContain(surface);
    }
  });

  it("the RoPA records that spec 007 adds no processing", () => {
    expect(read("docs/compliance/ropa.md")).toMatch(
      /\*\*Spec 007 \([^)]*\): no new processing\.\*\*/u,
    );
  });

  it("the README documents corridor:check", () => {
    expect(read("README.md")).toContain("| `pnpm corridor:check` |");
  });
});
