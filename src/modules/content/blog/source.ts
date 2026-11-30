/**
 * The blog's composition root (spec 044 §5.2, §5.4, §6; spec 012b §2.2 "the swap is one
 * composition root per family"; TASK-322): which `BlogProvider` the public pages, the resolver,
 * the sitemap and the footer read, and the existence rule they share.
 *
 * **Source.** The catalogue's cutover rule, `cmsSourceFor()` (TASK-294): the database where the
 * deployment reads the database catalogue (`production`, `staging`, `preview` carrying the build
 * login), as `app_build` while `next build` runs and as `app_web` afterwards (`src/lib/db.ts`);
 * nowhere else, so a laptop, the tests and a build without the login have no blog rather than a
 * failed build or an invented post.
 *
 * **Existence is "the database says so AND the build emitted it"** (spec 012b §2.3, spec 044 §2.5,
 * AC-8): every answer is gated on `manifestAdmits()`, the running deployment's existence manifest
 * (TASK-295). A post first published after the build is a 404 **and** absent from the index, the
 * sitemap, the footer and every link until the publish run's rebuild, while an unpublished post
 * leaves all of them at once (the database half). Without a manifest (the build itself) the gate
 * admits everything: what the build reads is what it emits.
 *
 * **Reads.** One query returns every published post (`readPublishedPosts`); every question is
 * answered from it. During the build the answer is kept for the process (each worker reads once);
 * at run time it is kept for one render (`react`'s `cache`).
 */
import { cache } from "react";

import { cmsSourceFor } from "../../../config/countries.ts";
import { buildDatabaseConfigured } from "../../../lib/build-login.ts";
import { manifestAdmits } from "../../../lib/existence.ts";
import { localePath } from "../../i18n/index.ts";

import {
  type BlogPostRecord,
  type BlogProvider,
  recordsBlogProvider,
} from "./provider.ts";

type EnvSource = Readonly<Record<string, string | undefined>>;

/** Whether this deployment reads posts from the database: the catalogue's own rule. */
export function blogReadsDatabase(environment: EnvSource): boolean {
  return (
    cmsSourceFor(
      environment["APP_ENV"] ?? "",
      buildDatabaseConfigured(environment),
    ) === "database"
  );
}

/** Next's `PHASE_PRODUCTION_BUILD`, the value of `NEXT_PHASE` while `next build` runs. */
const BUILD_PHASE = "phase-production-build";

/** No post anywhere: the source when the blog reads none. */
export const NO_BLOG: BlogProvider = recordsBlogProvider([]);

/** The path of a blog index in a route locale (`/en/blog`). */
export function blogIndexPath(locale: string): string {
  return localePath(locale, "blog");
}

/** The path of a post in a route locale (`/en/blog/{slug}`). */
export function blogPostPath(locale: string, slug: string): string {
  return localePath(locale, "blog", slug);
}

/** Whether a path is admitted: the manifest half of existence (`manifestAdmits` in production). */
export type Admits = (path: string) => boolean;

/**
 * `inner` with every answer gated on `admits` (database AND manifest): a post is visible in a route
 * locale only where its URL is admitted, and an index only where its own URL is admitted and at
 * least one of its posts is.
 */
export function admittedProvider(
  inner: BlogProvider,
  admits: Admits,
): BlogProvider {
  const postAdmitted = (locale: string, slug: string): boolean =>
    admits(blogPostPath(locale, slug));
  const indexView = async (locale: string) =>
    admits(blogIndexPath(locale))
      ? (await inner.blogIndexView(locale)).filter((entry) =>
          postAdmitted(locale, entry.slug),
        )
      : [];
  return {
    blogPostView: async (locale, slug) =>
      postAdmitted(locale, slug) ? inner.blogPostView(locale, slug) : undefined,
    blogIndexView: indexView,
    blogPostExists: async (locale, slug) =>
      postAdmitted(locale, slug) && (await inner.blogPostExists(locale, slug)),
    blogIndexExists: async (locale) => (await indexView(locale)).length > 0,
    blogStaticParams: async () =>
      (await inner.blogStaticParams()).filter(({ locale, slug }) =>
        postAdmitted(locale, slug),
      ),
    editorialSitemapEntries: async (locale) =>
      admits(blogIndexPath(locale))
        ? (await inner.editorialSitemapEntries(locale)).filter((entry) =>
            postAdmitted(locale, entry.slug),
          )
        : [],
    postPath: async (postId, locale) => {
      const path = await inner.postPath(postId, locale);
      return path !== null && admits(path) ? path : null;
    },
  };
}

