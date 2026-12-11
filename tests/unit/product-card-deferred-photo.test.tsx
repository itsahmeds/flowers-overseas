/**
 * A card photograph below the first screen is not fetched at first paint (spec 004 AC-24's image
 * transfer, spec 008 AC-24 "initial image transfer is ≤204 800 B per page"; Lighthouse
 * `resource-summary:image:size`; TASK-650, sweep finding LH-4).
 *
 * `loading="lazy"` alone let 21 of a listing's 23 card photographs download at first paint in
 * CI's Lighthouse run (260 KB on `/en/poland/flowers` against 204 800 B): the browser's own lazy
 * distance there is about 3 000 px, four screens of a phone grid. Every card photograph that is
 * not the page's priority image is therefore a `content-visibility: auto` box. Its 4∶5 box, its
 * rounded clip and its blurred placeholder background are the box's own and paint as before, so
 * nothing on the page looks different; while the box is far from the viewport its contents are
 * skipped, and a skipped lazy image is not requested until the box comes within the browser's
 * margin of the viewport.
 *
 * The priority card never carries it: the LCP photograph and its ancestors keep exactly their
 * markup (spec 006 AC-19, spec 004 AC-44). The browser half of the claim (what is fetched at first
 * paint) is `tests/e2e/listing-image-transfer.spec.ts`.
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
import {
  DEFERRED_CARD_PHOTO_CLASS,
  ProductCard,
} from "../../src/modules/ui/shop/ProductCard.tsx";
import type { ProductCardView } from "../../src/modules/ui/shop/viewModel.ts";
import { PRODUCT_ASSET, mediaFixture } from "./support/media-fixture.ts";

const CARD: ProductCardView = {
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
  href: "/en/poland/product/amber-hour",
};

function render(
  card: ProductCardView,
  options: { readonly priority: boolean; readonly locale?: LocaleCode },
): string {
  const locale = options.locale ?? "en";
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, ["shop", "catalog", "media", "a11y"])}
      timeZone="UTC"
    >
      <ProductCard card={card} locale={locale} priority={options.priority} />
    </NextIntlClientProvider>,
  );
}

interface PhotoBox {
  /** The `Photo` div's classes. */
  readonly classes: readonly string[];
  /** The first `<img>` tag inside it. */
  readonly image: string;
}

/** The photograph's own box: the `Photo` div that holds the `<picture>` (no DOM in this suite). */
function photoBox(html: string): PhotoBox {
  const open = new RegExp(
    `<div class="([^"]*)"[^>]*data-fo-media-asset="${PRODUCT_ASSET}"[^>]*>`,
    "u",
  ).exec(html);
  if (open?.[1] === undefined) {
    throw new Error("the card rendered no photograph box");
  }
  const image = /<img\b[^>]*>/u.exec(html.slice(open.index))?.[0];
  if (image === undefined) throw new Error("the photograph box holds no image");
  return { classes: open[1].split(/\s+/u), image };
}

function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag)?.[1];
}

afterEach(() => {
  setMediaManifest(committedMediaManifest);
});

describe("a card photograph below the first screen is not fetched at first paint (LH-4)", () => {
  it("the class is exactly `content-visibility: auto` and nothing else", () => {
    expect(DEFERRED_CARD_PHOTO_CLASS).toBe("[content-visibility:auto]");
  });

  for (const locale of ["en", "en-gb", "de", "pl"] as const) {
    it(`a non-priority card's photograph box carries it (${locale})`, () => {
      setMediaManifest(mediaFixture());
      const box = photoBox(render(CARD, { priority: false, locale }));
      expect(box.classes).toContain(DEFERRED_CARD_PHOTO_CLASS);
      // The box keeps everything that makes it look the same: its ratio, its clip and its corners.
      expect(box.classes).toEqual(
        expect.arrayContaining([
          "photo",
          "overflow-hidden",
          "aspect-[4/5]",
          "rounded-photo-s",
        ]),
      );
      // Its image is still the lazy, low-priority one, with the URL a crawler reads in the HTML.
      expect(attribute(box.image, "loading")).toBe("lazy");
      expect(attribute(box.image, "src")).toContain(`/${PRODUCT_ASSET}/`);
    });
  }

  it("the priority card's photograph box does not: the LCP image paints at once", () => {
    setMediaManifest(mediaFixture());
    const html = render(CARD, { priority: true });
    const box = photoBox(html);
    expect(box.classes).not.toContain(DEFERRED_CARD_PHOTO_CLASS);
    expect(html).not.toContain("content-visibility");
    expect(attribute(box.image, "loading")).toBe("eager");
  });

  it("a card with no photograph has no box to defer", () => {
    setMediaManifest(mediaFixture());
    const html = render(
      { ...CARD, photo: { kind: "placeholder", slot: "grid" } },
      { priority: false },
    );
    expect(html).not.toContain("content-visibility");
  });
});
