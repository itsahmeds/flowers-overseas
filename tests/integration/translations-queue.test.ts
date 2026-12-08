/**
 * T-33 database half (spec 012b §2.9, AC-33; TASK-303): on a scratch Postgres 16, a reviewer
 * holding `pl` sees the fixture locale's counts per kind, Approve and Request change write the
 * expected ledger rows through `attest()` (hashed from the deployed text, audited), the refusals
 * write nothing, and `pnpm i18n:requests` reads the open request back.
 *
 * `reviewTranslation` and `translationQueue` run through the real `withAdminContext` of
 * `src/lib/db.ts`, pointed at the scratch database; only the deployed text is a fixture.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readRequestRows } from "../../scripts/attestations-import.ts";
import { openRequests } from "../../scripts/i18n-requests.ts";
import { fileTextHash } from "../../src/modules/i18n/attestation.ts";
import type { RepositoryText } from "../../src/modules/i18n/translation-queue.ts";
import { unique } from "./support/rows.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";

const target = vi.hoisted(() => ({ url: "" }));
vi.mock("@/lib/env", () => ({
  get env() {
    return { DATABASE_URL: target.url };
  },
}));
vi.mock("@/lib/sentry", () => ({ captureGuardError: () => undefined }));

const server = await probeLocalServer();

async function user(
  sql: Sql,
  name: string,
  roles: readonly string[],
  locales: readonly string[],
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO users (email) VALUES (${`${unique("translator")}@example.test`}) RETURNING id`;
  const id = row?.id ?? "";
  await sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${id}, ${name})`;
  for (const role of roles) {
    await sql`INSERT INTO user_role (user_id, role) VALUES (${id}, ${role})`;
  }
  for (const locale of locales) {
    await sql`INSERT INTO reviewer_locale (user_id, locale_code) VALUES (${id}, ${locale})`;
  }
  return id;
}

/** The fixture locale's deployed text: three strings, one guide, one page. */
const TEXTS: readonly RepositoryText[] = [
  {
    kind: "message",
    ref: "nav.search",
    locale: "pl",
    text: "Szukaj",
    sourceText: "Search",
    machine: true,
  },
  {
    kind: "message",
    ref: "nav.basket",
    locale: "pl",
    text: "Koszyk «{count}» 🌹",
    sourceText: "Basket «{count}» 🌹",
    machine: true,
  },
  {
    kind: "message",
    ref: "nav.help",
    locale: "pl",
    text: "Pomoc",
    sourceText: "Help",
    machine: true,
  },
  {
    kind: "corridor_file",
    ref: "content/corridors/pl/de-guide.md",
    locale: "pl",
    text: '---\nh1: "Kwiaty do Niemiec"\n---\nTreść',
    sourceText: '---\nh1: "Flowers to Germany"\n---\nBody',
    machine: false,
  },
  {
    kind: "info_page_file",
    ref: "content/pages/pl/about.md",
    locale: "pl",
    text: '---\nh1: "O nas"\nsource: machine\n---\n',
    sourceText: '---\nh1: "About us"\n---\n',
    machine: true,
  },
];

const texts = (locale: string): readonly RepositoryText[] =>
  locale === "pl" ? TEXTS : [];

