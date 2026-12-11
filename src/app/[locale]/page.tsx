import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { COMPANY } from "@/config/company.ts";
import { isLocaleCode } from "@/config/locales";
import { trueTrustClaims } from "@/config/trust";
import { trustFacts } from "@/lib/trust-facts";
import { featuredDestinations, homeView } from "@/modules/catalog";
import { infoPageExists, infoPagePath } from "@/modules/content";
import { destinationsHubHref, hubView } from "@/modules/geo";
import { localePath, routableLocale } from "@/modules/i18n";
import {
  JsonLd,
  type JsonLdNode,
  canonicalFor,
  deploymentDescriptor,
  itemList,
  organization,
  schemaOptions,
  webSite,
} from "@/modules/seo";
import {
  DestinationsGrid,
  HomeComingUp,
  HomeFaq,
  HomeHero,
  HomeOccasionTabs,
  HomePriceWords,
  HomeSelection,
  HowItWorks,
  ReviewsSection,
  homeItemListEntries,
} from "@/modules/ui";

import { SimplePageAnalytics } from "./page-analytics";

/**
 * `/{locale}` placeholder home (spec 003 §5.3, §5.4; TASK-034, extended by TASK-035 with the
 * per-route metadata and the locale switcher).
 *
 * **Rendering: ISR, `revalidate` 1 h, tag `home:{locale}`** — the `plan/01` §3 shape reserved for
 * the locale home, wired here so spec 004/007 inherit it rather than introducing it. The tag name
 * is produced by `homeCacheTag()` in `src/lib/cache.ts` (the `plan/01` §3 invalidation seam) so
 * the page and whatever purges it cannot disagree. Next 16 only *attaches* a tag to a cache entry
 * through `use cache` / `cacheTag()`, which needs `cacheComponents` — a repo-wide rendering
 * change that belongs to the spec that ships the first real data fetch (007/008, as
 * `src/lib/cache.ts` already records). Phase 0 has no runtime data and invalidates nothing (§5.4),
 * so the honest wiring today is time-based revalidation plus the reserved tag.
 *
 * **The AC-8 gate is `dynamicParams = false` on the `[locale]` *layout*, not here** (TASK-035,
 * closing the `/review 15` carry-forward). A segment config option on a layout governs the whole
 * subtree, so `/fr`, `/xx`, `/EN` and `/nope` are refused by the router for every page below
 * `[locale]` — present and future — and answer 404 with the x-default document of
 * `src/app/not-found.tsx`, never a redirect and never a fabricated locale (ADR-0006). Spec 004's
 * pages therefore inherit the gate instead of repeating an export they could forget. Adding a
 * locale stays a data change (AC-31): `generateStaticParams` reads the registry, so a new code is
 * prerendered by the next build with no code edit. The `notFound()` below is the defensive second
 * line for the dev server, where params are not pre-resolved.
 *
 * The `<title>`/description pair is this page's own (§7's per-route `meta.*`); the layout carries
 * only the segment default, so a page added later cannot inherit the home page's title. The
 * self-referencing canonical is spec 007's (AC-10, TASK-234): `canonicalFor()` on
 * `localePath(locale, "home")`, so no URL is written here and a cross-locale one throws.
 *
 * **TASK-052 replaced the placeholder `<h1>` with the real above-the-fold band**, and the page
 * stayed thin: it resolves the locale, publishes it to next-intl and mounts two Server Components
 * from `src/modules/ui`. Everything that could be a decision — the reserved photo slot's ratio and
 * `sizes`, the collation of the seven destinations, whether a destination is a link, and where
 * `Continue` goes — is made inside the module (`home/finder-model.ts`), which is what makes spec
 * 004 AC-11's "a country is data" proof a change under `src/config/` with **no change under
 * `src/app/`**. `meta.home.heading` is gone with the placeholder: the `<h1>` is
 * `home.hero.heading`, the artboards' headline.
 *
 * **JSON-LD (TASK-093, spec 007 AC-15).** The locale home is the one page that carries the site's
 * identity: `Organization` with the three fields `src/config/company.ts` actually holds
 * (`name`, `url`, `logo`) — no registry number, no VAT id and no address while `registered` is
 * false — and `WebSite` **without** a `SearchAction`, because there is no search until spec 008
 * ships one. Nothing else: no `FAQPage` from the five disclosures (spec 004 AC-16 keeps the
 * home's own structured data at none, and the visible FAQ here is chrome copy rather than the
 * authored 8–12 band of a corridor guide), no `Product`, no `Offer`, no rating and no review
 * (AC-16). This narrows spec 004 AC-16's "a 004 page emits no structured data" clause the same way
 * AC-10 narrows its canonical clause: 004 emits none of its own, and 007 owns what the page emits.
 *
 * The locale switcher moved off this page with TASK-048: spec 004's header hosts it on **every**
 * localised document, so rendering it here as well would put two identical switchers (and two
 * `navigation` landmarks with the same name) in the document. Every locale root still links to
 * the other three, from the header instead of from the page (§6 "Internal links", `plan/02` §11).
 */
