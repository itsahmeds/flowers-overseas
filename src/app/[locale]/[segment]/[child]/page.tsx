import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { infoPage } from "@/config/info-pages";
import {
  CategoryHubPage,
  OccasionHubPage,
  corridorShopEntry,
  listingAlternatePaths,
  listingRequest,
  listingView,
  localeChildParams,
  resolveLocalePath,
  writeExistenceSummary,
} from "@/modules/catalog";
import { infoPageAlternatePaths } from "@/modules/content";
import {
  CorridorPage,
  corridorAlternatePaths,
  corridorState,
  corridorView,
} from "@/modules/geo";
import { FloristsWalkthrough, walkthroughView } from "@/modules/partners";
import { LanguageAlternates, alternatesFor } from "@/modules/i18n";
import {
  type BreadcrumbLabel,
  JsonLd,
  breadcrumbList,
  canonicalFor,
  deploymentDescriptor,
  faqPage,
  infoPageJsonLd,
  pageIndexability,
  pageMetadata,
  schemaOptions,
} from "@/modules/seo";

import {
  CountryShopRoot,
  countryShopRootMetadata,
  windowStart,
} from "../../country-shop-root";
import { corridorReviews } from "../../reviews-blocks";
import { corridorWaitlist } from "../../corridor-waitlist";
import { BlogPostRoute, blogPostMetadata } from "../../blog-route";
import { InfoPageRoute, infoPageRouteMetadata } from "../../info-page-route";
import { planChildOf } from "../../plan-path";
import { ListingJsonLd } from "../../listing-json-ld";

