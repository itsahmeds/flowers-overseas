/**
 * T-30, T-32 database half (spec 012b §2.9, AC-30, AC-32; TASK-302): migration `0057`'s
 * `review_file_heads()` gives the build exactly the index the ledger file gives, the newest row
 * per repository subject, readable by the build login and never the attester's name.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  readIndexFromDatabase,
  runImport,
} from "../../scripts/attestations-import.ts";
import {
  type LedgerEntry,
  LedgerEntrySchema,
  fileTextHash,
} from "../../src/modules/i18n/attestation.ts";
import { fileReviewIndexFileOf } from "../../src/modules/i18n/file-review.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const entry = (overrides: Partial<LedgerEntry>): LedgerEntry =>
  LedgerEntrySchema.parse({
    subjectKind: "message",
    subjectRef: "nav.search.label",
    localeCode: "pl",
    valueHash: fileTextHash("message", "Szukaj"),
    sourceHash: fileTextHash("message", "Search"),
    decision: "approved",
    attesterName: "Native Reviewer",
    attestedAt: "2026-10-01T10:00:00.000Z",
    channel: "import",
    ...overrides,
  });

const ENTRIES: readonly LedgerEntry[] = [
  entry({}),
  // A newer decision on the same subject wins.
  entry({
    decision: "rejected",
    valueHash: fileTextHash("message", "Szukaj"),
    attestedAt: "2026-10-02T10:00:00.000Z",
  }),
  entry({
    subjectKind: "corridor_file",
    subjectRef: "content/corridors/en/pl-guide.md",
    localeCode: "en",
    valueHash: fileTextHash("corridor_file", "---\nh1: x\n---\n"),
    sourceHash: null,
  }),
  // A photo is not a repository subject.
  entry({
    subjectKind: "media_asset",
    subjectRef: "1".repeat(64),
    localeCode: null,
    valueHash: "1".repeat(64),
    sourceHash: null,
  }),
];

describe.skipIf(server.url === undefined)(
  `review_file_heads() (spec 012b AC-30, AC-32)${server.url === undefined ? ` — skipped: ${server.reason}` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "filereview");
      await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English'), ('pl', 'pl-PL', 'Polski')`;
      await runImport(scratch.sql, { entries: ENTRIES, unreviewed: [] });
    });

    afterAll(async () => {
      await scratch.drop();
    });

    it("gives the index the ledger file gives: newest row per repository subject, no name", async () => {
      const index = await readIndexFromDatabase(scratch.url);
      expect(index).toStrictEqual(fileReviewIndexFileOf(ENTRIES));
      expect(index.heads.map((head) => head.slice(0, 3))).toStrictEqual([
        ["corridor_file", "content/corridors/en/pl-guide.md", "en"],
        ["message", "nav.search.label", "pl"],
      ]);
      expect(index.heads[1]?.[5]).toBe("rejected");
      expect(JSON.stringify(index)).not.toContain("Native Reviewer");
    });

    it("is executable by the build login and the runtime, and by nobody else", async () => {
      const grants = await scratch.sql<{ grantee: string }[]>`
        SELECT grantee FROM information_schema.routine_privileges
        WHERE routine_name = 'review_file_heads' AND privilege_type = 'EXECUTE'
          AND grantee NOT IN ('app_owner')
        ORDER BY grantee`;
      expect(grants.map((row) => row.grantee)).toStrictEqual([
        "app_build",
        "app_web",
      ]);
    });
  },
);
