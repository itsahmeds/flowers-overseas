/**
 * Spec 040 T-33 / AC-33 (TASK-104): the hosting move's compliance records and runbook.
 *
 * `docs/compliance/ropa.md` row 2 names Railway and Cloudflare with spec 040 §8's categories,
 * basis, retention and transfer text; `dpa-railway.md` and `dpa-cloudflare.md` exist, and each
 * says whether its DPA is filed in a way that agrees with the executed copy on disk and with the
 * RoPA's "DPAs still to be filed" table. The setup runbook carries the cutover checklist and the
 * rollback, and `vercel-setup.md` says it is superseded.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const ropa = read("docs/compliance/ropa.md");

/** The cells of one numbered RoPA row, the leading `| n` and trailing `spec |` included. */
function ropaRow(n: number): string[] {
  const line = ropa.split("\n").find((l) => l.startsWith(`| ${n} | `));
  if (line === undefined) throw new Error(`ropa.md has no row ${n}`);
  return line.split(" | ");
}

/** The body of one `## ` section of a markdown document, heading excluded. */
function section(doc: string, heading: string): string {
  const start = doc.indexOf(`\n## ${heading}\n`);
  if (start === -1) throw new Error(`no "## ${heading}" section`);
  const body = doc.slice(start + heading.length + 5);
  const end = body.indexOf("\n## ");
  return end === -1 ? body : body.slice(0, end);
}

describe("RoPA row 2: Railway and Cloudflare (spec 040 §8, AC-33)", () => {
  const [, , , categories, , basis, recipients, retention, transfers, spec] =
    ropaRow(2);

  it("records the §8 categories, with the Railway deployment id and cf-ray as the platform ids", () => {
    for (const category of [
      "IP address",
      "user agent",
      "timestamp",
      "HTTP method",
      "path",
      "status code",
      "response time",
      "Railway deployment id",
      "`cf-ray`",
    ]) {
      expect(categories, category).toContain(category);
    }
  });

  it("keeps the lawful basis at legitimate interest", () => {
    expect(basis).toBe("Legitimate interest, Art. 6(1)(f)");
  });

  it("names Railway as the compute processor in europe-west4 and Cloudflare as the edge processor, with their DPA records", () => {
    expect(recipients).toContain(
      "**Railway Corporation (US)** runs the application origin, compute only in `europe-west4` (Amsterdam)",
    );
    expect(recipients).toContain(
      "**Cloudflare, Inc. (US)** proxies every request in front of it",
    );
    expect(recipients).toContain("`docs/compliance/dpa-railway.md`");
    expect(recipients).toContain("`docs/compliance/dpa-cloudflare.md`");
  });

  it("states retention per platform, with the EU log drain as the Phase 1 item", () => {
    expect(retention).toContain("Railway's deployment and HTTP logs");
    expect(retention).toContain("Cloudflare's request logs");
    expect(retention).toContain("EU store is a Phase 1 item (`plan/08` §7)");
  });

  it("states the US transfer honestly, and why Cloudflare's cache holds no personal data", () => {
    expect(transfers).toContain(
      "request metadata may be processed in the US under the Railway DPA (SCCs and/or DPF)",
    );
    expect(transfers).toContain("The Data Localization Suite is not purchased");
    expect(transfers).toContain(
      "no cached response may carry a cookie or vary by request, and no personal data appears in a URL",
    );
    expect(transfers).toContain("not yet filed");
  });

  it("is owned by spec 040 since TASK-104", () => {
    expect(spec).toContain("040 (TASK-104)");
  });
});

describe("the two DPA records (spec 040 §8, AC-33)", () => {
  const RECORDS = [
    {
      file: "docs/compliance/dpa-railway.md",
      executed: "docs/compliance/dpa-railway.pdf",
      party: "Railway Corporation",
      ropaLine: "| Railway Corporation (row 2) |",
    },
    {
      file: "docs/compliance/dpa-cloudflare.md",
      executed: "docs/compliance/dpa-cloudflare.pdf",
      party: "Cloudflare, Inc.",
      ropaLine: "| Cloudflare, Inc. (row 2, the proxy) |",
    },
  ] as const;

  for (const record of RECORDS) {
    describe(record.file, () => {
      const doc = existsSync(resolve(ROOT, record.file))
        ? read(record.file)
        : "";
      const status =
        doc.split("\n").find((line) => line.startsWith("| Status |")) ?? "";
      const ropaLine =
        ropa.split("\n").find((line) => line.startsWith(record.ropaLine)) ?? "";

      it("exists and names the contracting party and RoPA row 2", () => {
        expect(doc).toContain(`| Processor | ${record.party}`);
        expect(doc).toContain("| RoPA row | 2 |");
      });

      it("says filed only when the executed copy is in docs/compliance, and the RoPA agrees", () => {
        const filed = existsSync(resolve(ROOT, record.executed));
        expect(status).toMatch(
          filed
            ? /^\| Status \| \*\*Filed\*\*/u
            : /^\| Status \| \*\*Not filed\*\*/u,
        );
        expect(ropaLine).toContain(filed ? "**Filed**" : "**Not filed**");
        expect(ropaLine).toContain(record.file.replace("docs/compliance/", ""));
      });

      it("puts the counterparty question on the lawyer list and invents no legal conclusion", () => {
        expect(doc).toContain("⚖️ Lawyer");
        expect(doc).toContain("clause 7d");
      });
    });
  }
});

describe("the runbooks (spec 040 §12 steps 6 and 7)", () => {
  const setup = read("docs/runbooks/railway-cloudflare-setup.md");

  it("vercel-setup.md opens by saying it is superseded by the Railway + Cloudflare runbook", () => {
    const vercel = read("docs/runbooks/vercel-setup.md").split("\n");
    expect(vercel[2]).toMatch(
      /^> \*\*Superseded\*\* by `docs\/runbooks\/railway-cloudflare-setup\.md`/u,
    );
  });

  it("the cutover checklist files both DPAs before the DNS step and keeps noindex until TASK-096", () => {
    const checklist = section(setup, "Cutover checklist (spec 040 §12 step 6)");
    const dpa = checklist.indexOf("dpa-railway.md");
    const dns = checklist.indexOf("**DNS.**");
    expect(dpa).toBeGreaterThan(-1);
    expect(dns).toBeGreaterThan(dpa);
    expect(checklist).toContain(
      "`noindex` stays. Lifting it is TASK-096, on a different day",
    );
    expect(checklist).toContain("`pnpm railway:check` exits 0");
  });

  it("the rollback section has the three exact routes: image, release branch, DNS", () => {
    const rollback = section(setup, "Rollback");
    for (const heading of [
      "### R1. A bad deploy: redeploy the previous image",
      "### R2. Move `release` back",
      "### R3. Cloudflare in the way: take the proxy out",
    ]) {
      expect(rollback, heading).toContain(heading);
    }
    expect(rollback).toContain(
      "pnpm release:rollback --to <previous-release-sha> --expect <bad-sha>",
    );
  });

  it("names the private R2 bucket next to the two others", () => {
    const r2 = section(setup, "R2 buckets (ADR-0015, spec 006 §2.6)");
    for (const key of ["R2_BUCKET", "R2_BACKUPS_BUCKET", "R2_PRIVATE_BUCKET"]) {
      expect(r2, key).toContain(`\`${key}\``);
    }
  });
});