/**
 * `/{locale}/{segment}/{child}` — **one route file for one URL depth** (spec 008 §14 **A5**, spec
 * 007 §14 **A8**; TASK-109).
 *
 * Two page types share this depth and therefore this file:
 *
 * ```
 * /{locale}/{destinations}/{countrySlug}   spec 007's corridor page       (TASK-091)
 * /{locale}/{countrySlug}/{shopCategory}   spec 008's country shop root   (TASK-109)
 * /{locale}/{shopCategory}/{categorySlug}  spec 008's category hub        (TASK-112)
 * /{locale}/{occasions}/{occasionSlug}     spec 008's occasion hub        (TASK-112)
 * /{locale}/{legal}/{leaf}                 spec 041's legal documents     (TASK-183)
 * ```
 *
 * They cannot each own a route file: Next.js allows exactly one dynamic slug **name** per (depth,
 * position) across the whole `app/` tree, route groups included, and `getSortedRoutes` throws on
 * `[destinations]/[country]` beside `[country]/[shopCategory]` at build *and* at server start. A
 * catch-all does not rescue it — the router returns the **first** matching dynamic route, so with
 * `dynamicParams = false` the corridor route would answer 404 for every shop URL. The two hubs
 * joined this file the same way: one branch of the same resolver each, and no new route file.
 *
 * `app/` stays thin: this file resolves one path, mounts one module page component and decides
 * nothing. `resolveLocalePath()` is the single resolver, and it reads the existence sets that
 * already exist (`corridorPageExists()`, `listingExists()`) rather than inventing a third — which
 * is what keeps the router, the sitemap builders, the link renderers and the e2e crawl in
 * agreement about the same URL (spec 008 AC-3).
 *
 * **Existence is structural** (spec 008 AC-1, spec 007 AC-5). `generateStaticParams` emits the
 * union of both existence sets and `dynamicParams = false` makes every other slug, every other
 * locale's segment, every casing variant and every unknown locale a hard **404 answered by the
 * router** — not by a runtime branch here, and never a redirect, a soft-404 or an empty grid. A
 * **trailing slash** is the one shape that is not a 404: `trailingSlash: false` answers it with a
 * permanent redirect to the bare URL (spec 008 §14 **A7**, spec 007 §14 A6).
 *
 * **Rendering: ISR, `revalidate` 3600 s.** Spec 007 §14 A8 lowers the corridor's 86 400 to spec
 * 008 §5.4's 3 600 because a segment export cannot vary per param; the tags are unchanged and
 * stay in `src/lib/cache.ts` beside the invalidation seam. Nothing here reads a cookie or a
 * request header, so no response carries a `Vary` and every body is byte-identical for every
 * visitor (spec 007 AC-23, spec 008 AC-22).
 *
 * **The existence summary** (spec 008 AC-3, `/review 76` ruling 4): `writeExistenceSummary()` is
 * called from `generateStaticParams` — the function whose output the numbers describe — so the
 * per-locale counts printed to `$GITHUB_STEP_SUMMARY` are the counts of the URLs this build just
 * emitted, and not a second enumeration by a script.
 *
 * **Head.** The robots directive is `pageIndexability()`'s, through `listingView()`'s own verdict
 * for the shop root and `pageIndexability()` directly for the corridor; no robots literal is
 * written here (spec 008 AC-14). The canonical is `canonicalFor()`'s, emitted unchanged on a
 * `noindex` page, and the hreflang cluster is one `alternatesFor()` call over the locales that
 * genuinely have this page.
 *
 * **JSON-LD.** The corridor branch mounts `BreadcrumbList` + `FAQPage`, built by `src/modules/seo`
 * from **the same `corridorView` the page renders** — the trail is `view.breadcrumb`, the array
 * `CorridorBreadcrumb` renders, and the Q&A is `view.faq`, the array `CorridorFaq` renders, so
 * markup and visible text cannot diverge (spec 007 AC-15, TASK-093). A guide whose FAQ left the
 * 8–12 band emits no `FAQPage` at all rather than a partial one. The shop root and the two hubs
 * mount `ListingJsonLd` with the view their page renders: `BreadcrumbList` + `ItemList` from
 * `listingJsonLd()` (spec 008 AC-17, AC-18; TASK-115), one composition line, not a second
 * description of the page.
 *
 * **This file reads no query string** (spec 003 AC-8, spec 008 §5.4; TASK-170, after TASK-114).
 * A route file that awaits `searchParams` is rendered per request, a per-request route gets no
 * `dynamicRoutes` entry in the prerender manifest, and without that entry the router stops
 * enforcing `dynamicParams = false` here: every unknown depth-3 path — under a real locale or an
 * unknown one — reached this page, its `notFound()` ran at request time, and Next answered with
 * its error shell, a 404 inside `<html id="__next_error__">` with **no `lang`** (TASK-170 E-1,
 * measured on Next 16.3.6). So every branch here renders the bare URL and the route is prebuilt
 * whole. A request carrying a parameter the country shop root honours (`?page=`, `?sort=`, a facet)
 * never reaches this file: `next.config.ts` rewrites it to the internal parameter route
 * (`src/app/[locale]/%5Fquery/[segment]/[child]/page.tsx`, `src/lib/listing-rewrites.ts`), and
 * both files render the shop root through `../../country-shop-root.tsx`, so they cannot drift.
 * An address carrying only other parameters (`?utm_source=`, `?gclid=`) gets the prebuilt
 * document, whose canonical is the bare URL (spec 007 §14 A5's canonical stripping).
 * The two hubs and the corridor honour no parameter at all, as before (TASK-114 E-7).
 * `tests/unit/listing-params.test.ts` fails if `searchParams` reappears in this file;
 * `tests/e2e/locale-routing.spec.ts` is the behaviour it protects.
 */
export const revalidate = 3600;
export const dynamicParams = false;

/**
 * Next calls `generateStaticParams` more than once per build (the collection pass and the render
 * pass), and the counts describe the build rather than the call: printing them twice would put two
 * identical tables in one CI step summary. One process, one table.
 */
let summaryWritten = false;

export async function generateStaticParams(): Promise<
  { locale: string; segment: string; child: string }[]
> {
  // The plan pages are served by their own route files (TASK-566).
  const params = (await localeChildParams()).filter(
    (param) => param.child !== planChildOf(param.locale),
  );
  // The counts of the set just emitted, where CI reads them (AC-3).
  if (!summaryWritten) {
    summaryWritten = true;
    await writeExistenceSummary();
  }
  return params;
}

interface ChildParams {
  params: Promise<{ locale: string; segment: string; child: string }>;
}

