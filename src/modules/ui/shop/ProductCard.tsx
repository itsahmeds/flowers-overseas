/**
 * `ProductCard` — the one card every country-scoped listing renders (spec 008 §2 "The product card
 * contract", §5.2, §5.3, **AC-6**, §13 Q8, T-06; TASK-108;
 * `docs/design/system/components.dc.html`, "Listing and card blocks", rows 1–4).
 *
 * **What it renders, and it is the whole list** (AC-6 as amended by spec 004 §14
 * A-founder-2026-10-19b; TASK-285): the photograph or the wordless, `aria-hidden` placeholder box
 * (spec 043 AC-14; TASK-290) in a fixed 4∶5 box,
 * the product name as the card's heading, **one** all-in price through `formatMoney`, its
 * `catalog.price.inclusive` ("Includes VAT and delivery"; the authored legal formula in `de` and
 * `pl`) as visually hidden text in the price element while the grid prints
 * `shop.grid.pricesInclude` once above itself (spec 008 §14 A-orchestrator-2026-12-10l; TASK-628),
 * and the honesty label wherever the asset it displayed is `ai`, displayed or hidden as the grid's
 * rule says (`provenance`).
 *
 * **What it cannot render**, and the mechanism rather than the promise: `ProductCardViewSchema`
 * has no field for a rating, a star, a review count, a badge, a delivery-timing claim, a
 * strike-through, an old price, a countdown or an add-to-basket, so there is nothing here to
 * render one *from* (§8, §5.2). The component takes one `ProductCardView` and no loose props.
 *
 * **Tile or link, one geometry** (§13 Q8, AC-12). Until spec 009 publishes the `product` link id
 * the view model carries no `href`, and the card renders as an `<article>` with no `<a>` inside
 * it — never a link to a URL that 404s (spec 004 AC-14, 007 AC-17). When the id is published the
 * same children are wrapped in one `<a>`: same elements, same order, same box, so the flip is a
 * data change that costs zero layout shift and no template edit.
 *
 * **Price**: a `Money` in, `formatMoney` out. No component here receives a number, computes a
 * total or touches `Intl` (`fo/no-adhoc-intl`, `fo/no-float-money`; §5.2). The name and the price
 * are wrapped in `<bdi>` so a Latin product name inside an RTL run — `/ar-XB`, and Arabic when it
 * ships — cannot reorder the digits of the price beside it (T-30).
 *
 * **"From" and the equivalents line** (spec 004 §14 A-founder-2026-10-24a items 7 and 8, which
 * reverse A-founder-2026-10-19b clause 2; spec 008 AC-6 as amended; TASK-389): a country card
 * prints `catalog.price.from` around the smallest size's exact all-in price, the inclusive
 * wording (hidden), and under it, smaller, the view model's `equivalents` through
 * `catalog.price.equivalents` (absent where it is `null`), then item 10's countdown box
 * (`DeliveryCountdown`, its line hidden as served; TASK-393) and, on a local special,
 * `shop.card.localSpecial`. The `ItemList` builder reads no price at all.
 *
 * **Or no price at all** (spec 008 §14 **A3**, **AC-7**; TASK-112). A destination-less hub shows
 * the same card with the money removed: it takes a `HubCardView`, which is this schema without
 * `price` and `priceLabelKey`, and prints the photograph and the name only (A-founder-2026-10-19b
 * clause 4: the page says once, above the grid, why there is no price). There is no second card
 * component — the geometry, the heading level, the photo box and
 * the provenance note are the same objects on both hubs and every country-scoped listing, which is
 * what keeps a card lifted from one surface to another from changing its claims. Which branch is
 * taken is decided by the **shape**, through `hasCardPrice()`: a country-scoped card cannot reach
 * the priceless branch, because its schema has no way to be missing a price.
 *
 * Server Component. No state, no client bytes (§5.4). Its hover motion (motion 6, premium: a 4 px
 * lift, a 6 % photo zoom, a shadow layer fading in and the name's line drawing; spec 004 §14
 * A-founder-2026-10-19e) is CSS on `data-fo-card-motion` and the two `cardMotion.tsx` layers, and
 * the priority card has none of them.
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import { type LocaleCode } from "@/config/locales";
import { formatMoney } from "@/modules/i18n";
import { CHOOSER_LINK_REL } from "@/modules/seo";

import { MediaAsset } from "../media/MediaAsset.tsx";
import type { MediaManifest } from "../media/manifest.ts";
import { MediaProvenanceNote } from "../media/MediaProvenanceNote.tsx";
import {
  CARD_MOTION_ATTRIBUTE,
  CARD_MOTION_HEADING,
  CardMotionFrame,
  CardMotionLine,
} from "../primitives/cardMotion.tsx";
import { Photo } from "../primitives/Photo.tsx";
import { Price } from "../primitives/Price.tsx";
import { Stack } from "../primitives/layout.tsx";
import { Display } from "../primitives/typography.tsx";

import { DeliveryCountdown } from "./DeliveryCountdown.tsx";
import { equivalentsMessageValues } from "./equivalents.ts";
import { type ListingCardView, hasCardPrice } from "./viewModel.ts";

export interface ProductCardProps {
  readonly card: ListingCardView;
  readonly locale: LocaleCode;
  /**
   * The page's single LCP candidate — the first photograph of the first card, and nowhere else
   * (§5.4, spec 006 AC-19). The grid decides; the card obeys.
   */
  readonly priority?: boolean;
  /** `h2` inside a listing; `h3` where the gallery nests the grid under its own heading. */
  readonly headingLevel?: "h2" | "h3";
  /**
   * The manifest the page resolved against, where it is not the committed one
   * (`/dev/components`). It changes which assets display, never whether a generated one is
   * labelled.
   */
  readonly manifest?: MediaManifest;
  /**
   * Where the "Example arrangement" label is displayed (spec 004 §14 A-founder-2026-10-19b
   * clause 3; `gridProvenanceMode()`). It is in the server HTML in every mode (spec 006 AC-17);
   * only CSS differs. `card` (the default, outside a listing grid): under the card at every width.
   * `md`: under the card from `md` up only, because below `md` the grid prints it once, above
   * itself (a mixed grid, and the country occasion's lead figure). `hidden`: at no width, because
   * the grid prints it once at every width (an all-example grid).
   */
  readonly provenance?: CardProvenance;
  /**
   * The country occasion's lead (spec 008 §14 **A16 (b)**; spec 004 §14 A24 clause 2 (b)): from
   * `md` up the name, the price and the label sit on a white card over the foot of the photograph,
   * as the artboard's lead figure draws them; below `md` the card is an ordinary grid card. One
   * element at every width; only its CSS differs.
   */
  readonly lead?: boolean;
  /**
   * Where `priority` holds (spec 004 §14 A24 clause 5): `below-md` on a hub, whose lead figure is
   * the priority image from `md` up. The card then carries its photograph twice in one box slot,
   * each displayed at one width: the priority copy below `md` (preloaded with `media`, and never
   * downloaded from `md` up) and a lazy copy from `md` up. One card, one link, one heading.
   */
  readonly priorityAt?: "below-md";
  /**
   * The country-less card's purchase entry (spec 004 §14 A-founder-2026-10-24a items 2 and 8; spec
   * 008 AC-6's first form; TASK-386): a priceless card that links through the chooser prints, in
   * the price's reserved box, `shop.price.choose` ("Choose a country to see the price") and, as its
   * action line, `shop.cta.chooseCountry` ("Choose where to send"), and its link carries
   * `rel="nofollow"` (AC-76: every link to the chooser does). No amount, currency, equivalents or
   * slot: the card has no field one could come from. Ignored on a priced card. The home builds it;
   * the hubs (TASK-388) and the menu's featured card reuse it.
   */
  readonly chooser?: boolean;
  /**
   * The listing's country name, resolved, for `shop.card.localSpecial` ("Only in {country}") on a
   * card whose `localSpecial` is true (spec 008 AC-6; TASK-389). Without it no label prints.
   */
  readonly country?: string;
  /**
   * Defer this card's photograph until its box nears the viewport (`DEFERRED_CARD_PHOTO_CLASS`;
   * TASK-650). The listing grid sets it on its cards after the first twelve; ignored on the
   * priority card.
   */
  readonly deferPhoto?: boolean;
}

