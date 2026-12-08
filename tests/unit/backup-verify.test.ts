/**
 * T-25 (unit half) — the backup keys, the newest-dump choice, the count comparison and the CLI's
 * arguments (spec 002 AC-25; TASK-028). The restore itself is the integration half
 * (`tests/integration/backup-restore.test.ts`) and the workflow's dry run.
 */
import { describe, expect, it } from "vitest";

import {
  BACKUP_VERIFY_TABLES,
  BackupManifest,
  backupObjectKey,
  compareCounts,
  manifestKey,
  newestDumpKey,
  type RowCounts,
} from "../../src/jobs/backup-verify";
import { listingKeys, parseBackupArgs } from "../../scripts/db-backup";

const COUNTS: RowCounts = {
  country: 8,
  product: 84,
  country_price: 672,
  fulfillment_partner: 24,
  order_transition: 31,
};

describe("backup keys (AC-25: backups/YYYY/MM/DD/)", () => {
  it("names the dump by its UTC date path and second", () => {
    expect(
      backupObjectKey("backups", new Date("2026-12-08T02:31:07.450Z")),
    ).toBe("backups/2026/12/08/flowers-overseas-20261208T023107Z.dump");
  });

  it("uses the UTC date, not the local one, across midnight", () => {
    expect(
      backupObjectKey("backups-test", new Date("2026-12-31T23:59:59+01:00")),
    ).toBe("backups-test/2026/12/31/flowers-overseas-20261231T225959Z.dump");
  });

  it("puts the manifest beside its dump", () => {
    expect(
      manifestKey("backups/2026/12/08/flowers-overseas-20261208T023107Z.dump"),
    ).toBe(
      "backups/2026/12/08/flowers-overseas-20261208T023107Z.manifest.json",
    );
  });
});

describe("newestDumpKey", () => {
  const keys = [
    "backups/2026/12/07/flowers-overseas-20261207T023000Z.dump",
    "backups/2026/12/08/flowers-overseas-20261208T023000Z.manifest.json",
    "backups/2026/12/08/flowers-overseas-20261208T023000Z.dump",
    "backups/2026/11/30/flowers-overseas-20261130T023000Z.dump",
    "backups-test/2026/12/09/flowers-overseas-20261209T010000Z.dump",
    "backups/2026/12/09/notes.txt",
  ];

  it("picks the newest dump under the prefix and ignores manifests and strays", () => {
    expect(newestDumpKey(keys, "backups")).toBe(
      "backups/2026/12/08/flowers-overseas-20261208T023000Z.dump",
    );
  });

  it("keeps the test prefix apart", () => {
    expect(newestDumpKey(keys, "backups-test")).toBe(
      "backups-test/2026/12/09/flowers-overseas-20261209T010000Z.dump",
    );
  });

  it("answers null for an empty listing", () => {
    expect(newestDumpKey([], "backups")).toBeNull();
  });
});

describe("compareCounts (AC-25's five tables)", () => {
  it("names the five tables of the AC", () => {
    expect(BACKUP_VERIFY_TABLES).toEqual([
      "country",
      "product",
      "country_price",
      "fulfillment_partner",
      "order_transition",
    ]);
  });

  it("passes when every count matches", () => {
    expect(compareCounts(COUNTS, { ...COUNTS })).toEqual([]);
  });

  it("names the one table that lost rows", () => {
    expect(compareCounts(COUNTS, { ...COUNTS, product: 83 })).toEqual([
      { table: "product", expected: 84, restored: 83 },
    ]);
  });

  it("fails an empty restore even when the manifest says empty", () => {
    expect(
      compareCounts(
        { ...COUNTS, order_transition: 0 },
        { ...COUNTS, order_transition: 0 },
      ),
    ).toEqual([{ table: "order_transition", expected: 0, restored: 0 }]);
  });
});

describe("BackupManifest", () => {
  const valid = {
    objectKey: "backups/2026/12/08/flowers-overseas-20261208T023107Z.dump",
    createdAt: "2026-12-08T02:31:07.450Z",
    counts: COUNTS,
  };

  it("accepts a manifest the workflow writes", () => {
    expect(BackupManifest.parse(valid)).toEqual(valid);
  });

  it("refuses a key outside the backup prefixes", () => {
    expect(() =>
      BackupManifest.parse({ ...valid, objectKey: "media/x.dump" }),
    ).toThrow();
  });

  it("refuses a missing table count", () => {
    const partial: Record<string, number> = { ...COUNTS };
    delete partial["product"];
    expect(() => BackupManifest.parse({ ...valid, counts: partial })).toThrow();
  });
});

describe("db:backup arguments", () => {
  it("defaults to the backups prefix and to recording", () => {
    expect(parseBackupArgs(["manifest"])).toEqual({
      command: "manifest",
      prefix: "backups",
      record: true,
    });
  });

  it("reads verify's manifest, the test prefix and --no-record", () => {
    expect(
      parseBackupArgs([
        "verify",
        "--manifest",
        "m.json",
        "--prefix",
        "backups-test",
        "--no-record",
      ]),
    ).toEqual({
      command: "verify",
      prefix: "backups-test",
      manifest: "m.json",
      record: false,
    });
  });

  it.each([
    [[]],
    [["restore"]],
    [["verify"]],
    [["newest", "--prefix", "media"]],
    [["newest", "--prefix"]],
    [["manifest", "--force"]],
  ])("refuses %j", (argv) => {
    expect(() => parseBackupArgs(argv)).toThrow();
  });

  it("takes the key from each listing line", () => {
    expect(
      listingKeys(
        "2026-12-08 02:31:09   1048576 backups/2026/12/08/a.dump\n\nbackups/b.dump\n",
      ),
    ).toEqual(["backups/2026/12/08/a.dump", "backups/b.dump"]);
  });
});
