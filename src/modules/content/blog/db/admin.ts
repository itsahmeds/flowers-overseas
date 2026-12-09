/**
 * The blog's admin reads (spec 044 §5.2, §5.3; AC-16, AC-19; TASK-323): the post list with its
 * status, one post as the editor reads it, the authors, the people who may become one, and the
 * unpublished post addresses spec 012b's removal guard exempts (§2.6).
 *
 * Each read runs in one admin transaction (`withAdminContext`, action `blog.read`), as every
 * admin read does; nothing here writes. The writes are `./commands.ts`'s. Imported by the admin
 * pages and actions only (`src/app/admin/(signed-in)/blog/`), never by a public page.
 */
import { type SQL, sql } from "drizzle-orm";

import { type DbActor, withAdminContext } from "@/lib/db";

import type { BlogCoverAsset } from "../cover.ts";
import { blogRouteLocales } from "../provider.ts";
import { blogPostPath } from "../source.ts";
import type { BlogRevisionFields } from "../schemas.ts";

import { COVER_ASSET_SQL, parseCoverAsset } from "./provider.ts";

/** The audit action of every read here (spec 012's admin-context rule). */
const READ_ACTION = "blog.read";

const ISO = sql.raw(`'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`);

type Executor = { execute(query: SQL): Promise<unknown> };

async function rows<T>(db: Executor, query: SQL): Promise<T[]> {
  return Array.from((await db.execute(query)) as Iterable<T>);
}

function read<T>(actor: DbActor, fn: (db: Executor) => Promise<T>): Promise<T> {
  return withAdminContext(
    {
      action: READ_ACTION,
      ...(actor.userId === undefined ? {} : { userId: actor.userId }),
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    },
    (db) => fn(db),
  );
}

/** One row of `/admin/blog`. */
export interface BlogAdminListRow {
  readonly postId: string;
  readonly locale: string;
  readonly status: "draft" | "published" | "unpublished";
  readonly title: string;
  readonly countries: readonly string[];
  readonly authorName: string;
  readonly firstPublishedAt: string | null;
  readonly lastChangeAt: string;
  readonly latestRevisionId: string;
  readonly latestApproved: boolean;
  readonly publishedRevisionId: string | null;
}

const COUNTRIES_OF =
  sql.raw(`coalesce((SELECT array_agg(c.iso2 ORDER BY pc.sort)
                FROM public.blog_post_country pc
                JOIN public.country c ON c.id = pc.country_id
               WHERE pc.post_id = p.id), '{}')`);

/** Every post, newest change first. */
export function listBlogPosts(
  actor: DbActor,
): Promise<readonly BlogAdminListRow[]> {
  return read(actor, async (db) => {
    const found = await rows<{
      id: string;
      locale_code: string;
      status: BlogAdminListRow["status"];
      title: string;
      countries: string[];
      author_name: string;
      first_published_at: string | null;
      last_change_at: string;
      latest_id: string;
      latest_approved: boolean;
      published_revision_id: string | null;
    }>(
      db,
      sql`SELECT p.id, p.locale_code, p.status, lr.title, ${COUNTRIES_OF} AS countries,
                 a.display_name AS author_name,
                 to_char(p.first_published_at AT TIME ZONE 'UTC', ${ISO}) AS first_published_at,
                 to_char(lr.updated_at AT TIME ZONE 'UTC', ${ISO}) AS last_change_at,
                 lr.id AS latest_id, lr.frozen_at IS NOT NULL AS latest_approved,
                 p.published_revision_id
            FROM public.blog_post p
            JOIN public.blog_author a ON a.id = p.author_id
            JOIN LATERAL (
              SELECT r.id, r.title, r.updated_at, r.frozen_at
                FROM public.blog_post_revision r
               WHERE r.post_id = p.id
               ORDER BY r.created_at DESC, r.id DESC
               LIMIT 1) lr ON true
           ORDER BY lr.updated_at DESC, p.id`,
    );
    return found.map((row) => ({
      postId: row.id,
      locale: row.locale_code,
      status: row.status,
      title: row.title,
      countries: row.countries,
      authorName: row.author_name,
      firstPublishedAt: row.first_published_at,
      lastChangeAt: row.last_change_at,
      latestRevisionId: row.latest_id,
      latestApproved: row.latest_approved,
      publishedRevisionId: row.published_revision_id,
    }));
  });
}

/** One post as the editor reads it: the post, its newest revision, its tags and its approval. */
export interface BlogAdminPost {
  readonly postId: string;
  readonly locale: string;
  readonly slug: string;
  readonly status: BlogAdminListRow["status"];
  readonly authorId: string;
  readonly authorName: string;
  readonly firstPublishedAt: string | null;
  readonly publishedRevisionId: string | null;
  readonly countries: readonly string[];
  readonly occasions: readonly string[];
  readonly revision: BlogRevisionFields & {
    readonly id: string;
    readonly valueHash: string;
    readonly updatedAt: string;
    readonly frozenAt: string | null;
    /** 1 for the first revision of the post. */
    readonly number: number;
    /** The cover's public facts, as the public page would read them (the preview renders it). */
    readonly coverAsset: BlogCoverAsset | null;
  };
  /** The approval of the newest revision's current hash, when there is one. */
  readonly approval: { readonly by: string; readonly at: string } | null;
  /** The locales the signed-in user may approve in (`reviewer_locale`). */
  readonly reviewerLocales: readonly string[];
}

