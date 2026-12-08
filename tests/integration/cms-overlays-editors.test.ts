/**
 * T-35 and T-37 (database halves), spec 012b §2.9 (AC-35, AC-37; TASK-304, TASK-305), on a
 * migrated scratch database, each command one admin-context transaction as `app_web`:
 *
 *  - migration `0068` seeds every `locale.*` and `link.*` switch, unset (no scope row), so the
 *    file decides until the founder toggles one;
 *  - turning `link.terms` on while its page does not exist is refused, writes no scope row,
 *    re-reads nothing and purges nothing; with the page present it writes one row, re-reads the
 *    switches, then purges the switch's tag set once, the sitemaps among them;
 *  - a raw `reviewed = true` on `category_translation`, `addon_translation` or
 *    `occasion_translation` raises `REVIEW_DIRECT_WRITE`; under `app.allow_review_write` but with
 *    no `approved` ledger row it raises `REVIEW_WITHOUT_ATTESTATION`; with the row for the current
 *    hash, written in the same transaction, it passes; a later text edit un-reviews the row.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  LINK_OVERLAY_FLAGS,
  LOCALE_OVERLAY_FLAGS,
} from "../../src/config/feature-flags.ts";
import { createLogger } from "../../src/lib/logger.ts";
import { NO_SCOPE_ROW, toggleFlag } from "../../src/modules/admin/flags.ts";
import { siteOverlayMissing } from "../../src/modules/admin/overlays.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

describe.skipIf(server.url === undefined)(
  `T-35, T-37: switches and the copy review guard${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AdminRunner;
    let founder: string;
    const log = createLogger({ write: () => undefined });

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "cmsoverlays");
      run = (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      founder = randomUUID();
      await scratch.sql`INSERT INTO users (id, email) VALUES (${founder}, 'founder@example.test')`;
      await scratch.sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${founder}, 'Founder Test')`;
      await scratch.sql`INSERT INTO user_role (user_id, role) VALUES (${founder}, 'admin')`;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("seeds every switch with no scope row", async () => {
      const keys = [...LOCALE_OVERLAY_FLAGS, ...LINK_OVERLAY_FLAGS].map(
        (flag) => flag.key,
      );
      const rows = await scratch.sql<{ key: string }[]>`
        SELECT key FROM feature_flag WHERE key = ANY(${keys}) ORDER BY key`;
      expect(rows.map((row) => row.key)).toEqual([...keys].sort());
      const [scopes] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM feature_flag_scope
        WHERE flag_key LIKE 'locale.%' OR flag_key LIKE 'link.%'`;
      expect(scopes?.n).toBe(0);
    });

    async function toggleTerms(
      exists: boolean,
      enabled: "on" | "off",
      version: string,
    ) {
      const calls: string[] = [];
      const result = await toggleFlag(
        { userId: founder, requestId: randomUUID(), roles: ["admin"] },
        {
          key: "link.terms",
          scopeKind: "global",
          scopeRef: "*",
          enabled,
          version,
        },
        {
          run,
          log,
          readiness: (_db, key) =>
            siteOverlayMissing(key, () => Promise.resolve(exists)),
          refreshOverlay: () => {
            calls.push("refresh");
            return Promise.resolve();
          },
          invalidate: (tags) => {
            calls.push(
              `invalidate:${tags.includes("sitemap") ? "sitemap" : "none"}`,
            );
            return Promise.resolve();
          },
        },
      );
      return { result, calls };
    }

    /**
     * The scope row and its version as the admin form carries it. `drizzleOver` installs drizzle's
     * pass-through timestamp parsers on this client, so `updated_at` arrives as Postgres text, not
     * a `Date` (TASK-434); `Date` parsing it gives the form's millisecond ISO string either way.
     */
    async function termsRow() {
      const [row] = await scratch.sql<
        { enabled: boolean; updated_at: Date | string }[]
      >`
        SELECT enabled, updated_at FROM feature_flag_scope
        WHERE flag_key = 'link.terms' AND scope = 'global' AND scope_ref = '*'`;
      return row === undefined
        ? undefined
        : {
            enabled: row.enabled,
            version: new Date(row.updated_at).toISOString(),
          };
    }

    it("refuses link.terms on while its page does not exist, and writes nothing", async () => {
      const off = await toggleTerms(true, "off", NO_SCOPE_ROW);
      expect(off.result).toMatchObject({
        ok: true,
        changed: true,
        enabled: false,
      });
      const before = await termsRow();
      const { result, calls } = await toggleTerms(
        false,
        "on",
        before?.version ?? "",
      );
      expect(result).toEqual({
        ok: false,
        reason: "not_ready",
        missing: ["link.target_missing"],
      });
      expect(calls).toEqual([]);
      expect((await termsRow())?.enabled).toBe(false);
    });

    it("turns link.terms on once its page exists: re-read first, then one purge", async () => {
      const before = await termsRow();
      const { result, calls } = await toggleTerms(
        true,
        "on",
        before?.version ?? "",
      );
      expect(result).toMatchObject({ ok: true, changed: true, enabled: true });
      expect(calls).toEqual(["refresh", "invalidate:sitemap"]);
      expect((await termsRow())?.enabled).toBe(true);
    });

    describe("the copy review guard", () => {
      let categoryId: string;
      beforeAll(async () => {
        // A migrated scratch database holds no locale rows; the translation's key needs `en`.
        await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English')
                          ON CONFLICT DO NOTHING`;
        const [category] = await scratch.sql<{ id: string }[]>`
          INSERT INTO category (key, kind) VALUES ('guard_test', 'productType') RETURNING id`;
        categoryId = category?.id ?? "";
        await scratch.sql`
          INSERT INTO category_translation (category_id, locale_code, name, slug)
          VALUES (${categoryId}, 'en', 'Guard test', 'guard-test')`;
      });

      it("refuses a raw reviewed = true", async () => {
        await expect(
          scratch.sql`UPDATE category_translation SET reviewed = true WHERE category_id = ${categoryId}`,
        ).rejects.toThrow(/REVIEW_DIRECT_WRITE/u);
      });

      it("refuses it under the session flag without an approved ledger row", async () => {
        await expect(
          scratch.sql.begin(async (tx) => {
            await tx`SELECT set_config('app.allow_review_write', 'on', true)`;
            await tx`UPDATE category_translation SET reviewed = true WHERE category_id = ${categoryId}`;
          }),
        ).rejects.toThrow(/REVIEW_WITHOUT_ATTESTATION/u);
      });

      it("passes with this transaction's approved row for the current hash; an edit un-reviews", async () => {
        await scratch.sql.begin(async (tx) => {
          const [hash] = await tx<{ h: string }[]>`
            SELECT review_subject_hash('category_translation', 'guard_test', 'en') AS h`;
          await tx`
            INSERT INTO review_attestation (subject_kind, subject_ref, locale_code, value_hash,
              decision, attester_name, channel)
            VALUES ('category_translation', 'guard_test', 'en', ${hash?.h ?? ""}, 'approved',
              'Founder Test', 'import')`;
          await tx`SELECT set_config('app.allow_review_write', 'on', true)`;
          await tx`UPDATE category_translation SET reviewed = true WHERE category_id = ${categoryId}`;
        });
        await scratch.sql`UPDATE category_translation SET name = 'Guard test 2' WHERE category_id = ${categoryId}`;
        const [row] = await scratch.sql<{ reviewed: boolean }[]>`
          SELECT reviewed FROM category_translation WHERE category_id = ${categoryId}`;
        expect(row?.reviewed).toBe(false);
      });
    });
  },
);