export async function generateMetadata({
  params,
}: ChildParams): Promise<Metadata> {
  const { locale, segment, child } = await params;
  const match = await resolveLocalePath(locale, [segment, child]);
  const deployment = deploymentDescriptor(process.env);

  if (match.kind === "corridor") {
    const view = corridorView(match.iso2, match.locale, {
      from: windowStart(),
    });
    if (view === undefined) notFound();
    const verdict = pageIndexability(
      {
        pageType: "corridor",
        locale: match.locale,
        exists: true,
        reviewed: view.reviewed,
      },
      deployment,
    );
    const cluster = deployment.siteUrl.startsWith("https:")
      ? alternatesFor(
          { pathByLocale: corridorAlternatePaths(view.iso2) },
          { baseUrl: deployment.siteUrl },
        ).find((page) => page.url.endsWith(view.path))?.alternates
      : undefined;
    return pageMetadata({
      title: view.seoTitle,
      description: view.seoDescription,
      directive: verdict.directive,
      canonical: canonicalFor(match.locale, view.path, {
        baseUrl: deployment.siteUrl,
      }),
      ...(cluster === undefined ? {} : { alternates: cluster }),
    });
  }

  if (match.kind === "infoPage") {
    return infoPageRouteMetadata(match.pageId, match.locale);
  }

  // Spec 044's blog post (TASK-322), through the one blog helper.
  if (match.kind === "blogPost") {
    return blogPostMetadata(match.locale, match.slug);
  }

  if (match.kind === "countryShopRoot") {
    return countryShopRootMetadata(match, listingRequest());
  }

  // Spec 049's plan page has its own route files since TASK-566 (`../../plan-route.tsx`).
  if (match.kind === "plan") notFound();

  if (match.kind === "categoryHub" || match.kind === "occasionHub") {
    const view = await listingView(
      {
        locale: match.locale,
        pageType: match.kind,
        entity: match.slug,
      },
      { from: windowStart(), deployment },
    );
    if (view === undefined) notFound();
    // The hub's `<title>` and description are the **authored** ones the founder wrote for this
    // category or occasion (spec 006's copy corpus), carried here on the one view model rather
    // than read from the copy files by this route (§5.2's single source). A template would give
    // twenty-three hubs twenty-three near-identical titles, which is §6's duplication risk in the
    // one place it is cheapest to avoid. The fallback is the page's own `h1` — never a literal.
    const hub = await getTranslations({
      locale: match.locale,
      namespace: match.kind === "categoryHub" ? "categoryHub" : "occasionHub",
    });
    const entity = view.entity?.name ?? "";
    const cluster = deployment.siteUrl.startsWith("https:")
      ? alternatesFor(
          {
            // The hreflang cluster, which leaves out a hub version with no core product that takes
            // rule 2 (spec 008 §14 A-orchestrator-2026-11-04a, AC-94; TASK-438).
            pathByLocale: await listingAlternatePaths(
              {
                pageType: match.kind,
                locale: match.locale,
                ...(view.entity === undefined
                  ? {}
                  : { entityKey: view.entity.key }),
              },
              { cluster: true },
            ),
          },
          { baseUrl: deployment.siteUrl },
        ).find((page) => page.url.endsWith(view.path))?.alternates
      : undefined;

    return pageMetadata({
      title: view.entity?.seoTitle ?? hub("h1", { entity }),
      // The authored description, then the authored intro the page itself renders: both are
      // founder-written copy about this entity, and neither is a literal composed here.
      description:
        view.entity?.seoDescription ?? view.intro ?? hub("h1", { entity }),
      directive: view.directive,
      canonical: canonicalFor(match.locale, view.path, {
        baseUrl: deployment.siteUrl,
      }),
      ...(cluster === undefined ? {} : { alternates: cluster }),
    });
  }

  notFound();
}

/**
 * The one cast this route makes, for `src/modules/geo/ui/labels.ts`'s reason: a breadcrumb label is
 * **registry data** (`countries.ts`'s `nameKey`), and next-intl types `t()` against the literal key
 * union of the catalogue, which a dotted string held as data is not. Resolving it here — with the
 * same translator the components use — keeps the JSON-LD label and the visible label one message.
 *
 * Not exported, and deliberately placed *before* the page component rather than between the two
 * renders' bodies: `tests/unit/listing-params.test.ts` slices this file at its top-level
 * `export [default] async function` declarations and asserts each render's `parameterised`
 * pass-through alone, so a helper sitting here joins `generateMetadata`'s slice and carries no
 * `listingView(` call into it (TASK-093 + TASK-114, merged 2026-09-22).
 */