export function blogPostForEdit(
  actor: DbActor,
  postId: string,
): Promise<BlogAdminPost | undefined> {
  return read(actor, async (db) => {
    const [post] = await rows<{
      id: string;
      locale_code: string;
      slug: string;
      status: BlogAdminListRow["status"];
      author_id: string;
      author_name: string;
      first_published_at: string | null;
      published_revision_id: string | null;
      countries: string[];
      occasions: string[];
    }>(
      db,
      sql`SELECT p.id, p.locale_code, p.slug, p.status, p.author_id, a.display_name AS author_name,
                 to_char(p.first_published_at AT TIME ZONE 'UTC', ${ISO}) AS first_published_at,
                 p.published_revision_id, ${COUNTRIES_OF} AS countries,
                 coalesce((SELECT array_agg(o.key ORDER BY o.key)
                             FROM public.blog_post_occasion po
                             JOIN public.occasion o ON o.id = po.occasion_id
                            WHERE po.post_id = p.id), '{}') AS occasions
            FROM public.blog_post p
            JOIN public.blog_author a ON a.id = p.author_id
           WHERE p.id = ${postId}::uuid`,
    );
    if (post === undefined) return undefined;
    const [revision] = await rows<{
      id: string;
      title: string;
      excerpt: string;
      seo_title: string;
      seo_description: string;
      body_md: string;
      cover_media_id: string | null;
      cover_alt: string | null;
      cover_asset: unknown;
      honesty_allow: BlogRevisionFields["honestyAllow"];
      value_hash: string;
      updated_at: string;
      frozen_at: string | null;
      number: number;
    }>(
      db,
      sql`SELECT r.id, r.title, r.excerpt, r.seo_title, r.seo_description, r.body_md,
                 r.cover_media_id, r.cover_alt, ${COVER_ASSET_SQL} AS cover_asset,
                 r.honesty_allow, r.value_hash,
                 to_char(r.updated_at AT TIME ZONE 'UTC', ${ISO}) AS updated_at,
                 to_char(r.frozen_at AT TIME ZONE 'UTC', ${ISO}) AS frozen_at,
                 (SELECT count(*)::int FROM public.blog_post_revision o
                   WHERE o.post_id = r.post_id
                     AND (o.created_at, o.id) <= (r.created_at, r.id)) AS number
            FROM public.blog_post_revision r
           WHERE r.post_id = ${postId}::uuid
           ORDER BY r.created_at DESC, r.id DESC
           LIMIT 1`,
    );
    if (revision === undefined) return undefined;
    const [approval] = await rows<{ by: string; at: string }>(
      db,
      sql`SELECT attester_name AS by,
                 to_char(attested_at AT TIME ZONE 'UTC', ${ISO}) AS at
            FROM public.review_attestation
           WHERE subject_kind = 'blog_post_revision'
             AND subject_ref = ${revision.id}
             AND value_hash = ${revision.value_hash}
             AND decision = 'approved'
           ORDER BY attested_at DESC
           LIMIT 1`,
    );
    const reviewer = await rows<{ locale: string }>(
      db,
      sql`SELECT locale_code AS locale FROM public.reviewer_locale
           WHERE user_id = ${actor.userId ?? null}::uuid`,
    );
    return {
      postId: post.id,
      locale: post.locale_code,
      slug: post.slug,
      status: post.status,
      authorId: post.author_id,
      authorName: post.author_name,
      firstPublishedAt: post.first_published_at,
      publishedRevisionId: post.published_revision_id,
      countries: post.countries,
      occasions: post.occasions,
      revision: {
        id: revision.id,
        title: revision.title,
        excerpt: revision.excerpt,
        seoTitle: revision.seo_title,
        seoDescription: revision.seo_description,
        bodyMd: revision.body_md,
        coverMediaId: revision.cover_media_id,
        coverAlt: revision.cover_alt,
        coverAsset: parseCoverAsset(revision.cover_asset),
        honestyAllow: revision.honesty_allow,
        valueHash: revision.value_hash,
        updatedAt: revision.updated_at,
        frozenAt: revision.frozen_at,
        number: revision.number,
      },
      approval: approval ?? null,
      reviewerLocales: reviewer.map((row) => row.locale),
    };
  });
}

/** One row of `/admin/blog/authors`. */
export interface BlogAdminAuthor {
  readonly authorId: string;
  readonly userId: string;
  readonly displayName: string;
  readonly consentedAt: string;
  readonly ownNameConfirmedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly publishedPosts: number;
}

