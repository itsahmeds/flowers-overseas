/**
 * `ListingGrid` — the card grid (spec 008 §2, §5.3, **AC-6**, §5.4; TASK-108;
 * `docs/design/system/components.dc.html`, "Listing grid": 4-up at 1440, 2-up at 390).
 *
 * A `<ul>` with an **accessible name that carries the count**, one `<li>` per card, so a screen
 * reader is told how many bouquets there are before it walks them (§5.3's accessibility
 * paragraph, and the drawing's "semantics" note). The columns are `Grid columns="2-4"` — the set
 * spec 004 already ships — because §2's rule is that no component invents a bespoke grid.
 *
 * **One `priority` image per page** (§5.4, spec 006 AC-19): the first card of the grid is the
 * page's LCP candidate, and only when the page says so. A page that renders two grids nominates
 * one of them; `assertSinglePriority()` is the gate that catches the mistake.
 *
 * **Twelve per page, six eager** (§5.4): the grid marks nothing eager itself — `MediaAsset`
 * lazy-loads everything that is not the `priority` candidate. With 24 cards a page that alone
 * no longer keeps it inside spec 006's image-transfer budget, so the cards after the first twelve
 * defer their photographs further (`EAGER_PHOTO_CARDS`; TASK-650).
 *
 * Server Component. No client bytes, no `useState`, no fetch (§5.4).
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import { type LocaleCode } from "@/config/locales";

import type { MediaManifest } from "../media/manifest.ts";
import { Grid } from "../primitives/layout.tsx";

import { type CardProvenance, ProductCard } from "./ProductCard.tsx";
import {
  type GridProvenanceMode,
  gridProvenanceMode,
} from "./gridProvenanceMode.ts";
import type { ListingCardView } from "./viewModel.ts";

export interface ListingGridProps {
  /**
   * Priced cards on a country-scoped listing, priceless ones on a hub (spec 008 §14 **A3**). One
   * grid renders both: the geometry, the list semantics and the LCP nomination are the same
   * question on either, and a second grid would be a second place for them to drift (TASK-112).
   */
  readonly cards: readonly ListingCardView[];
  readonly locale: LocaleCode;
  /**
   * Nominate the first card's photograph as the page's single LCP candidate. Off by default: a
   * page that renders more than one grid must choose, and defaulting to "yes" would give a page
   * two preloads (spec 006 AC-19).
   */
  readonly priority?: boolean;
  readonly headingLevel?: "h2" | "h3";
  readonly manifest?: MediaManifest;
  /**
   * A full-width band inside the grid (the shop root's printed-card note, spec 004 §14 A21):
   * after the eighth card, or after the last one on a shorter page. It is an `<li>` of the list,
   * so the list holds what it says it holds; the grid's accessible name still counts cards.
   */
  readonly interlude?: ReactNode;
  /**
   * Who displays the "Example arrangement" label (spec 004 §14 A-founder-2026-10-19b clause 3).
   * `card` (the default, the dev gallery's sample): each card, at every width. `grid`: the page
   * prints the grid's one label above it (`GridProvenance` / the hubs' heading row, asking
   * `gridProvenanceMode()` with these same cards), and each card's own label stays in the HTML,
   * hidden by CSS where the grid's shows: at every width in an all-example grid, below `md` in a
   * mixed one. The country occasion's lead figure keeps its own from `md` up in either.
   */
  readonly provenance?: "card" | "grid";
  /**
   * The country occasion's lead (spec 008 §14 A16 (b)): the first card is drawn as the lead
   * figure from `md` up, and `leadItemClassName` places its `<li>` there (the page owns the
   * geometry, because it owns the band the figure sits in). It stays the first `<li>` of this
   * list at every width, so the product is one element and its URL appears once.
   */
  readonly lead?: boolean;
  readonly leadItemClassName?: string;
  /** Where the first card's `priority` holds (`ProductCard`'s `priorityAt`; the hubs). */
  readonly priorityAt?: "below-md";
  /**
   * Country-less cards that link through the chooser (spec 004 §14 A-founder-2026-10-24a items 2
   * and 6; TASK-388): each card prints `shop.price.choose` and `shop.cta.chooseCountry` and its
   * link carries `rel="nofollow"` (`ProductCard`'s `chooser`), on the commerce boards' `.cm-g4`
   * spacing (28/14 on a phone, 44/28 from `md`).
   */
  readonly chooser?: boolean;
  /** The listing's country name, for a local special's "Only in {country}" (TASK-389). */
  readonly country?: string;
}