async function registryLabels(locale: string): Promise<BreadcrumbLabel> {
  const t = await getTranslations({ locale });
  // The values pass through: the walkthrough's current crumb is `{name}` filled with its h1
  // (spec 041 AC-19's reading, which `[segment]/page.tsx` documents).
  return (key, values) => (t as unknown as BreadcrumbLabel)(key, values);
}

export default async function LocaleChildRoute({ params }: ChildParams) {
  const { locale, segment, child } = await params;
  const match = await resolveLocalePath(locale, [segment, child]);

  // Spec 011's walkthrough (TASK-210): the real inbox components in phone frames, no image. The
  // legal documents at this depth are `InfoPageRoute`'s, below.
  if (
    match.kind === "infoPage" &&
    infoPage(match.pageId).family === "florists"
  ) {
    const view = await walkthroughView(match.locale);
    if (view === undefined) notFound();
    setRequestLocale(match.locale);
    return (
      <>
        <FloristsWalkthrough view={view} />
        <LanguageAlternates paths={infoPageAlternatePaths(match.pageId)} />
        <JsonLd
          nodes={infoPageJsonLd(
            match.pageId,
            match.locale,
            deploymentDescriptor(process.env),
            await registryLabels(match.locale),
          )}
        />
      </>
    );
  }

  if (match.kind === "corridor") {
    // The corridor's **shop entry** (spec 007 §2 "Internal links", spec 008 AC-20; TASK-113).
    // `corridorView()` takes the slot as data because `src/modules/geo` may not read the
    // catalogue, so this file — the one place the two modules already meet — composes them. The
    // slot stays empty unless the `country-shop-root` link id is published *and* that country's
    // shop root exists in this locale, so the corridor still links at no 404 (spec 004 AC-14).
    const view = corridorView(match.iso2, match.locale, {
      from: windowStart(),
      // The state-B chip row (spec 007 §14 A10; TASK-147) is asked for only where it can render.
      liveSlots: await corridorShopEntry(match.locale, match.iso2, {
        chips: corridorState(match.iso2, match.locale) === "live",
      }),
      waitlist: await corridorWaitlist(match.locale, match.iso2),
    });
    if (view === undefined) notFound();
    setRequestLocale(match.locale);

    const options = schemaOptions(deploymentDescriptor(process.env).siteUrl);
    const label = await registryLabels(match.locale);

    return (
      <>
        <CorridorPage
          reviews={await corridorReviews(match.locale, match.iso2)}
          view={view}
        />
        <LanguageAlternates paths={corridorAlternatePaths(view.iso2)} />
        <JsonLd
          nodes={
            options === undefined
              ? []
              : [
                  breadcrumbList(view.breadcrumb, label, options),
                  faqPage(view.faq),
                ]
          }
        />
      </>
    );
  }

  if (match.kind === "infoPage") {
    // Spec 041's legal documents (TASK-183), through the one info-page helper.
    return <InfoPageRoute pageId={match.pageId} locale={match.locale} />;
  }

  if (match.kind === "blogPost") {
    return <BlogPostRoute locale={match.locale} slug={match.slug} />;
  }

  if (match.kind === "countryShopRoot") {
    return <CountryShopRoot match={match} request={listingRequest()} />;
  }

  if (match.kind === "plan") notFound();

  if (match.kind === "categoryHub" || match.kind === "occasionHub") {
    const view = await listingView(
      { locale: match.locale, pageType: match.kind, entity: match.slug },
      { from: windowStart() },
    );
    if (view === undefined) notFound();
    setRequestLocale(match.locale);
    const alternates = (
      <LanguageAlternates
        paths={await listingAlternatePaths({
          pageType: match.kind,
          locale: match.locale,
          ...(view.entity === undefined ? {} : { entityKey: view.entity.key }),
        })}
      />
    );
    return match.kind === "categoryHub" ? (
      <>
        <CategoryHubPage view={view} />
        <ListingJsonLd view={view} />
        {alternates}
      </>
    ) : (
      <>
        <OccasionHubPage view={view} />
        <ListingJsonLd view={view} />
        {alternates}
      </>
    );
  }

  notFound();
}