export function listBlogAuthors(
  actor: DbActor,
): Promise<readonly BlogAdminAuthor[]> {
  return read(actor, async (db) => {
    const found = await rows<{
      id: string;
      user_id: string;
      display_name: string;
      consented_at: string;
      own_name_confirmed_at: string | null;
      withdrawn_at: string | null;
      published_posts: number;
    }>(
      db,
      sql`SELECT a.id, a.user_id, a.display_name,
                 to_char(a.consented_at AT TIME ZONE 'UTC', ${ISO}) AS consented_at,
                 to_char(a.own_name_confirmed_at AT TIME ZONE 'UTC', ${ISO}) AS own_name_confirmed_at,
                 to_char(a.withdrawn_at AT TIME ZONE 'UTC', ${ISO}) AS withdrawn_at,
                 (SELECT count(*)::int FROM public.blog_post p
                   WHERE p.author_id = a.id AND p.status = 'published') AS published_posts
            FROM public.blog_author a
           ORDER BY a.withdrawn_at NULLS FIRST, a.display_name, a.id`,
    );
    return found.map((row) => ({
      authorId: row.id,
      userId: row.user_id,
      displayName: row.display_name,
      consentedAt: row.consented_at,
      ownNameConfirmedAt: row.own_name_confirmed_at,
      withdrawnAt: row.withdrawn_at,
      publishedPosts: row.published_posts,
    }));
  });
}

/** An admin user with a name on their account and no author record yet (§2.2). */
export interface BlogAuthorCandidate {
  readonly userId: string;
  readonly displayName: string;
}

export function blogAuthorCandidates(
  actor: DbActor,
): Promise<readonly BlogAuthorCandidate[]> {
  return read(actor, async (db) =>
    (
      await rows<{ user_id: string; display_name: string }>(
        db,
        sql`SELECT ap.user_id, ap.display_name
              FROM public.admin_profile ap
             WHERE ap.deactivated_at IS NULL
               AND length(btrim(ap.display_name)) > 0
               AND NOT EXISTS (SELECT 1 FROM public.blog_author a WHERE a.user_id = ap.user_id)
             ORDER BY ap.display_name, ap.user_id`,
      )
    ).map((row) => ({ userId: row.user_id, displayName: row.display_name })),
  );
}

/**
 * The public addresses of every post taken down through `unpublishPost` with its reason (§2.6,
 * AC-16): spec 012b's removal guard exempts exactly these. The reason is on the post (the
 * `blog_post_unpublished_reason` check) and on the audit row the command's transaction wrote.
 */
export function unpublishedBlogPaths(
  actor: DbActor,
): Promise<ReadonlySet<string>> {
  return read(actor, async (db) => {
    const found = await rows<{ locale_code: string; slug: string }>(
      db,
      sql`SELECT p.locale_code, p.slug FROM public.blog_post p
           WHERE p.status = 'unpublished' AND p.unpublish_reason IS NOT NULL`,
    );
    return new Set(
      found.flatMap((row) =>
        blogRouteLocales(row.locale_code).map((locale) =>
          blogPostPath(locale, row.slug),
        ),
      ),
    );
  });
}

/** What the editor's cover field shows of an attached asset (§2.9, AC-18). */
export interface BlogCoverFacts {
  readonly reviewState: string;
  readonly depicts: string;
  readonly source: string;
}

/** The attached asset's review state, what it shows and its source, or `undefined` when it is gone. */
export function blogCoverFacts(
  actor: DbActor,
  mediaId: string,
): Promise<BlogCoverFacts | undefined> {
  return read(actor, async (db) => {
    const [found] = await rows<{
      review_state: string;
      depicts: string;
      source: string;
    }>(
      db,
      sql`SELECT review_state, depicts, source FROM public.media_asset
           WHERE id = ${mediaId}::uuid`,
    );
    return found === undefined
      ? undefined
      : {
          reviewState: found.review_state,
          depicts: found.depicts,
          source: found.source,
        };
  });
}

/** One asset the cover picker offers. */
export interface BlogCoverChoice extends BlogCoverFacts {
  readonly mediaId: string;
}

/**
 * The assets a cover may be (§2.9, AC-18): approved, public, a place or our brand, with derived
 * variants, the same test `COVER_ASSET_SQL` applies before the public page renders one. Newest first.
 */
export function blogCoverChoices(
  actor: DbActor,
): Promise<readonly BlogCoverChoice[]> {
  return read(actor, async (db) =>
    (
      await rows<{ id: string; depicts: string; source: string }>(
        db,
        sql`SELECT a.id, a.depicts, a.source FROM public.media_asset a
             WHERE a.review_state = 'approved'
               AND a.visibility = 'public'
               AND a.depicts IN ('context', 'brand')
               AND EXISTS (SELECT 1 FROM public.media_variant v WHERE v.media_asset_id = a.id)
             ORDER BY a.created_at DESC, a.id
             LIMIT 100`,
      )
    ).map((row) => ({
      mediaId: row.id,
      reviewState: "approved",
      depicts: row.depicts,
      source: row.source,
    })),
  );
}
