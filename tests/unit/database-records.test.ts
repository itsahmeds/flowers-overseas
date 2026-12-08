/**
 * T-33 and AC-30's runbook — the database's records: the runbook exists, is indexed and carries
 * the sections spec 002 asks for; the RoPA names Neon, Cloudflare R2 and the backup job's runner,
 * and keeps no placeholder row (spec 002 AC-30, AC-33; TASK-030, TASK-031).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string): string =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

function ropaRows(): Map<number, string> {
  const rows = new Map<number, string>();
  for (const line of read("docs/compliance/ropa.md").split("\n")) {
    const match = /^\| (\d+) \| (.*)$/u.exec(line);
    if (match) rows.set(Number(match[1]), match[2] ?? "");
  }
  return rows;
}

describe("docs/runbooks/database.md (AC-30)", () => {
  const runbook = read("docs/runbooks/database.md");

  it("is indexed in the runbook README", () => {
    expect(read("docs/runbooks/README.md")).toContain(
      "[database](database.md)",
    );
  });

  it.each([
    "## Connect",
    "## Generate, migrate, roll back one migration",
    "### Rollback order",
    "## Backups",
    "## Restore a dump",
    "### Restore drill record",
    "## Neon branches",
    "## Near the compute cap",
    "## Cold start",
    "## Mutation to cache-tag invalidation",
  ])("has the section %s", (heading) => {
    expect(runbook).toContain(`\n${heading}\n`);
  });

  it("orders the rollback: stop the worker, roll back, redeploy, verify latest_migration", () => {
    const order = runbook.slice(runbook.indexOf("### Rollback order"));
    const steps = [
      "Stop the worker",
      "Roll back",
      "Redeploy",
      "latest_migration",
    ];
    const at = steps.map((step) => order.indexOf(step));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("names every secret the backup workflow reads", () => {
    const workflow = read(".github/workflows/db-backup.yml");
    const secrets = [...workflow.matchAll(/secrets\.([A-Z0-9_]+)/gu)].map(
      (match) => match[1] ?? "",
    );
    expect(new Set(secrets).size).toBe(6);
    for (const secret of new Set(secrets))
      expect(runbook).toContain(`\`${secret}\``);
  });
});

describe("docs/compliance/ropa.md (AC-33)", () => {
  const rows = ropaRows();

  it("has the Neon row and the Cloudflare R2 row", () => {
    expect(rows.get(6)).toContain("**Neon Inc.**");
    expect(rows.get(7)).toContain("Cloudflare R2");
    expect(rows.get(7)).toContain("TASK-028");
  });

  it("records the backup job's runner as a processor with its transfer", () => {
    const row = rows.get(40) ?? "";
    expect(row).toContain("**Nightly backup and its restore check**");
    expect(row).toContain("**GitHub, Inc.**");
    expect(row).toContain("never uploaded as a workflow artefact");
  });

  it("keeps no placeholder row and no Supabase processor", () => {
    expect(rows.size).toBeGreaterThanOrEqual(4);
    for (const row of rows.values()) {
      expect(row.toLowerCase()).not.toContain("placeholder");
      expect(row).not.toContain("Supabase");
    }
  });
});
