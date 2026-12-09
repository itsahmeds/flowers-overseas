/**
 * T-18, integration half (spec 044 §2.9, AC-18; TASK-324): the cover on a migrated scratch
 * database, through the real commands and the public read.
 *
 *  - `createPost` refuses a pending, a rejected and a product cover with `blog/cover-asset`, and a
 *    file-name alt text with `blog/cover-alt`, writing nothing; an approved `context` cover saves.
 *  - `readPublishedPosts` as `app_web` returns the published cover's source and variants, and no
 *    cover asset while it has no derived variant (so nothing renders).
 *  - The editor's cover field and picker (TASK-563): `blogCoverFacts` reads an attached asset's
 *    review state, what it shows and its source, and nothing for one that is gone;
 *    `blogCoverChoices` offers exactly the approved, derived `context` and `brand` assets.
 */
import { randomUUID } from "node:crypto";

import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  approveRevision,
  type BlogDeps,
  createAuthor,
  createPost,
  publishPost,
} from "../../src/modules/content/blog/db/commands.ts";
import {
  blogCoverChoices,
  blogCoverFacts,
} from "../../src/modules/content/blog/db/admin.ts";
import { readPublishedPosts } from "../../src/modules/content/blog/db/provider.ts";
import type { BlogLinkTargets } from "../../src/modules/content/blog/markdown.ts";
import {
  BLOG_LINK_REFS,
  blogBody,
  blogRevisionFields,
} from "../fixtures/blog.ts";
import { unique } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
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
const dialect = new PgDialect();

const targets: BlogLinkTargets = {
  pathOf: (ref) =>
    Promise.resolve(
      (BLOG_LINK_REFS as readonly string[]).includes(`fo:${ref.kind}/${ref.id}`)
        ? `/en/x/${ref.id.toLowerCase()}`
        : null,
    ),
};
const deps: Partial<BlogDeps> = { targets, guideText: () => undefined };

const ALT = "A flower market street in Kraków at dusk";

interface AssetOptions {
  readonly state: "pending" | "approved" | "rejected";
  readonly depicts: "context" | "brand" | "product";
  readonly variants: boolean;
}