/** What each card does with its own label, given the grid's mode (`provenance="grid"`). */
function cardProvenance(
  mode: GridProvenanceMode,
  lead: boolean,
): CardProvenance {
  if (lead) return "md";
  return mode === "all" ? "hidden" : "md";
}

/** The card after which the interlude band sits (the artboard: after the eighth). */
const INTERLUDE_AFTER = 8;

/**
 * The cards whose photographs load as the page loads; every later card's photograph waits for its
 * box to near the viewport (`ProductCard`'s `deferPhoto`; TASK-650, finding LH-4). Twelve is spec
 * 008 §5.4's page size, the one its "≤204 800 B initial image transfer" was sized for (AC-24);
 * the page is 24 cards since A-founder-2026-10-24a, and the second twelve fetched with the first
 * put a listing at 260 KB. Exported for the test that pins the cut.
 */
export const EAGER_PHOTO_CARDS = 12;

export function ListingGrid({
  cards,
  locale,
  priority = false,
  headingLevel = "h2",
  manifest,
  interlude,
  provenance = "card",
  lead = false,
  leadItemClassName,
  priorityAt,
  chooser = false,
  country,
}: ListingGridProps): ReactElement | null {
  const t = useTranslations("shop");

  // Nothing to show is not an empty grid: the listing renders `ListingEmpty` instead, and a grid
  // with no cards renders **nothing at all** — no heading, no skeleton, no "0 results"
  // (§2's states, AC-8, spec 004 §5.3's rule applied to a grid).
  if (cards.length === 0) return null;

  const mode =
    provenance === "grid"
      ? gridProvenanceMode(cards, locale, manifest)
      : undefined;

  return (
    // v2 `.grid4` (spec 004 §14 A21): two columns 32/14 apart on a phone, four columns 52/28
    // apart from `md` up.
    <Grid
      as="ul"
      columns="2-4"
      gap="none"
      aria-label={t("grid.label", { count: cards.length })}
      className={
        chooser
          ? "list-none gap-x-[14px] gap-y-[28px] md:gap-x-[28px] md:gap-y-[44px]"
          : "list-none gap-x-[14px] gap-y-[32px] md:gap-x-[28px] md:gap-y-[52px]"
      }
      data-fo-listing-grid={cards.length}
    >
      {cards.map((card, index) => [
        <li
          key={card.productId}
          // Spec 023 §5.2 (TASK-492): the card's position in the page's `view_item_list`, which
          // the deferred GA4 chunk reads for `select_item`. The same bytes for every visitor.
          data-fo-item={index}
          {...(lead && index === 0
            ? {
                "data-fo-lead-item": true,
                ...(leadItemClassName === undefined
                  ? {}
                  : { className: leadItemClassName }),
              }
            : {})}
        >
          <ProductCard
            card={card}
            headingLevel={headingLevel}
            lead={lead && index === 0}
            locale={locale}
            priority={priority && index === 0}
            {...(priorityAt === undefined || index !== 0 ? {} : { priorityAt })}
            provenance={
              mode === undefined
                ? "card"
                : cardProvenance(mode, lead && index === 0)
            }
            {...(manifest === undefined ? {} : { manifest })}
            {...(chooser ? { chooser: true } : {})}
            {...(country === undefined ? {} : { country })}
            {...(index >= EAGER_PHOTO_CARDS ? { deferPhoto: true } : {})}
          />
        </li>,
        interlude !== undefined &&
        index === Math.min(INTERLUDE_AFTER, cards.length) - 1 ? (
          <li
            className="bg-blush rounded-photo-s md:rounded-photo gap-x-xl md:py-xl col-span-full flex flex-col items-start gap-y-[12px] px-[22px] py-[28px] md:flex-row md:items-center md:justify-between md:px-[48px]"
            data-fo-listing-interlude
            key="interlude"
          >
            {interlude}
          </li>
        ) : null,
      ])}
    </Grid>
  );
}
