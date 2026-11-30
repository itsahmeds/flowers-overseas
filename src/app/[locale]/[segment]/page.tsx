import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { infoPage } from "@/config/info-pages";
import type { LocaleCode } from "@/config/locales";
import {
  OccasionsIndexPage,
  listingAlternatePaths,
  listingView,
  localeSegmentParams,
  resolveLocalePath,
} from "@/modules/catalog";
import { infoPageAlternatePaths } from "@/modules/content";
import { BusinessPage, businessFormOpen } from "@/modules/business";
import { DestinationsHubPage, hubView } from "@/modules/geo";
import { FloristsLanding, floristsLandingView } from "@/modules/partners";
import {
  LanguageAlternates,
  alternatesFor,
  launchLocaleCodes,
  localePath,
} from "@/modules/i18n";
import {
  type BreadcrumbLabel,
  JsonLd,
  breadcrumbList,
  canonicalFor,
  deploymentDescriptor,
  infoPageJsonLd,
  pageIndexability,
  pageMetadata,
  schemaOptions,
} from "@/modules/seo";

import { BlogIndexRoute, blogIndexMetadata } from "../blog-route";
import { submitBusinessEnquiryAction } from "../business-actions";
import { InfoPageRoute, infoPageRouteMetadata } from "../info-page-route";
import { ListingJsonLd } from "../listing-json-ld";

/**
 * `/{locale}/{segment}` — **one route file for one URL depth** (spec 008 §14 **A5**, spec 007 §14
 * **A8**; TASK-109).
 *
 * Next.js allows exactly one dynamic slug **name** per (depth, position) across the whole `app/`
 * tree, route groups included, so spec 007's all-destinations hub (`/{locale}/{destinations}`) and
 * spec 008's occasions index (`/{locale}/{occasions}`) cannot each own a file: they share this
 * one, and which page a path names is `resolveLocalePath()`'s single answer, built from the same
 * existence predicates the sitemap and the crawl read.
 *
 * The union is the hub and spec 008's occasions index `/{locale}/{occasions}` (§2 row 14,
 * **AC-20**; TASK-113) — disjoint by segment, resolved by the one resolver, each mounting its own
 * module page component. The index exists only where an occasion hub does, so `/pl/okazje` is a
 * hard 404 while no occasion carries a Polish slug.
 *
 * `app/` stays thin: this file resolves, mounts one module page component, and decides nothing.
 *
 * **Rendering: ISR, `revalidate` 3600 s** (spec 007 §14 A8 lowers the corridor and hub from
 * 86 400, because a segment export cannot vary per param and this file is now shared with spec
 * 008's 3 600; the tags are unchanged and live in `src/lib/cache.ts` beside the invalidation
 * seam). `generateStaticParams` + `dynamicParams = false` make every other segment, casing variant
 * and unknown locale a hard **404 answered by the router**; a trailing slash is Next's own
 * permanent redirect to the bare URL (spec 007 §14 A6, spec 008 §14 A7). Nothing here reads a
 * cookie or a header, so the response carries no `Vary` and is byte-identical for every visitor.
 *
 * **JSON-LD** — the hub's `BreadcrumbList`, from the same `hubView()` the page renders, mounted
 * below as one `<script type="application/ld+json">` (spec 007 AC-15, TASK-093). Its second crumb
 * is the page itself and renders as text, so it announces no `item`: the markup says exactly what
 * the `<nav>` says. No `ItemList` of destinations — this page lists countries we have a guide for,
 * not products (AC-16); spec 008's listing schema is TASK-115's.
 */
export const revalidate = 3600;
export const dynamicParams = false;