/** Where a card's own example label is displayed (`ProductCardProps.provenance`). */
export type CardProvenance = "card" | "md" | "hidden";

/** The CSS each mode puts on the label's wrapper. `display: none` only, never removal. */
const CARD_PROVENANCE_CLASS: Readonly<
  Record<Exclude<CardProvenance, "card">, string>
> = {
  md: "max-md:hidden",
  hidden: "hidden",
};

/** The 4∶5 box, in every state. Named once so the four states cannot drift apart. */
const CARD_RATIO = "card" as const;

/**
 * The photograph box of a card the grid defers (`deferPhoto`, never the priority card) is a
 * `content-visibility: auto` box (spec 004 AC-24 and spec 008 AC-24, "initial image transfer is
 * ≤204 800 B per page"; Lighthouse `resource-summary:image:size`; TASK-650, finding LH-4).
 *
 * `loading="lazy"` alone does not keep a listing's lower rows off the wire: the browser's lazy
 * distance is its own, about 3 000 px in CI's Lighthouse run, so 21 of a listing's 23 card
 * photographs (260 KB on `/en/poland/flowers`) downloaded at first paint. A skipped box's contents
 * are not rendered, and a lazy image inside them is not requested until the box comes within the
 * browser's margin of the viewport. `ListingGrid` defers the cards after the first twelve (spec
 * 008 §5.4's page size before it became 24), so first paint fetches at most a twelve-card page,
 * about 135 KB on a phone. Only there: a home's or a product page's cards keep plain lazy loading.
 *
 * **Nothing on the page looks different.** The box's own 4∶5 `aspect-ratio`, `overflow: hidden`,
 * rounded corners and blurred placeholder background are the element's own and are laid out and
 * painted as before, so a skipped box is the same size and shows what a not-yet-loaded lazy box
 * already showed; the paint containment it adds clips exactly what `overflow-hidden` clips. The
 * server HTML is unchanged apart from the class: the `<img>`, its `srcset` and its alt are all in
 * the document for a crawler. The priority card never carries it (the LCP photograph paints at
 * once, spec 006 AC-19, spec 004 AC-44).
 */