/** One uploaded photo in `state`, its review written through a ledger row, with its variants. */
async function asset(sql: Sql, options: AssetOptions): Promise<string> {
  const id = randomUUID();
  const checksum = randomUUID().replaceAll("-", "").padEnd(64, "0");
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO media_asset (id, kind, bucket, object_key, mime, width, height, bytes,
                               checksum_sha256, visibility, source, depicts, exif_stripped)
      VALUES (${id}, ${options.depicts === "product" ? "product" : "brand"}, 'fo-media-test',
              ${`originals/brand/${id}`}, 'image/jpeg', 1200, 800, 48213, ${checksum},
              'public', 'ai', ${options.depicts}, true)`;
    if (options.state !== "pending") {
      await tx`
        INSERT INTO review_attestation (subject_kind, subject_ref, value_hash, decision,
                                        attester_name, channel)
        VALUES ('media_asset', ${checksum}, ${checksum}, ${options.state}, 'Test Reviewer',
                'import')`;
      await tx`SELECT set_config('app.allow_review_write', 'on', true)`;
      await tx`
        UPDATE media_asset
           SET review_state = ${options.state}, reviewed_by = 'Test Reviewer',
               reviewed_at = now()
         WHERE id = ${id}`;
    }
    if (options.variants) {
      for (const [width, format] of [
        [384, "avif"],
        [384, "webp"],
        [828, "avif"],
        [828, "webp"],
      ] as const) {
        await tx`
          INSERT INTO media_variant (media_asset_id, variant, object_key, format, width, height,
                                     bytes, checksum_sha256)
          VALUES (${id}, ${String(width)}, ${`context/${id}/${String(width)}.${format}`},
                  ${format}, ${width}, ${(width * 2) / 3}, 9000, ${"b".repeat(64)})`;
      }
    }
  });
  return id;
}

/** `readPublishedPosts`' reader as the public role, in one rolled-back transaction. */
function publicReader(sql: Sql) {
  return <T>(
    fn: (db: { execute(query: SQL): Promise<unknown> }) => Promise<T>,
  ): Promise<T> =>
    rolledBack(sql, async (tx) => {
      await asApp(tx, { role: "public" });
      return fn({
        execute: async (query: SQL) => {
          const compiled = dialect.sqlToQuery(query);
          return tx.unsafe(compiled.sql, compiled.params as never[]);
        },
      });
    });
}

describe.skipIf(server.url === undefined)(
  `the blog cover (spec 044 AC-18)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let founder: string;
    let author: string;

    /** `createPost` with this cover; the slug is fresh each time. */
    async function create(
      slug: string,
      coverMediaId: string,
      coverAlt: string = ALT,
    ) {
      return createPost(
        {
          userId: founder,
          locale: "en",
          slug,
          authorId: author,
          countries: ["PL"],
          occasions: ["name_day"],
          revision: blogRevisionFields({
            bodyMd: blogBody(slug.length),
            coverMediaId,
            coverAlt,
          }),
        },
        deps,
      );
    }

    async function postCount(slug: string): Promise<number> {
      const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM blog_post WHERE slug = ${slug}`;
      return row?.n ?? 0;
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "blogcover");
      target.url = scratch.url;
      const sql = scratch.sql;
      await sql`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English')
                ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2)
                ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
                VALUES ('PL', 'PLN', 2300, 'Europe/Warsaw') ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO occasion (key, kind) VALUES ('name_day', 'evergreen')
                ON CONFLICT DO NOTHING`;
      const [user] = await sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES (${`${unique("cover")}@example.test`}) RETURNING id`;
      founder = user?.id ?? "";
      await sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${founder}, 'Founder Test')`;
      await sql`INSERT INTO user_role (user_id, role) VALUES (${founder}, 'admin')`;
      await sql`INSERT INTO reviewer_locale (user_id, locale_code) VALUES (${founder}, 'en')`;
      await Promise.all([
        import("@/lib/db"),
        import("@/modules/admin"),
        import("@/lib/logger"),
        import("@/modules/i18n"),
      ]);
      const own = await createAuthor(
        {
          userId: founder,
          authorUserId: founder,
          consentedAt: "2026-10-21T09:00:00Z",
        },
        deps,
      );
      if (!own.result.ok) throw new Error("founder author");
      author = own.result.authorId;
    }, 240_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it.each([
      ["a pending context photo", { state: "pending", depicts: "context" }],
      ["a rejected context photo", { state: "rejected", depicts: "context" }],
      ["an approved product photo", { state: "approved", depicts: "product" }],
    ] as const)(
      "%s is refused with blog/cover-asset and nothing is written",
      async (label, options) => {
        const slug = `cover-${options.state}-${options.depicts}`;
        const id = await asset(scratch.sql, { ...options, variants: true });
        const created = await create(slug, id);
        expect(created.result.ok, label).toBe(false);
        expect(
          created.result.ok
            ? []
            : [...new Set((created.result.results ?? []).map((r) => r.id))],
        ).toEqual(["blog/cover-asset"]);
        expect(await postCount(slug)).toBe(0);
      },
    );

    it("a file-name alt text is refused with blog/cover-alt", async () => {
      const id = await asset(scratch.sql, {
        state: "approved",
        depicts: "context",
        variants: true,
      });
      const created = await create("cover-file-name-alt", id, "IMG_2041.jpg");
      expect(
        created.result.ok
          ? []
          : [...new Set((created.result.results ?? []).map((r) => r.id))],
      ).toEqual(["blog/cover-alt"]);
      expect(await postCount("cover-file-name-alt")).toBe(0);
    });

    it("an approved context cover saves, publishes and is read by the public role with its variants", async () => {
      const withVariants = await asset(scratch.sql, {
        state: "approved",
        depicts: "context",
        variants: true,
      });
      const notDerived = await asset(scratch.sql, {
        state: "approved",
        depicts: "brand",
        variants: false,
      });
      for (const [slug, id] of [
        ["cover-live", withVariants],
        ["cover-not-derived", notDerived],
      ] as const) {
        const created = await create(slug, id);
        if (!created.result.ok)
          throw new Error(`createPost: ${created.result.refusal}`);
        const { postId, revisionId, valueHash } = created.result;
        const approved = await approveRevision(
          { userId: founder, revisionId, valueHash },
          deps,
        );
        expect(approved.result.ok).toBe(true);
        const published = await publishPost(
          { userId: founder, postId, revisionId },
          deps,
        );
        expect(published.result.ok).toBe(true);
      }
      const records = await readPublishedPosts(publicReader(scratch.sql));
      const live = records.find((record) => record.slug === "cover-live");
      expect(live?.coverMediaId).toBe(withVariants);
      expect(live?.coverAlt).toBe(ALT);
      expect(live?.coverAsset?.source).toBe("ai");
      expect(live?.coverAsset?.depicts).toBe("context");
      expect(
        live?.coverAsset?.variants.map(
          (variant) => `${String(variant.width)}.${variant.format}`,
        ),
      ).toEqual(["384.avif", "384.webp", "828.avif", "828.webp"]);
      const pending = records.find(
        (record) => record.slug === "cover-not-derived",
      );
      expect(pending?.coverMediaId).toBe(notDerived);
      expect(pending?.coverAsset).toBeNull();
    });

    it("the editor reads an attached asset's facts, and nothing for one that is gone (TASK-563)", async () => {
      const rejected = await asset(scratch.sql, {
        state: "rejected",
        depicts: "brand",
        variants: false,
      });
      expect(await blogCoverFacts({ userId: founder }, rejected)).toEqual({
        reviewState: "rejected",
        depicts: "brand",
        source: "ai",
      });
      expect(
        await blogCoverFacts({ userId: founder }, randomUUID()),
      ).toBeUndefined();
    });

    it("the picker offers only approved, derived photos of a place or of our brand, newest first (TASK-563)", async () => {
      const place = await asset(scratch.sql, {
        state: "approved",
        depicts: "context",
        variants: true,
      });
      const brand = await asset(scratch.sql, {
        state: "approved",
        depicts: "brand",
        variants: true,
      });
      const refused = [
        await asset(scratch.sql, {
          state: "approved",
          depicts: "context",
          variants: false,
        }),
        await asset(scratch.sql, {
          state: "pending",
          depicts: "context",
          variants: true,
        }),
        await asset(scratch.sql, {
          state: "rejected",
          depicts: "brand",
          variants: true,
        }),
        await asset(scratch.sql, {
          state: "approved",
          depicts: "product",
          variants: true,
        }),
      ];
      const mine = new Set([place, brand, ...refused]);
      const offered = (await blogCoverChoices({ userId: founder })).filter(
        (choice) => mine.has(choice.mediaId),
      );
      expect(offered).toEqual([
        {
          mediaId: brand,
          reviewState: "approved",
          depicts: "brand",
          source: "ai",
        },
        {
          mediaId: place,
          reviewState: "approved",
          depicts: "context",
          source: "ai",
        },
      ]);
    });
  },
);
