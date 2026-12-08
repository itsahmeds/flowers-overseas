/**
 * Spec 020a AC-33 (T-34; TASK-362): the records the spec's last task carries.
 *
 *  - `docs/runbooks/admin.md` has the four sections "Reroute an order", "Cancel an order",
 *    "Refund an order", "Resend an email", and its cancel section quotes the two buyer sentences
 *    exactly as the `en` catalogue holds them (spec 020a §13 Q1);
 *  - `docs/compliance/ropa.md` has the `admin_order_action` record with its 3-year retention,
 *    the same period as the table's `retention_policy` row in migration `0031`.
 *
 * `pnpm codebase:map --check`, the third part of AC-33, is a gate of its own.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string): string =>
  readFileSync(resolve(process.cwd(), path), "utf8");

/** The body of `## {heading}` up to the next `## `, or null when the heading is absent. */
function section(text: string, heading: string): string | null {
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start === -1) return null;
  const body = text.slice(start + heading.length + 5);
  const end = body.indexOf("\n## ");
  return end === -1 ? body : body.slice(0, end);
}

/** One RoPA row by its number. */
function ropaRow(ropa: string, n: number): string {
  return (
    ropa.split("\n").find((line) => line.startsWith(`| ${String(n)} | `)) ?? ""
  );
}

describe("docs/runbooks/admin.md (AC-33)", () => {
  const runbook = read("docs/runbooks/admin.md");

  it.each([
    "Reroute an order",
    "Cancel an order",
    "Refund an order",
    "Resend an email",
  ])("has the section %s", (heading) => {
    expect(section(runbook, heading)?.trim().length ?? 0).toBeGreaterThan(200);
  });

  it("the cancel section quotes the buyer's two sentences as the catalogue holds them", () => {
    const messages = JSON.parse(read("messages/en.json")) as {
      tracking: { cancelled: { byBuyer: string; byUs: string } };
    };
    // Markdown wraps lines: compare with every run of whitespace as one space.
    const cancel = (section(runbook, "Cancel an order") ?? "").replace(
      /\s+/gu,
      " ",
    );
    expect(cancel).toContain(
      `**The buyer asked**: the buyer phoned or wrote to cancel. They read "${messages.tracking.cancelled.byBuyer}"`,
    );
    expect(cancel).toContain(
      `**No florist can make it** or **Other** (with a note): they read "${messages.tracking.cancelled.byUs}"`,
    );
  });
});

describe("docs/compliance/ropa.md (AC-33)", () => {
  const row = ropaRow(read("docs/compliance/ropa.md"), 56);

  it("row 56 is the admin_order_action record, with no personal field", () => {
    expect(row).toContain(
      "**Admin order actions: the `admin_order_action` record**",
    );
    expect(row).toContain("**No name, email, phone, address or note**");
  });

  it("keeps it 3 years, the period of the table's retention_policy row", () => {
    expect(row).toContain("| **3 years** after the row was written");
    const migration = read("db/migrations/0031_admin_order_actions.sql");
    expect(migration).toMatch(
      /VALUES \('admin_order_action', 'admin_order_action', '[^']+', 1095, 'delete',/u,
    );
  });
});
