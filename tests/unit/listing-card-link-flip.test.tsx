/**
 * The tile→link flip, as a DOM diff (spec 008 §13 Q8, **AC-12**, T-12's markup half; TASK-117).
 *
 * > "publishing the id turns every card into a link with **no markup change** other than the
 * > element"
 *
 * `tests/unit/ui-shop-components.test.tsx` checks that the text is unchanged; this file checks
 * the markup. Each case renders one card as a tile (no `href`) and as a link, undoes the changes
 * the flip is allowed to make, and requires the result to equal the tile byte for byte:
 *
 *  1. the `<a>` itself, wrapped around the photograph and the caption;
 *  2. the article's `data-fo-product-card-kind`, `tile` → `link`;
 *  3. on a card that is not the page's priority card, motion 6's three parts (spec 004 §14
 *     A-founder-2026-10-19e; `cardMotion.tsx`): the shadow frame around the photograph, the
 *     name's line, and the heading's hover class. All three are `aria-hidden` or CSS only, and
 *     the frame is the photograph's own size, so the flip still moves no box.
 *
 * Anything else that differs (a second wrapper, a changed class, a moved price) leaves the two
 * strings unequal.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import type { LocaleCode } from "../../src/config/locales.ts";
import { loadMessages } from "../../src/modules/i18n";
import {
  committedMediaManifest,
  setMediaManifest,
} from "../../src/modules/ui/media/manifest.ts";
import { CARD_MOTION_HEADING } from "../../src/modules/ui/primitives/cardMotion.tsx";
import { ProductCard } from "../../src/modules/ui/shop/ProductCard.tsx";
import type {
  HubCardView,
  ListingCardView,
  ProductCardView,
} from "../../src/modules/ui/shop/viewModel.ts";
import { PRODUCT_ASSET, mediaFixture } from "./support/media-fixture.ts";

const LOCALES: readonly LocaleCode[] = ["en", "en-gb", "de", "pl"];

function render(
  card: ListingCardView,
  locale: LocaleCode,
  options: { readonly priority: boolean; readonly chooser?: boolean },
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, ["shop", "catalog", "media", "a11y"])}
      timeZone="UTC"
    >
      <ProductCard
        card={card}
        locale={locale}
        priority={options.priority}
        chooser={options.chooser ?? false}
      />
    </NextIntlClientProvider>,
  );
}

/** The heading class a card that does not move carries (`ProductCard`'s non-motion branch). */
const STILL_HEADING =
  "decoration-1 underline-offset-[5px] group-hover:underline";
const SHADOW_FRAME =
  '<div class="relative"><span aria-hidden="true" data-fo-card-shadow=""></span>';
const NAME_LINE = '<span aria-hidden="true" data-fo-card-line=""></span>';

/** Undo exactly the changes the flip may make; see the header for the list. */
function unflip(link: string, moving: boolean): string {
  const open = /<a\b[^>]*>/u.exec(link);
  if (open === null) return link;
  const start = open.index;
  const close = link.indexOf("</a>", start);
  let tile =
    link.slice(0, start) +
    link.slice(start + open[0].length, close) +
    link.slice(close + "</a>".length);
  tile = tile.replace(
    'data-fo-product-card-kind="link"',
    'data-fo-product-card-kind="tile"',
  );
  if (moving) {
    tile = tile
      .replace(SHADOW_FRAME, "")
      .replace(/<\/div>(<h[23]\b)/u, "$1")
      .replace(NAME_LINE, "")
      .replace(CARD_MOTION_HEADING, STILL_HEADING);
  }
  return tile;
}

const PRICED: ProductCardView = {
  productId: "FO-BQ-001",
  name: "Amber Hour",
  photo: {
    kind: "asset",
    assetId: PRODUCT_ASSET,
    alt: "Amber and cream roses hand-tied with kraft paper on a warm grey background",
    slot: "grid",
  },
  price: { amountMinor: 4690, currency: "EUR" },
  priceLabelKey: "catalog.price.inclusive",
  provenance: "ai",
  equivalents: null,
  slots: null,
  localSpecial: false,
};

const PLACEHOLDER: ProductCardView = {
  ...PRICED,
  photo: { kind: "placeholder", slot: "grid" },
};

const HUB_CARD: HubCardView = {
  productId: PRICED.productId,
  name: PRICED.name,
  photo: PRICED.photo,
  provenance: PRICED.provenance,
};

const CASES = [
  { name: "a priced card with a photograph", card: PRICED, chooser: false },
  {
    name: "a priced card with no photograph",
    card: PLACEHOLDER,
    chooser: false,
  },
  { name: "a hub's country-less card", card: HUB_CARD, chooser: true },
] as const;

afterEach(() => {
  setMediaManifest(committedMediaManifest);
});

describe("publishing the product id changes the card's element and nothing else (AC-12, T-12)", () => {
  for (const { name, card, chooser } of CASES) {
    for (const priority of [true, false]) {
      it(`${name}, ${priority ? "the priority card" : "a moving card"}, in every locale`, () => {
        setMediaManifest(mediaFixture());
        for (const locale of LOCALES) {
          const tile = render(card, locale, { priority, chooser });
          const link = render(
            { ...card, href: `/${locale}/poland/product/amber-hour` },
            locale,
            { priority, chooser },
          );
          expect(tile, locale).not.toContain("<a ");
          expect(link, locale).toContain(
            `href="/${locale}/poland/product/amber-hour"`,
          );
          // The control: the link really differs from the tile before it is undone.
          expect(link, locale).not.toBe(tile);
          expect(unflip(link, !priority), locale).toBe(tile);
        }
      });
    }
  }

  it("a moving card carries all three motion parts, so `unflip` undoes real markup", () => {
    setMediaManifest(mediaFixture());
    const link = render(
      { ...PRICED, href: "/en/poland/product/amber-hour" },
      "en",
      {
        priority: false,
      },
    );
    expect(link).toContain(SHADOW_FRAME);
    expect(link).toContain(NAME_LINE);
    expect(link).toContain(CARD_MOTION_HEADING);
  });
});
