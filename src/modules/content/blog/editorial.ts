/**
 * The blog's `editorial.xml` input (spec 044 §2.8, AC-10; TASK-322): every blog URL of a route
 * locale that exists now, with its `<lastmod>`, its `reviewed` term and its hreflang cluster.
 * `modules/seo` turns it into sitemap rows with the page's own verdict. Kept apart from the view
 * models so the content barrel reaches neither the catalogue nor the geo module through it.
 */
import {
  type BlogPostRecord,
  type BlogProvider,
  blogContentLocale,
  blogRouteLocales,
} from "./provider.ts";
import {
  blogIndexAlternatePaths,
  blogIndexPath,
  blogPostAlternatePaths,
  blogPostPath,
  blogSource,
} from "./source.ts";

/** One editorial URL with what its sitemap entry needs (§2.8, AC-10). */
export interface EditorialPageInput {
  readonly pageType: "blogIndex" | "blogPost";
  readonly path: string;
  /** ISO 8601 instant: the published revision's publish time (the index: the newest). */
  readonly lastmod: string;
  readonly reviewed: boolean;
  readonly pathByLocale: Readonly<Record<string, string>>;
}

/** Every blog URL of a route locale that exists now, for `editorial.xml` (AC-10). */
export async function editorialPages(
  locale: string,
  routeLocales: readonly string[],
  source: BlogProvider = blogSource(),
): Promise<readonly EditorialPageInput[]> {
  const content = blogContentLocale(locale);
  if (content === undefined) return [];
  const entries = await source.editorialSitemapEntries(locale);
  if (entries.length === 0) return [];
  const pages: EditorialPageInput[] = [];
  const records: BlogPostRecord[] = [];
  for (const entry of entries) {
    const record = await source.blogPostView(locale, entry.slug);
    if (record !== undefined) records.push(record);
  }
  const served = routeLocales.filter((code) =>
    blogRouteLocales(content).includes(code),
  );
  for (const record of records) {
    pages.push({
      pageType: "blogPost",
      path: blogPostPath(locale, record.slug),
      lastmod: record.revisionPublishedAt,
      reviewed: record.reviewed,
      pathByLocale: await blogPostAlternatePaths(served, record.slug, source),
    });
  }
  const newest = records
    .map((record) => record.revisionPublishedAt)
    .sort()
    .at(-1);
  if (newest !== undefined) {
    pages.unshift({
      pageType: "blogIndex",
      path: blogIndexPath(locale),
      lastmod: newest,
      reviewed: records.some((record) => record.reviewed),
      pathByLocale: await blogIndexAlternatePaths(served, source),
    });
  }
  return pages;
}
