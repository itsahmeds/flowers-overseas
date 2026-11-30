/**
 * Spec 044 slice A's records (§8, §12; AC-21, T-21; TASK-325): the runbook exists and is indexed,
 * the RoPA carries §8 flow 1 (authors), and `check:no-db` allows `src/modules/content/blog/db/`
 * and no other path of the content module. `codebase:map --check` is CI's own gate.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DATABASE_ADAPTER_DIRS } from "../../scripts/check-no-db-imports.ts";

const root = join(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(join(root, path), "utf8");

describe("spec 044 slice A records (AC-21)", () => {
  it("has the blog runbook, with each step, listed in the runbook index", () => {
    const runbook = read("docs/runbooks/blog.md");
    for (const heading of [
      "## Write and link",
      "## Preview and approve",
      "## Publish",
      "## Unpublish and takedown",
      "## Withdraw an author",
    ]) {
      expect(runbook).toContain(heading);
    }
    expect(read("docs/runbooks/README.md")).toContain("| [blog](blog.md) |");
  });

  it("carries the authors flow in the RoPA", () => {
    const row = read("docs/compliance/ropa.md")
      .split("\n")
      .find((line) => line.startsWith("| 33 | **Blog authors**"));
    expect(row).toContain("044 (TASK-325)");
  });

  it("lets only the blog's db directory of the content module reach the database", () => {
    expect(
      DATABASE_ADAPTER_DIRS.filter((dir) =>
        dir.startsWith("src/modules/content"),
      ),
    ).toEqual(["src/modules/content/blog/db"]);
  });
});
