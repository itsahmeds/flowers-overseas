/**
 * `/sitemaps/{locale}/products.xml`: the product pages (spec 009 §2 "Indexability, schema,
 * sitemap, links", **AC-19**, T-19; spec 007's sitemap contract; `plan/02` §10; TASK-131).
 *
 * Built the way `listings.ts` builds spec 008's children: the page's own existence set
 * (`listProductPages()`, the list `generateStaticParams` emits), the page's own verdict for its
 * bare URL (`bareProductPageIndexability()`, the terms `productView()` hands the `<head>`), its
 * hreflang cluster restricted to the locales where that verdict is `index`, and a `<lastmod>` from
 * dated data only. Caps, the cache header, index membership and the 404 shapes are the tree's.
 *
 * In Phase 0 no destination is operational, so every PDP is `noindex,follow` and the child is
 * empty and absent from the locale index, with no code path saying so (ADR-0007).
 *
 * The catalogue is imported lazily for `listings.ts`'s reason: `modules/catalog` imports this
 * module's barrel, so a static import would close a cycle through two barrels.
 */
import { alternatesFor, catalogueUpdatedAt } from "../../i18n/index.ts";
import { absoluteUrl } from "../canonical.ts";
import type { DeploymentDescriptor } from "../environment.ts";

import { type SitemapEntry, lastmodOf } from "./xml.ts";

/** Every `products.xml` row of this locale, in `listProductPages()` order. */
export async function productSitemapEntries(
  locale: string,
  deployment: DeploymentDescriptor,
): Promise<readonly SitemapEntry[]> {
  const catalog = await import("../../catalog/index.ts");
  const code = catalog
    .listingLocales()
    .find((candidate) => candidate === locale);
  if (code === undefined) return [];

  const baseUrl = deployment.siteUrl;
  const catalogue = catalogueUpdatedAt(code);
  const entries: SitemapEntry[] = [];

  for (const page of await catalog.listProductPages(code)) {
    const verdict = await catalog.bareProductPageIndexability(page, deployment);
    if (!verdict.indexable) continue;

    const loc = absoluteUrl(page.path, { baseUrl });
    const cluster =
      alternatesFor(
        { pathByLocale: await catalog.productClusterPaths(page, deployment) },
        { baseUrl },
      ).find((candidate) => candidate.url === loc)?.alternates ?? [];
    const dated = await catalog.productDatedSources(page);

    entries.push({
      loc,
      lastmod: lastmodOf({
        content: dated.content,
        // The country registry carries no date in Phase 0 (see `lastmodOf()`'s header).
        registry: undefined,
        catalogue,
        prices: dated.prices,
      }),
      alternates: cluster.map((alternate) => ({ ...alternate })),
    });
  }

  return entries;
}