/** The build's date, as the first day of the occasions index's date window (spec 007 AC-22). */
function windowStart(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The occasions index's `<head>` (spec 008 §2 row 14, **AC-20**; TASK-113).
 *
 * Its own function rather than a branch inside `generateMetadata`, because it shares nothing with
 * the hub's: a different translator namespace, a different indexability descriptor, a different
 * alternates source. What it does share is the **engine** — spec 007's `pageIndexability()`,
 * `canonicalFor()` and `alternatesFor()`, with no second robots branch written here (AC-14).
 *
 * `alternatesFor()` refuses a non-`https` origin: a development deployment emits **no** hreflang
 * rather than an invalid one (the corridor route documents the rule in full). The cluster is
 * built from `listingAlternatePaths()`, so a locale in which the index does not exist — `pl`
 * today, which has no occasion slugs — contributes no alternate.
 */
async function occasionsIndexMetadata(locale: LocaleCode): Promise<Metadata> {
  const deployment = deploymentDescriptor(process.env);
  const view = await listingView(
    { locale, pageType: "occasionsIndex" },
    { from: windowStart(), deployment },
  );
  if (view === undefined) notFound();

  const t = await getTranslations({ locale, namespace: "occasionsIndex" });
  const cluster = deployment.siteUrl.startsWith("https:")
    ? alternatesFor(
        {
          pathByLocale: await listingAlternatePaths({
            pageType: "occasionsIndex",
            locale,
          }),
        },
        { baseUrl: deployment.siteUrl },
      ).find((page) => page.url.endsWith(view.path))?.alternates
    : undefined;

  return pageMetadata({
    // The page's **own** heading and its **own** intro, which is what the page shows and what the
    // founder approved on the artboard — the hub route's `view.entity?.seoDescription ?? view.intro`
    // fallback, applied where there is no authored `<head>` pair to prefer. A separate SEO title
    // and description for this page are the founder's to write before the indexing flip; inventing
    // them here would be two unreviewed strings claiming to be approved copy, and the page is
    // `noindex,follow` until that flip anyway (ADR-0007).
    title: t("h1"),
    description: t("intro"),
    // `listingView()`'s own verdict, so the page and its head cannot disagree about whether it is
    // indexable and no robots literal is written outside `modules/seo` (AC-14).
    directive: view.directive,
    canonical: canonicalFor(locale, view.path, { baseUrl: deployment.siteUrl }),
    ...(cluster === undefined ? {} : { alternates: cluster }),
  });
}

export async function generateStaticParams(): Promise<
  { locale: string; segment: string }[]
> {
  return [...(await localeSegmentParams())];
}

interface SegmentParams {
  params: Promise<{ locale: string; segment: string }>;
}

export async function generateMetadata({
  params,
}: SegmentParams): Promise<Metadata> {
  const { locale, segment } = await params;
  const match = await resolveLocalePath(locale, [segment]);
  if (match.kind === "occasionsIndex") {
    return occasionsIndexMetadata(match.locale);
  }
  if (match.kind === "infoPage") {
    return infoPageRouteMetadata(match.pageId, match.locale);
  }
  // Spec 044's blog index (TASK-322), through the one blog helper.
  if (match.kind === "blogIndex") return blogIndexMetadata(match.locale);
  if (match.kind !== "destinationsHub") notFound();

  const t = await getTranslations({
    locale: match.locale,
    namespace: "destinationsHub",
  });
  const view = hubView(match.locale);
  const deployment = deploymentDescriptor(process.env);
  const verdict = pageIndexability(
    {
      pageType: "destinationsHub",
      locale: match.locale,
      exists: true,
      // Spec 007 §6: "the hub is indexable when at least one corridor in that locale is".
      reviewed: view.anyReviewed,
    },
    deployment,
  );

  // `alternatesFor()` refuses a non-`https` origin: a development deployment emits **no** hreflang
  // rather than an invalid one (the corridor route documents the rule in full).
  const cluster = deployment.siteUrl.startsWith("https:")
    ? alternatesFor(
        { pageType: "destinations" },
        { baseUrl: deployment.siteUrl },
      ).find((page) => page.url.endsWith(view.path))?.alternates
    : undefined;

  return pageMetadata({
    title: t("seoTitle"),
    // The country count is the length of the list the page renders, from the same `hubView()`
    // (spec 007 §14 A-orchestrator-2026-11-01b, AC-37; TASK-431): never a constant, never copy.
    description: t("seoDescription", { count: view.destinations.length }),
    directive: verdict.directive,
    canonical: canonicalFor(match.locale, view.path, {
      baseUrl: deployment.siteUrl,
    }),
    ...(cluster === undefined ? {} : { alternates: cluster }),
  });
}

/**
 * The one cast this route makes, for `src/modules/geo/ui/labels.ts`'s reason: the breadcrumb's
 * labels are **registry data** (`countries.ts`'s `nameKey`, `site-links.ts`'s keys), and next-intl
 * types `t()` against the literal key union of the catalogue, which a dotted string held as data is
 * not. Resolving them here — with the same translator the components use — is what keeps the
 * JSON-LD label and the visible label one message in one catalogue.
 */
async function registryLabels(locale: string): Promise<BreadcrumbLabel> {
  const t = await getTranslations({ locale });
  // The values pass through: an info page's current crumb is `{name}` filled with its h1 (spec 041
  // AC-19), and dropping them served the raw "{name}" in the BreadcrumbList.
  return (key, values) => (t as unknown as BreadcrumbLabel)(key, values);
}

export default async function LocaleSegmentRoute({ params }: SegmentParams) {
  const { locale, segment } = await params;
  const match = await resolveLocalePath(locale, [segment]);

  if (match.kind === "occasionsIndex") {
    const view = await listingView(
      { locale: match.locale, pageType: "occasionsIndex" },
      { from: windowStart(), deployment: deploymentDescriptor(process.env) },
    );
    if (view === undefined) notFound();
    setRequestLocale(match.locale);
    // `BreadcrumbList` + `ItemList` from this same view (`listingJsonLd()`, TASK-115).
    // `LanguageAlternates`: this page in the other locales, for the language popup (TASK-119).
    return (
      <>
        <OccasionsIndexPage view={view} />
        <ListingJsonLd view={view} />
        <LanguageAlternates
          paths={await listingAlternatePaths({
            pageType: "occasionsIndex",
            locale: match.locale,
          })}
        />
      </>
    );
  }

  if (match.kind === "infoPage") {
    // Spec 011's florists landing (TASK-210): the same resolver answer, its own page component.
    if (infoPage(match.pageId).family === "florists") {
      setRequestLocale(match.locale);
      const landing = await floristsLandingView(match.locale);
      if (landing === undefined) notFound();
      return (
        <>
          <FloristsLanding view={landing} />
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
    // Spec 048's business page (TASK-480): the same resolver answer, its own page component,
    // with the form drawn only while `business.enquiry_form` is on.
    if (infoPage(match.pageId).family === "business") {
      setRequestLocale(match.locale);
      return (
        <>
          <BusinessPage
            locale={match.locale}
            formOpen={await businessFormOpen()}
            action={submitBusinessEnquiryAction}
            now={new Date()}
          />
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
    return <InfoPageRoute pageId={match.pageId} locale={match.locale} />;
  }

  if (match.kind === "blogIndex") {
    return <BlogIndexRoute locale={match.locale} />;
  }

  if (match.kind !== "destinationsHub") notFound();
  setRequestLocale(match.locale);

  const options = schemaOptions(deploymentDescriptor(process.env).siteUrl);
  const label = await registryLabels(match.locale);

  return (
    <>
      <DestinationsHubPage locale={match.locale} />
      <LanguageAlternates
        paths={Object.fromEntries(
          launchLocaleCodes().map((code) => [
            code,
            localePath(code, "destinations"),
          ]),
        )}
      />
      <JsonLd
        nodes={
          options === undefined
            ? []
            : [breadcrumbList(hubView(match.locale).breadcrumb, label, options)]
        }
      />
    </>
  );
}