describe.skipIf(server.url === undefined)(
  `the translations queue (spec 012b AC-33)${server.url === undefined ? ` — skipped: ${server.reason}` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let native: string;
    let founder: string;
    let admin: typeof import("../../src/modules/admin/translations.ts");

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "translations");
      target.url = scratch.url;
      await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES
                  ('en', 'en', 'English'), ('pl', 'pl-PL', 'Polski')
                ON CONFLICT DO NOTHING`;
      native = await user(scratch.sql, "Native Reviewer", ["content"], ["pl"]);
      founder = await user(scratch.sql, "Founder Test", ["admin"], ["en"]);
      // One imported approval: the guide shows as "imported, not re-read".
      await scratch.sql`INSERT INTO review_attestation (subject_kind, subject_ref, locale_code,
                    value_hash, source_hash, decision, attester_name, channel, attested_at)
                  VALUES ('corridor_file', 'content/corridors/pl/de-guide.md', 'pl',
                    ${fileTextHash("corridor_file", TEXTS[3]?.text ?? "")},
                    ${fileTextHash("corridor_file", TEXTS[3]?.sourceText ?? "")},
                    'approved', 'transcribed by TASK-091', 'import', '2026-10-15T00:00:00Z')`;
      await Promise.all([
        import("@/lib/db"),
        import("@/modules/admin"),
        import("@/lib/logger"),
      ]);
      admin = await import("../../src/modules/admin/translations.ts");
    }, 120_000);

    afterAll(async () => {
      await scratch.drop();
    });

    const ledger = (ref: string) =>
      scratch.sql<
        {
          decision: string;
          value_hash: string;
          source_hash: string | null;
          channel: string;
          attester_user_id: string | null;
          attester_name: string;
          note: string | null;
          suggested_text: string | null;
        }[]
      >`SELECT decision, value_hash, source_hash, channel, attester_user_id, attester_name, note,
               suggested_text
          FROM review_attestation WHERE subject_ref = ${ref} AND locale_code = 'pl'
         ORDER BY attested_at, id`;

    it("shows the fixture's counts per kind to a reviewer holding pl", async () => {
      const view = await admin.translationQueue(
        { userId: native },
        { page: 1 },
        { texts },
      );
      expect(view.locale).toBe("pl");
      expect(view.mayDecide).toBe(true);
      expect(view.counts).toEqual({
        message: { changes_requested: 0, unreviewed: 3, stale: 0, imported: 0 },
        corridor_file: {
          changes_requested: 0,
          unreviewed: 0,
          stale: 0,
          imported: 1,
        },
        info_page_file: {
          changes_requested: 0,
          unreviewed: 1,
          stale: 0,
          imported: 0,
        },
      });
    });

    it("Approve writes one admin row bound to the deployed text, audited, and the subject leaves the queue", async () => {
      const result = await admin.reviewTranslation(
        { userId: native, requestId: "it-approve" },
        {
          kind: "message",
          ref: "nav.basket",
          locale: "pl",
          decision: "approved",
          valueHash: fileTextHash("message", "Koszyk «{count}» 🌹"),
        },
        { texts },
      );
      expect(result).toEqual({ ok: true });
      const rows = await ledger("nav.basket");
      expect(rows).toEqual([
        {
          decision: "approved",
          value_hash: fileTextHash("message", "Koszyk «{count}» 🌹"),
          source_hash: fileTextHash("message", "Basket «{count}» 🌹"),
          channel: "admin",
          attester_user_id: native,
          attester_name: "Native Reviewer",
          note: null,
          suggested_text: null,
        },
      ]);
      const audit = await scratch.sql<{ action: string }[]>`
        SELECT action FROM audit_log
         WHERE entity_table = 'review_attestation' AND request_id = 'it-approve'`;
      expect(audit.map((row) => row.action)).toEqual(["review.approved"]);
      const view = await admin.translationQueue(
        { userId: native },
        { kind: "message", page: 1 },
        { texts },
      );
      expect(view.items.map((item) => item.ref)).toEqual([
        "nav.search",
        "nav.help",
      ]);
    });

    it("the same string approved twice: two rows, still reviewed once in the queue", async () => {
      const again = await admin.reviewTranslation(
        { userId: native },
        {
          kind: "message",
          ref: "nav.basket",
          locale: "pl",
          decision: "approved",
          valueHash: fileTextHash("message", "Koszyk «{count}» 🌹"),
        },
        { texts },
      );
      expect(again).toEqual({ ok: true });
      expect(await ledger("nav.basket")).toHaveLength(2);
      const view = await admin.translationQueue(
        { userId: native },
        { page: 1 },
        { texts },
      );
      expect(view.counts.message.unreviewed).toBe(2);
    });

    it("Request change writes the note and the suggested text; i18n:requests prints it", async () => {
      const result = await admin.reviewTranslation(
        { userId: native },
        {
          kind: "message",
          ref: "nav.search",
          locale: "pl",
          decision: "changes_requested",
          valueHash: fileTextHash("message", "Szukaj"),
          note: "Za formalne",
          suggestedText: "Szukaj teraz",
        },
        { texts },
      );
      expect(result).toEqual({ ok: true });
      expect(await ledger("nav.search")).toMatchObject([
        {
          decision: "changes_requested",
          note: "Za formalne",
          suggested_text: "Szukaj teraz",
          channel: "admin",
        },
      ]);
      const view = await admin.translationQueue(
        { userId: native },
        { kind: "message", status: "changes_requested", page: 1 },
        { texts },
      );
      expect(view.items.map((item) => [item.ref, item.request])).toEqual([
        ["nav.search", { note: "Za formalne", suggestedText: "Szukaj teraz" }],
      ]);
      const { open, applied } = openRequests(
        await readRequestRows(scratch.url),
        TEXTS,
      );
      expect(applied).toBe(0);
      expect(open).toEqual([
        {
          kind: "message",
          ref: "nav.search",
          locale: "pl",
          note: "Za formalne",
          suggestedText: "Szukaj teraz",
        },
      ]);
    });

    it("refusals write nothing: text changed after reading, a removed key, a locale not held, no note", async () => {
      const before = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM review_attestation`;
      const cases: [string, unknown, string][] = [
        [
          native,
          {
            kind: "message",
            ref: "nav.help",
            locale: "pl",
            decision: "approved",
            valueHash: fileTextHash("message", "Pomoc!"),
          },
          "stale_hash",
        ],
        [
          native,
          {
            kind: "message",
            ref: "nav.removed",
            locale: "pl",
            decision: "approved",
            valueHash: fileTextHash("message", "Usunięte"),
          },
          "unknown_subject",
        ],
        [
          founder,
          {
            kind: "message",
            ref: "nav.help",
            locale: "pl",
            decision: "approved",
            valueHash: fileTextHash("message", "Pomoc"),
          },
          "locale_not_granted",
        ],
        [
          native,
          {
            kind: "message",
            ref: "nav.help",
            locale: "pl",
            decision: "changes_requested",
            valueHash: fileTextHash("message", "Pomoc"),
          },
          "note_required",
        ],
      ];
      for (const [userId, input, reason] of cases) {
        expect(
          await admin.reviewTranslation({ userId }, input, { texts }),
        ).toEqual({ ok: false, reason });
      }
      const after = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM review_attestation`;
      expect(after[0]?.n).toBe(before[0]?.n);
    });

    it("without the deployment's text lookup a repository subject cannot be approved", async () => {
      const { attest } = await import("../../src/modules/i18n/db/ledger.ts");
      const outcome = await attest({
        channel: "admin",
        input: {
          userId: native,
          subject: { kind: "message", ref: "nav.help", locale: "pl" },
          decision: "approved",
          valueHash: fileTextHash("message", "Pomoc"),
        },
      });
      expect(outcome).toMatchObject({ ok: false, refusal: "unknown_subject" });
    });
  },
);