/** The published posts, read through the database provider's one query. */
async function readFromDatabase(): Promise<readonly BlogPostRecord[]> {
  const { readPublishedPosts } = await import("./db/provider.ts");
  return readPublishedPosts();
}

let buildRead: Promise<readonly BlogPostRecord[]> | undefined;

/** The build reads once per process: what it reads is what it emits. */
function buildRecords(): Promise<readonly BlogPostRecord[]> {
  buildRead ??= readFromDatabase();
  return buildRead;
}

/** At run time, once per render. */
const runtimeRecords = cache(readFromDatabase);

/** A provider whose every answer reads `load()` first. */
function loadingProvider(
  load: () => Promise<readonly BlogPostRecord[]>,
): BlogProvider {
  const provider = async (): Promise<BlogProvider> =>
    recordsBlogProvider(await load());
  return {
    blogPostView: async (locale, slug) =>
      (await provider()).blogPostView(locale, slug),
    blogIndexView: async (locale) => (await provider()).blogIndexView(locale),
    blogPostExists: async (locale, slug) =>
      (await provider()).blogPostExists(locale, slug),
    blogIndexExists: async (locale) =>
      (await provider()).blogIndexExists(locale),
    blogStaticParams: async () => (await provider()).blogStaticParams(),
    editorialSitemapEntries: async (locale) =>
      (await provider()).editorialSitemapEntries(locale),
    postPath: async (postId, locale) =>
      (await provider()).postPath(postId, locale),
  };
}

/** What `blogSource()` is built from; tests pass their own. */
export interface BlogSourceDeps {
  readonly environment: EnvSource;
  readonly admits: Admits;
  readonly buildRecords: () => Promise<readonly BlogPostRecord[]>;
  readonly runtimeRecords: () => Promise<readonly BlogPostRecord[]>;
}

/** The source for an environment (pure over `deps`). */
export function blogSourceFor(deps: BlogSourceDeps): BlogProvider {
  if (!blogReadsDatabase(deps.environment)) return NO_BLOG;
  const load =
    deps.environment["NEXT_PHASE"] === BUILD_PHASE
      ? deps.buildRecords
      : deps.runtimeRecords;
  return admittedProvider(loadingProvider(load), deps.admits);
}

/** The provider every public reader uses: chosen by the environment, never by a caller. */
export function blogSource(): BlogProvider {
  return blogSourceFor({
    environment: process.env,
    admits: manifestAdmits,
    buildRecords,
    runtimeRecords,
  });
}

/** `blogIndexExists(locale)` of the one source (the footer link's and the resolver's answer). */
export function blogIndexExists(locale: string): Promise<boolean> {
  return blogSource().blogIndexExists(locale);
}

/** `blogPostExists(locale, slug)` of the one source. */
export function blogPostExists(locale: string, slug: string): Promise<boolean> {
  return blogSource().blogPostExists(locale, slug);
}

/**
 * The index's path in every route locale of `locales` where it exists now (its hreflang cluster
 * and the language links, §6): `en` and `en-gb` in slice A, never `de` or `pl`.
 */
export async function blogIndexAlternatePaths(
  locales: readonly string[],
  source: BlogProvider = blogSource(),
): Promise<Readonly<Record<string, string>>> {
  const paths: Record<string, string> = {};
  for (const locale of locales) {
    if (await source.blogIndexExists(locale)) {
      paths[locale] = blogIndexPath(locale);
    }
  }
  return paths;
}

/**
 * A post's path in every route locale of `locales` it is served at now (§2.2: an `en` post at
 * `/en` and `/en-gb`; §6 "restricted to the locales where the post exists").
 */
export async function blogPostAlternatePaths(
  locales: readonly string[],
  slug: string,
  source: BlogProvider = blogSource(),
): Promise<Readonly<Record<string, string>>> {
  const paths: Record<string, string> = {};
  for (const locale of locales) {
    if (await source.blogPostExists(locale, slug)) {
      paths[locale] = blogPostPath(locale, slug);
    }
  }
  return paths;
}
