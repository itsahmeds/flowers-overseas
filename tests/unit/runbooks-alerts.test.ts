/**
 * The alert runbooks against the registry (spec 025 §5.7, §10 T-33 and T-34; AC-33, AC-34;
 * TASK-490).
 *
 *  - the ten runbooks of §5.7 exist, each with the header table (Severity, Detect, Owner, Last
 *    tested) and exactly the sections Symptom, Check, Fix, Contact and After, in that order;
 *  - `alerts.md` has one row per `ALERT_REGISTRY` name plus the heartbeat and Sentry rows, and every
 *    link in it resolves;
 *  - every registry runbook path exists and its anchor resolves (an explicit `id`, a `{#id}` or a
 *    heading whose GitHub slug is the anchor);
 *  - `alerts-setup.md` and `contacts.md` exist and `README.md` lists every runbook here;
 *  - no runbook holds a string the logger's email or phone pattern matches, or a secret's shape.
 *
 * Each check is a pure function over the text, so the fixture cases below prove it goes red on a
 * deleted section, a deleted row and a missing anchor.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { EMAIL_PATTERN, PHONE_PATTERN } from "../../src/lib/logger.ts";
import { ALERT_NAMES, ALERT_REGISTRY } from "../../src/modules/ops/index.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const RUNBOOKS = join(repoRoot, "docs/runbooks");
const read = (file: string): string =>
  readFileSync(join(RUNBOOKS, file), "utf8");

/** §5.7's ten. */
const TEN = [
  "site-down.md",
  "payment-webhook-down.md",
  "payments.md",
  "order-not-accepted.md",
  "routing-exhausted.md",
  "delivery-at-risk.md",
  "jobs-stuck.md",
  "database-limits.md",
  "fx-stale.md",
  "email-deliverability.md",
] as const;
const SECTIONS = ["Symptom", "Check", "Fix", "Contact", "After"];
const HEADER_FIELDS = ["Severity", "Detect", "Owner", "Last tested"];

/** What is wrong with one runbook's shape; empty when nothing is. */
function shapeProblems(text: string): string[] {
  const problems: string[] = [];
  for (const field of HEADER_FIELDS) {
    if (!new RegExp(`^\\| ${field} \\| .+ \\|$`, "mu").test(text)) {
      problems.push(`header field ${field}`);
    }
  }
  const sections = [...text.matchAll(/^## (.+)$/gmu)].map((m) => m[1]);
  if (JSON.stringify(sections) !== JSON.stringify(SECTIONS)) {
    problems.push(`sections ${JSON.stringify(sections)}`);
  }
  return problems;
}

/** GitHub's heading slug: lowercase, punctuation dropped, spaces to hyphens. */
function slug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/gu, "-");
}

