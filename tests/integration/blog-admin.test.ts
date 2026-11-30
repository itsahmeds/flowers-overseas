/**
 * Spec 044's admin reads against a migrated Postgres (§5.3, AC-16, AC-19; T-16, T-19 integration
 * halves; TASK-323): the post list with what its status chip reads, one post as the editor reads
 * it, the authors and the people who may become one, and the unpublished addresses spec 012b's
 * removal guard exempts. Every read runs through the real `withAdminContext` (admin role, RLS on).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { seedBlogFixtures } from "../../seed/blog.ts";
import {
  blogAuthorCandidates,
  blogPostForEdit,
  listBlogAuthors,
  listBlogPosts,
  unpublishedBlogPaths,
} from "../../src/modules/content/blog/db/admin.ts";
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

const PUBLISHED = "choosing-flowers-for-a-polish-name-day";
const DRAFT = "seed-fixture-draft";

async function referenceData(sql: Sql): Promise<void> {
  await sql`INSERT INTO locale (code, bcp47, name) VALUES
              ('en', 'en', 'English'), ('en-gb', 'en-GB', 'English (UK)')
            ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2), ('EUR', 2)
            ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone) VALUES
              ('PL', 'PLN', 2300, 'Europe/Warsaw'), ('DE', 'EUR', 1900, 'Europe/Berlin')
            ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO occasion (key, kind) VALUES ('name_day', 'evergreen')
            ON CONFLICT DO NOTHING`;
}

async function admin(sql: Sql, name: string, locales: readonly string[]) {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO users (email) VALUES (${`${unique("blogadmin")}@example.test`}) RETURNING id`;
  const id = row?.id ?? "";
  await sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${id}, ${name})`;
  await sql`INSERT INTO user_role (user_id, role) VALUES (${id}, 'admin')`;
  for (const locale of locales) {
    await sql`INSERT INTO reviewer_locale (user_id, locale_code) VALUES (${id}, ${locale})`;
  }
  return id;
}

describe.skipIf(server.url === undefined)(
  `the blog's admin reads (spec 044 AC-16, AC-19)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let actor: { userId: string };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "blogadmin");
      target.url = scratch.url;
      await referenceData(scratch.sql);
      await scratch.sql.begin(async (tx) => {
        await tx.unsafe("SET LOCAL ROLE app_owner");
        await seedBlogFixtures(tx, false);
      });
      actor = { userId: await admin(scratch.sql, "Founder Name", ["en"]) };
    });

    afterAll(async () => {
      await scratch.drop();
    });

    it("lists every post, newest change first, with what its status chip reads", async () => {
      const rows = await listBlogPosts(actor);
      const bySlug = Object.fromEntries(
        await Promise.all(
          rows.map(async (row) => [
            (await blogPostForEdit(actor, row.postId))?.slug,
            row,
          ]),
        ),
      );
      expect(Object.keys(bySlug).sort()).toEqual([PUBLISHED, DRAFT].sort());
      const published = bySlug[PUBLISHED];
      expect(published?.status).toBe("published");
      expect(published?.latestRevisionId).toBe(published?.publishedRevisionId);
      expect(published?.countries).toEqual(["PL"]);
      expect(published?.authorName).toBe("Sample Author");
      expect(published?.firstPublishedAt).toBe("2026-10-21T09:00:00.000000Z");
      const draft = bySlug[DRAFT];
      expect(draft?.status).toBe("draft");
      expect(draft?.latestApproved).toBe(false);
      expect(draft?.firstPublishedAt).toBeNull();
    });

    it("reads one post with its newest revision, its approval and the reader's review locales", async () => {
      const [row] = (await listBlogPosts(actor)).filter(
        (post) => post.status === "published",
      );
      const post = await blogPostForEdit(actor, row?.postId ?? "");
      expect(post?.slug).toBe(PUBLISHED);
      expect(post?.revision.number).toBe(1);
      expect(post?.revision.frozenAt).not.toBeNull();
      expect(post?.revision.valueHash).toMatch(/^[0-9a-f]{64}$/u);
      expect(post?.approval?.by).toBe("Sample Author");
      expect(post?.reviewerLocales).toEqual(["en"]);
      expect(
        await blogPostForEdit(actor, "00000000-0000-4000-8000-000000000000"),
      ).toBeUndefined();
    });

    it("lists the authors and offers only admins with no author record", async () => {
      const authors = await listBlogAuthors(actor);
      expect(authors.map((author) => author.displayName)).toEqual([
        "Sample Author",
      ]);
      expect(authors[0]?.publishedPosts).toBe(1);
      expect(authors[0]?.ownNameConfirmedAt).not.toBeNull();
      const candidates = await blogAuthorCandidates(actor);
      expect(candidates).toContainEqual({
        userId: actor.userId,
        displayName: "Founder Name",
      });
      expect(
        candidates.some((candidate) => candidate.userId === authors[0]?.userId),
      ).toBe(false);
    });

    it("names the addresses of a post taken down with a reason, in both English locales", async () => {
      expect([...(await unpublishedBlogPaths(actor))]).toEqual([]);
      await scratch.sql.begin(async (tx) => {
        await tx.unsafe("SET LOCAL ROLE app_owner");
        await tx`UPDATE blog_post SET status = 'unpublished', unpublished_at = now(),
                   unpublish_reason = 'integration test'
                 WHERE slug = ${PUBLISHED}`;
      });
      expect([...(await unpublishedBlogPaths(actor))].sort()).toEqual([
        `/en-gb/blog/${PUBLISHED}`,
        `/en/blog/${PUBLISHED}`,
      ]);
    });
  },
);