export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = routableLocale(requested);
  if (locale === undefined) notFound();
  const t = await getTranslations({ locale: locale.code, namespace: "meta" });

  return {
    title: t("home.title"),
    description: t("home.description"),
    // Spec 007 §2 "Canonical", AC-10 (TASK-234): the home's self-canonical from the one builder,
    // on its own path, emitted whatever the robots line says. Only the canonical: the robots
    // directive stays the layout's segment default until TASK-096's flip, and the home carries no
    // hreflang cluster of its own, so neither is touched here.
    alternates: {
      canonical: canonicalFor(locale.code, localePath(locale.code, "home"), {
        baseUrl: deploymentDescriptor(process.env).siteUrl,
      }),
    },
  };
}

export default async function LocaleHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: requested } = await params;
  const locale = routableLocale(requested);
  if (locale === undefined) notFound();
  setRequestLocale(locale.code);

  const options = schemaOptions(deploymentDescriptor(process.env).siteUrl);
  // Products first (spec 004 §14 A-founder-2026-10-24a item 4; TASK-386, TASK-387): every
  // decision is the catalogue's `homeView()`; the page mounts the sections in their DOM order.
  // A locale the registry adds as data (spec 003 AC-31) reads the catalogue through its fallback
  // chain until the catalogue knows it; every launch and pseudo locale is its own code.
  const dataLocale = isLocaleCode(locale.code)
    ? locale.code
    : locale.fallbackCode !== null && isLocaleCode(locale.fallbackCode)
      ? locale.fallbackCode
      : undefined;
  if (dataLocale === undefined) notFound();
  const view = await homeView(dataLocale);
  // The destinations block at featured size (spec 051 §2.5, AC-20; TASK-661): chips for the
  // featured destinations only, then the hub link stating the hub's own count, the length of the
  // list the hub renders (spec 007 AC-37), so the two numbers cannot disagree.
  const featured = await featuredDestinations(dataLocale);
  const hubHref = destinationsHubHref(locale.code);
  const hubLink =
    hubHref === undefined
      ? undefined
      : { href: hubHref, count: hubView(locale.code).destinations.length };

  // One `ItemList` per product section, equal to its displayed cards by count, order, name and
  // URL, and carrying no price (AC-107): "Our selection", the checked occasion panel, "Coming up".
  const lists: JsonLdNode[] =
    options === undefined
      ? []
      : homeItemListEntries(view).flatMap((entries) => {
          const node = itemList(entries, options);
          return node === undefined ? [] : [node];
        });

  return (
    <>
      <main id="main">
        <HomeHero
          locale={locale.code}
          picker={view.picker}
          notOpen={view.notOpen}
          // Option 2's row, each predicate evaluated at this render (spec 004 §14
          // A-founder-2026-10-24a item 11, AC-115, AC-116; TASK-394).
          trust={{
            claims: trueTrustClaims(await trustFacts()),
            guaranteeHref: infoPageExists("guarantee", locale.code)
              ? infoPagePath("guarantee", locale.code)
              : undefined,
          }}
        />
        <HomeSelection selection={view.selection} />
        <HomeOccasionTabs occasions={view.occasions} />
        <HomePriceWords bands={view.priceBands} />
        <HomeComingUp comingUp={view.comingUp} />
        {/* Renders nothing until a completed order produces a real review (AC-15). */}
        <ReviewsSection locale={locale.code} />
        <DestinationsGrid
          featured={featured}
          hub={hubLink}
          locale={locale.code}
        />
        <HowItWorks short />
        <HomeFaq
          allTopicsHref={
            infoPageExists("help", locale.code)
              ? infoPagePath("help", locale.code)
              : undefined
          }
        />
      </main>
      <SimplePageAnalytics locale={locale.code} pageType="home" />
      <JsonLd
        nodes={
          options === undefined
            ? []
            : [
                organization(COMPANY, options),
                webSite(COMPANY.tradingName, options),
                ...lists,
              ]
        }
      />
    </>
  );
}
