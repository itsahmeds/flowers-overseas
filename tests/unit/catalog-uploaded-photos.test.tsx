/**
 * Approved uploaded photos on the public site (spec 012b §2.2, §2.7, AC-23's render half;
 * TASK-524).
 *
 *  1. `withUploadedPhotos()`: an upload replaces its product's seed photos and no other product's;
 *     no upload leaves the seed manifest itself.
 *  2. The composition root: the seed media file wherever the deployment has no build login or is
 *     not a database environment, so the clean-env build renders the committed photos.
 *  3. One source: with the database provider answering an upload, the card, the PDP gallery, the
 *     schema `image` and the rendered `<img>` all show the upload, with the editor's alt, and a
 *     locale with no alt shows the placeholder.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MediaManifest } from "../../src/modules/ui/media/manifest.ts";

const answered = vi.hoisted(() => ({
  manifest: undefined as MediaManifest | undefined,
}));

vi.mock("../../src/modules/catalog/providers.ts", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/modules/catalog/providers.ts")
    >();
  return {
    ...actual,
    mediaProvider: () =>
      answered.manifest === undefined
        ? actual.mediaProvider()
        : { photos: () => Promise.resolve(answered.manifest) },
  };
});

const { productCardView, productView, getProduct } =
  await import("../../src/modules/catalog/index.ts");
const { galleryImageSources } =
  await import("../../src/modules/catalog/productSchema.ts");
const { catalogPhotos } = await import("../../src/modules/catalog/photos.ts");
const { dbMediaProvider } =
  await import("../../src/modules/catalog/db/index.ts");
const { staticMediaProvider } =
  await import("../../src/modules/catalog/static/index.ts");
const { mediaProviderFor } =
  await import("../../src/modules/catalog/providers.ts");
const uploads = await import("../../src/modules/catalog/uploaded-photos.ts");
const { MediaAsset } = await import("../../src/modules/ui/index.ts");
const {
  assetsForProduct,
  committedMediaManifest,
  getMediaManifest,
  setMediaManifest,
} = await import("../../src/modules/ui/media/manifest.ts");

const SKU = "FO-BQ-001";
const OTHER_SKU = "FO-BQ-002";
const ATTACHMENT = "3f0c1e9a-5b7d-4c2e-8a1f-6d4b2c9e7a10";
const ASSET = "8b2d4f6a-1c3e-4a5b-9d7f-2e4c6a8b0d12";
const ALT_EN = "Twelve red garden roses tied with eucalyptus in kraft paper";
const NOW = new Date("2026-09-09T07:00:00Z");

const UPLOAD = {
  attachmentId: ATTACHMENT,
  sku: SKU,
  source: "partner",
  sort: 0,
  isPrimary: true,
  variants: [384, 1080].flatMap((width) =>
    (["avif", "webp"] as const).map((format) => ({
      variant: String(width),
      format,
      width,
      height: width * 1.25,
      bytes: 9000,
      objectKey: `product/${ASSET}/${String(width)}.${format}`,
    })),
  ),
  alt: { en: ALT_EN },
};

const LARGEST_WEBP = `https://media.flowersoverseas.com/product/${ASSET}/1080.webp`;

afterEach(() => {
  answered.manifest = undefined;
  setMediaManifest(committedMediaManifest);
});

describe("withUploadedPhotos(): an upload replaces its product's seed photos", () => {
  it("leaves the seed manifest itself when there is no upload", () => {
    expect(uploads.withUploadedPhotos(committedMediaManifest, [])).toBe(
      committedMediaManifest,
    );
  });

  it("gives the product its uploads only, in place of its seed photos", () => {
    const merged = uploads.withUploadedPhotos(committedMediaManifest, [UPLOAD]);
    expect(assetsForProduct(SKU, merged).map((asset) => asset.id)).toEqual([
      ATTACHMENT,
    ]);
  });

  it("leaves every other product's seed photos as they are", () => {
    const merged = uploads.withUploadedPhotos(committedMediaManifest, [UPLOAD]);
    expect(assetsForProduct(OTHER_SKU, merged)).toEqual(
      assetsForProduct(OTHER_SKU, committedMediaManifest),
    );
  });
});

describe("mediaProviderFor(): the seed media file unless the deployment reads the database", () => {
  it("reads the database in a database environment with the build login", () => {
    expect(mediaProviderFor("staging", true)).toBe(dbMediaProvider);
  });

  it("reads the seed media file without the build login (the clean-env build)", () => {
    expect(mediaProviderFor("staging", false)).toBe(staticMediaProvider);
  });

  it("reads the seed media file in development, login or not", () => {
    expect(mediaProviderFor("development", true)).toBe(staticMediaProvider);
  });

  it("installs nothing in the static source: a fixture in force stays in force", async () => {
    const fixture: MediaManifest = { assets: [], variants: [], alt: {} };
    setMediaManifest(fixture);
    await catalogPhotos();
    expect(getMediaManifest()).toBe(fixture);
  });
});

describe("one source: the card, the gallery, the schema image and the <img> show the upload", () => {
  const withUpload = (): void => {
    answered.manifest = uploads.withUploadedPhotos(committedMediaManifest, [
      UPLOAD,
    ]);
  };

  it("installs the database's photos as the manifest in force", async () => {
    withUpload();
    await catalogPhotos();
    expect(getMediaManifest()).toBe(answered.manifest);
  });

  it("puts the upload on the card with the editor's alt", async () => {
    withUpload();
    const product = await getProduct(SKU);
    if (product === null) throw new Error(SKU);
    const card = await productCardView(product, "en", "PL", { now: NOW });
    expect(card.photo).toEqual({
      kind: "asset",
      assetId: ATTACHMENT,
      alt: ALT_EN,
      slot: "grid",
    });
  });

  it("shows the placeholder on the card in a locale with no alt", async () => {
    withUpload();
    const product = await getProduct(SKU);
    if (product === null) throw new Error(SKU);
    const card = await productCardView(product, "pl", "PL", { now: NOW });
    expect(card.photo.kind).toBe("placeholder");
  });

  it("makes the upload the gallery's hero, and the schema image its largest WebP", async () => {
    withUpload();
    const view = await productView(
      { locale: "en", countryIso: "PL", sku: SKU },
      { parameterised: false, now: NOW },
    );
    if (view === undefined) throw new Error(SKU);
    expect(view.gallery).toEqual({
      kind: "photos",
      hero: { assetId: ATTACHMENT, alt: ALT_EN },
      thumbs: [],
    });
    expect(galleryImageSources(view)).toEqual([LARGEST_WEBP]);
  });

  it("renders the <img> from the bucket under the upload's object key", async () => {
    withUpload();
    await catalogPhotos();
    const html = renderToStaticMarkup(
      <MediaAsset assetId={ATTACHMENT} locale="en" slot="grid" />,
    );
    expect(html).toContain(`src="${LARGEST_WEBP}"`);
  });
});

describe("productOffer(): `image` is the gallery's sources, made absolute", () => {
  const OFFER = {
    name: "Amber Hour",
    sku: SKU,
    path: "/en/poland/product/amber-hour",
    offer: {
      price: "54.90",
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      eligibleRegion: "PL",
      priceValidUntil: null,
      shippingRate: { value: "0.00", currency: "EUR" },
      returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
    },
  };
  const BASE = { baseUrl: "https://flowersoverseas.com" } as const;

  it("lists each source, a root-relative one on the site's origin", async () => {
    const { productOffer } = await import("../../src/modules/seo/index.ts");
    const node = productOffer(
      { ...OFFER, images: ["/media/fo-bq-001-hero/1080.webp", LARGEST_WEBP] },
      BASE,
    );
    expect(node["image"]).toEqual([
      "https://flowersoverseas.com/media/fo-bq-001-hero/1080.webp",
      LARGEST_WEBP,
    ]);
  });

  it("has no `image` when the gallery shows the placeholder", async () => {
    const { productOffer } = await import("../../src/modules/seo/index.ts");
    expect(productOffer({ ...OFFER, images: [] }, BASE)).not.toHaveProperty(
      "image",
    );
  });
});
