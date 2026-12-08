/**
 * `/sitemaps/{locale}/editorial.xml` (spec 044 §2.8, §6 "Sitemaps", AC-10; `plan/02` §10;
 * TASK-322): the blog index and every indexable post of the locale.
 *
 * Membership is `blogPageVerdict()`'s, the same call the page's `<head>` makes, so nothing
 * `noindex` can appear; the alternates are the same `alternatesFor()` cluster the head prints;
 * `<lastmod>` is the day the served revision was published (the index: the newest of its posts),
 * never "now". The pages are the blog's own answer (`editorialPages()`, database AND manifest),
 * imported lazily for `products.ts`'s reason: `modules/content` imports this module's barrel.
 */
import { routableLocaleCodes } from "../../i18n/index.ts";
import { absoluteUrl } from "../canonical.ts";
import type { DeploymentDescriptor } from "../environment.ts";
import { blogAlternates, blogPageVerdict } from "../blog-head.ts";

import type { SitemapEntry } from "./xml.ts";

/** One blog URL that exists now, as the blog hands it in. */
export interface EditorialSitemapPage {
  readonly pageType: "blogIndex" | "blogPost";
  readonly path: string;
  /** ISO 8601 instant: when the served revision was published (the index: the newest). */
  readonly lastmod: string;
  readonly reviewed: boolean;
  readonly pathByLocale: Readonly<Record<string, string>>;
}

/** The UTC day of an instant, the `<lastmod>` the sitemap schema takes. */
function lastmodDay(instant: string): string {
  return new Date(instant).toISOString().slice(0, 10);
}

/** The `editorial.xml` rows of `pages`, each kept only where its own verdict is indexable. */
export function editorialEntriesOf(
  locale: string,
  pages: readonly EditorialSitemapPage[],
  deployment: DeploymentDescriptor,
): readonly SitemapEntry[] {
  const baseUrl = deployment.siteUrl;
  const entries: SitemapEntry[] = [];
  for (const page of pages) {
    const verdict = blogPageVerdict({ ...page, locale }, deployment);
    if (!verdict.indexable) continue;
    entries.push({
      loc: absoluteUrl(page.path, { baseUrl }),
      lastmod: lastmodDay(page.lastmod),
      alternates: (
        blogAlternates(page.path, page.pathByLocale, deployment) ?? []
      ).map((alternate) => ({ ...alternate })),
    });
  }
  return entries;
}

/** Every `editorial.xml` row of this locale: the blog's pages that exist now. */
export async function editorialSitemapEntries(
  locale: string,
  deployment: DeploymentDescriptor,
): Promise<readonly SitemapEntry[]> {
  const { editorialPages } = await import("../../content/index.ts");
  const pages = await editorialPages(locale, routableLocaleCodes());
  return editorialEntriesOf(locale, pages, deployment);
}
