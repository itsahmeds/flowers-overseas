/**
 * T-25 (workflow shape) — `.github/workflows/db-backup.yml` runs nightly and on demand, dumps with
 * `pg_dump -Fc` over the direct URL, checks the bucket's 30-day rule and privacy, restores into
 * its own Postgres 16 service and runs `db.backup_verify` (spec 002 AC-25; TASK-028). The run
 * itself is the workflow's dry run; this pins what a later edit could silently drop.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const text = readFileSync(
  resolve(import.meta.dirname, "../../.github/workflows/db-backup.yml"),
  "utf8",
);
const workflow = parse(text) as {
  on: { schedule: { cron: string }[]; workflow_dispatch: unknown };
  jobs: {
    backup: {
      services: { postgres: { image: string } };
      env: Record<string, string>;
      steps: { name?: string; run?: string; if?: string }[];
    };
  };
};
const job = workflow.jobs.backup;
const runOf = (name: string): string =>
  job.steps.find((step) => step.name === name)?.run ?? "";

describe("db-backup workflow (AC-25)", () => {
  it("runs nightly and by hand", () => {
    expect(workflow.on.schedule).toEqual([{ cron: "30 2 * * *" }]);
    expect(workflow.on.workflow_dispatch).toBeDefined();
  });

  it("restores into its own postgres:16 service", () => {
    expect(job.services.postgres.image).toBe("postgres:16");
    expect(job.env["PG_BIN"]).toBe("/usr/lib/postgresql/16/bin");
  });

  it("writes the manifest, then a custom-format dump over the direct URL", () => {
    const run = runOf("Manifest and dump");
    expect(run).toContain("db:backup manifest");
    expect(run).toContain('pg_dump" -Fc -d "$DATABASE_URL_UNPOOLED"');
    expect(run.indexOf("db:backup manifest")).toBeLessThan(
      run.indexOf("pg_dump"),
    );
  });

  it("asserts the 30-day rule and refuses an unsigned read", () => {
    const run = runOf("Upload to R2 and assert the bucket");
    expect(run).toContain(".Expiration.Days == 30");
    expect(run).toContain("400|401|403) ;;");
  });

  it("verifies the newest dump and records only a real, scheduled run", () => {
    expect(runOf("Fetch the newest dump")).toContain("db:backup newest");
    expect(runOf("db.backup_verify (five row counts)")).toContain(
      "db:backup verify",
    );
    expect(text).toContain(
      "RECORD: ${{ (env.DRY_RUN == 'true' || steps.plan.outputs.source == 'local') && '--no-record' || '' }}",
    );
  });

  it("uses the backups prefix unless it is a dry run", () => {
    expect(job.env["PREFIX"]).toBe(
      "${{ (github.event_name == 'workflow_dispatch' && inputs.dry_run) && 'backups-test' || 'backups' }}",
    );
  });

  it("reports a failure", () => {
    const step = job.steps.find(
      (candidate) => candidate.name === "Report a failure to Sentry",
    );
    expect(step?.if).toBe("failure()");
  });
});