/** Every anchor `text` defines. */
function anchorsOf(text: string): Set<string> {
  const anchors = new Set<string>();
  for (const m of text.matchAll(/id="([a-z0-9-]+)"/gu)) anchors.add(m[1] ?? "");
  for (const m of text.matchAll(/\{#([a-z0-9-]+)\}/gu)) anchors.add(m[1] ?? "");
  for (const m of text.matchAll(/^#{1,6} (.+?)(?: \{#[a-z0-9-]+\})?$/gmu)) {
    anchors.add(slug(m[1] ?? ""));
  }
  return anchors;
}

/** `docs/runbooks/<file>.md#<anchor>` targets that do not resolve. */
function unresolved(targets: readonly string[]): string[] {
  return targets.filter((target) => {
    const [path = "", anchor = ""] = target.split("#");
    const file = path.replace(/^docs\/runbooks\//u, "");
    if (!existsSync(join(RUNBOOKS, file))) return true;
    return anchor !== "" && !anchorsOf(read(file)).has(anchor);
  });
}

/** Registry names with no row in the index. */
function missingRows(index: string, names: readonly string[]): string[] {
  return names.filter((name) => !index.includes(`| \`${name}\` |`));
}

const SECRET_SHAPES = [
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}/u,
  /\bwhsec_[A-Za-z0-9]{8,}/u,
  /\bre_[A-Za-z0-9]{16,}/u,
  /\b[aug][a-z0-9]{29}\b/u,
  /hc-ping\.com\/[0-9a-f-]{36}/u,
];

/** Email, phone and secret matches in `text` (the logger's own patterns, AC-34). */
function piiHits(text: string): string[] {
  const hits: string[] = [];
  const email = new RegExp(EMAIL_PATTERN.source, "iu").exec(text);
  if (email !== null) hits.push(`email ${email[0]}`);
  const phone = new RegExp(PHONE_PATTERN.source, "u").exec(text);
  if (phone !== null) hits.push(`phone ${phone[0]}`);
  for (const shape of SECRET_SHAPES) {
    const secret = shape.exec(text);
    if (secret !== null) hits.push(`secret ${secret[0].slice(0, 6)}`);
  }
  return hits;
}

const ALERT_RUNBOOKS = [
  ...TEN,
  "alerts.md",
  "alerts-setup.md",
  "contacts.md",
  "payouts.md",
] as const;

describe("T-33 (AC-33) · the ten runbooks, the index and the registry", () => {
  it.each(TEN)(
    "%s has the header table and exactly Symptom, Check, Fix, Contact, After",
    (file) => {
      expect(shapeProblems(read(file))).toEqual([]);
    },
  );

  it("alerts.md has one row per registry name plus the heartbeat and Sentry rows", () => {
    const index = read("alerts.md");
    expect(missingRows(index, ALERT_NAMES)).toEqual([]);
    expect(index).toMatch(/^\| healthchecks\.io heartbeat lost \|/mu);
    expect(index).toMatch(/^\| Sentry issue rule \|/mu);
  });

  it("every registry runbook path exists and its anchor resolves", () => {
    expect(
      unresolved(ALERT_NAMES.map((name) => ALERT_REGISTRY[name].runbook)),
    ).toEqual([]);
  });

  it("every link in alerts.md resolves", () => {
    const links = [
      ...read("alerts.md").matchAll(/\]\(([a-z0-9-]+\.md(?:#[a-z0-9-]+)?)\)/gu),
    ].map((m) => `docs/runbooks/${m[1] ?? ""}`);
    expect(links.length).toBeGreaterThan(ALERT_NAMES.length);
    expect(unresolved(links)).toEqual([]);
  });

  it("goes red on a deleted section, a deleted row and a missing anchor (fixture copies)", () => {
    const runbook = read("site-down.md");
    expect(shapeProblems(runbook.replace(/^## Contact\n/mu, ""))).not.toEqual(
      [],
    );
    const index = read("alerts.md");
    expect(
      missingRows(index.replace(/^\| `site\.down` \|.*\n/mu, ""), ALERT_NAMES),
    ).toEqual(["site.down"]);
    expect(
      anchorsOf(runbook.replace('id="site-down"', 'id="gone"')).has(
        "site-down",
      ),
    ).toBe(false);
    expect(unresolved(["docs/runbooks/site-down.md#no-such-anchor"])).toEqual([
      "docs/runbooks/site-down.md#no-such-anchor",
    ]);
  });
});

describe("T-34 (AC-34) · setup, contacts, the README and no personal data or secrets", () => {
  it("alerts-setup.md and contacts.md exist and README.md lists every alert runbook", () => {
    const readme = read("README.md");
    for (const file of ALERT_RUNBOOKS) {
      expect(existsSync(join(RUNBOOKS, file)), file).toBe(true);
      expect(readme, file).toContain(`](${file})`);
    }
  });

  it.each(readdirSync(RUNBOOKS).filter((f) => f.endsWith(".md")))(
    "%s holds no email, phone or secret",
    (file) => {
      expect(piiHits(read(file))).toEqual([]);
    },
  );

  it("the scan finds a planted email, phone and key", () => {
    expect(piiHits("write to ops@example.test")).toHaveLength(1);
    expect(piiHits("call +48 600 123 456")).toHaveLength(1);
    expect(piiHits(`key ${"sk_live_"}abcdefgh1234`)).toHaveLength(1);
  });
});