export const DEFERRED_CARD_PHOTO_CLASS = "[content-visibility:auto]";

export function ProductCard({
  card,
  locale,
  priority = false,
  headingLevel = "h2",
  manifest,
  provenance = "card",
  lead = false,
  priorityAt,
  chooser = false,
  country,
  deferPhoto = false,
}: ProductCardProps): ReactElement {
  const catalog = useTranslations("catalog");
  const shop = useTranslations("shop");
  // The chooser form applies to a priceless card only: a priced card is already in a country.
  const asks = chooser && !hasCardPrice(card);
  // Motion 6 moves a card that links to its page and is not the priority card (AC-44): the LCP
  // photograph and its ancestors carry no transition, no shadow layer and no line.
  const moving = card.href !== undefined && !priority;

  const photoBox =
    card.photo.kind === "asset" && priority && priorityAt === "below-md" ? (
      <>
        <MediaAsset
          assetId={card.photo.assetId}
          className="md:hidden"
          displayedAt="below-md"
          locale={locale}
          priority
          productName={card.name}
          ratio={CARD_RATIO}
          slot={card.photo.slot}
          {...(manifest === undefined ? {} : { manifest })}
        />
        <MediaAsset
          assetId={card.photo.assetId}
          className="max-md:hidden"
          displayedAt="md-up"
          locale={locale}
          productName={card.name}
          ratio={CARD_RATIO}
          slot={card.photo.slot}
          {...(manifest === undefined ? {} : { manifest })}
        />
      </>
    ) : card.photo.kind === "asset" ? (
      <MediaAsset
        assetId={card.photo.assetId}
        {...(deferPhoto && !priority
          ? { className: DEFERRED_CARD_PHOTO_CLASS }
          : {})}
        locale={locale}
        priority={priority}
        productName={card.name}
        ratio={CARD_RATIO}
        slot={card.photo.slot}
        {...(manifest === undefined ? {} : { manifest })}
      />
    ) : (
      // No asset at all for this product: the wordless, `aria-hidden` box, and **no `<img>`**: the
      // same box the asset path degrades to, so the two placeholder routes are one rendered
      // result (spec 006 §5.3, `plan/10` §3; spec 043 §5.3 F, AC-14).
      <Photo
        decorative
        ratio={CARD_RATIO}
        dataset={{
          "data-fo-media-slot": card.photo.slot,
          "data-fo-media-placeholder": "no-asset",
        }}
      />
    );

  const photo = moving ? (
    <CardMotionFrame>{photoBox}</CardMotionFrame>
  ) : (
    photoBox
  );

  const provenanceNote =
    card.photo.kind === "asset" ? (
      <MediaProvenanceNote
        assetIds={[card.photo.assetId]}
        locale={locale}
        {...(manifest === undefined ? {} : { manifest })}
      />
    ) : null;
  // Where the grid prints the label once, this one stays in the HTML and is hidden by CSS (spec 004
  // §14 A-founder-2026-10-19b clause 3's mechanism); the default keeps the shipped markup exactly.
  const note =
    provenanceNote === null || provenance === "card" ? (
      provenanceNote
    ) : (
      <div
        className={CARD_PROVENANCE_CLASS[provenance]}
        data-fo-card-provenance={provenance}
      >
        {provenanceNote}
      </div>
    );

  const caption: ReactNode = (
    <>
      {/* The card name: Fraunces at the `h3` step (21/18), 14 px under the photograph (10 on a
          phone), and a real heading, because §5.3 requires the card's name to *be* its heading
          and the price to be adjacent text. On a moving card the line draws under it on hover
          (one line, never a `text-decoration` too); the priority card's name underlines. */}
      <Display
        as={headingLevel}
        size="lg"
        className={`${asks ? "mt-[9px] md:mt-[12px]" : "mt-[10px] md:mt-[14px]"} ${
          moving
            ? CARD_MOTION_HEADING
            : "decoration-1 underline-offset-[5px] group-hover:underline"
        }`}
      >
        <bdi>{card.name}</bdi>
        {moving ? <CardMotionLine /> : null}
      </Display>
      {/* One price line: the amount alone, with "Includes VAT and delivery"
          (`catalog.price.inclusive`, spec 003's price-display text) visually hidden in it; the
          grid says it once, visibly (spec 008 §14 A-orchestrator-2026-12-10l). A hub card prints
          nothing here: the page says once why there is no price (spec 004 §14
          A-founder-2026-10-19b clauses 1 and 4). */}
      {hasCardPrice(card) ? (
        <>
          {/* The country form (spec 008 AC-6 as amended; spec 004 §14 A-founder-2026-10-24a
              items 7 and 8; TASK-389): "from" the smallest size's exact all-in price, the
              inclusive wording (visually hidden), and under it, smaller, the equivalents line in item 7's order
              (absent when the rate is past its display bound or the price is the fallback). */}
          <Price
            className="mt-[2px] md:mt-[6px]"
            amount={catalog("price.from", {
              price: formatMoney(card.price, locale),
            })}
            qualifier={catalog("price.inclusive")}
            equivalents={
              card.equivalents === null
                ? undefined
                : catalog(
                    "price.equivalents",
                    equivalentsMessageValues(card.equivalents, locale),
                  )
            }
          />
        </>
      ) : asks ? (
        <>
          {/* The reserved price box, with no price in it (the founder's "b", 2026-10-24). */}
          <p
            className="text-ink-muted m-0 mt-[5px] text-sm leading-[1.35]"
            data-fo-card-ask=""
          >
            {shop("price.choose")}
          </p>
          <p
            className="text-link m-0 mt-[6px] inline-flex items-center gap-[6px] self-start text-sm font-bold underline decoration-[1.5px] underline-offset-4 after:inline-block after:no-underline after:content-['→']"
            data-fo-card-cta=""
          >
            {shop("cta.chooseCountry")}
          </p>
        </>
      ) : null}
    </>
  );

  const body: ReactNode = lead ? (
    <>
      {photo}
      {/* The lead figure's tag from `md` up: the card's own name, price and label on a white card
          over the photograph's foot (the country occasion artboard). The price is this card's
          `formatMoney` output: the tag is the card, larger (price shown = price charged). */}
      <div
        className="md:bg-card md:rounded-field md:absolute md:start-[16px] md:end-[16px] md:bottom-[16px] md:px-[20px] md:pt-[6px] md:pb-[16px] md:shadow-(--shadow-letter)"
        data-fo-lead-tag
      >
        {caption}
        {note === null ? null : <div className="md:mt-[8px]">{note}</div>}
      </div>
    </>
  ) : (
    <>
      {photo}
      {caption}
    </>
  );

  return (
    <Stack
      as="article"
      gap="xs"
      {...(lead ? { className: "md:relative", "data-fo-lead": true } : {})}
      data-fo-product-card={card.productId}
      data-fo-product-card-kind={card.href === undefined ? "tile" : "link"}
      data-fo-product-card-money={hasCardPrice(card) ? "priced" : "none"}
    >
      {card.href === undefined ? (
        body
      ) : (
        <a
          className="group flex flex-col"
          href={card.href}
          // The chooser is `noindex` and robots-disallowed; every link to it says so (AC-76).
          {...(asks ? { rel: CHOOSER_LINK_REL } : {})}
          // Motion 6 (spec 004 §14 A-founder-2026-10-19e; TASK-277): the card lifts 4 px and its
          // photograph zooms 6 % inside its clipped box on a fine pointer's hover (`globals.css`).
          {...(moving ? CARD_MOTION_ATTRIBUTE : {})}
        >
          {body}
        </a>
      )}
      {hasCardPrice(card) ? (
        <>
          {/* Item 10's delivery line (TASK-393): with the country's slots, the countdown's box,
              its line hidden until the motion module finds it true; without them (no orders
              taken), the empty reserved box (`.cm-cd.hold`). */}
          {card.slots === null ? (
            <p
              aria-hidden="true"
              className="text-included invisible m-0 mt-[6px] flex min-h-[18px] items-center gap-[6px] text-xs font-bold"
              data-fo-card-countdown=""
            />
          ) : (
            <DeliveryCountdown
              className="mt-[6px] text-xs"
              slots={card.slots}
            />
          )}
          {card.localSpecial && country !== undefined ? (
            <span
              className="bg-leaf-wash text-ink mt-[6px] inline-flex min-h-[22px] items-center self-start rounded-full px-[9px] text-xs font-bold"
              data-fo-card-local=""
            >
              {shop("card.localSpecial", { country })}
            </span>
          ) : null}
        </>
      ) : null}
      {lead ? null : note}
    </Stack>
  );
}
