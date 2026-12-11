/**
 * A page's one `priority` image is served from the site's own origin (TASK-650, finding LH-3;
 * `docs/decisions/2026-12-11-lcp-image-site-origin.md`, widening the founder's option (a) of
 * 2026-10-03).
 *
 * CI's Lighthouse simulates the first request to a second origin as a fresh DNS lookup, TCP and TLS
 * handshake that no `preconnect` shortens, and that chain put every page whose LCP element is a
 * bucket photograph over the 2 000 ms budget. So the `priority` image's `srcset`, `src` and preload
 * name `/media/{key}` on this origin, `next.config.ts` rewrites that path to the same object on the
 * bucket, and every other photograph stays on `MEDIA_ORIGIN`.
 *
 * The served half (the rewrite answers 200 with the immutable year) is
 * `tests/e2e/media-delivery.spec.ts`; the number is CI's Lighthouse job.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  MEDIA_ORIGIN,
  MEDIA_PROXY_PATH,
  mediaProxyRewriteRules,
  siteOriginMediaUrl,
} from "../../src/lib/media-origin.ts";
import { MediaAsset } from "../../src/modules/ui/media/MediaAsset.tsx";
import {
  priorityVariantLoader,
  setVariantLoader,
} from "../../src/modules/ui/media/loader.ts";
import { preloadArgsFor } from "../../src/modules/ui/media/preload.ts";
import { resolveMedia } from "../../src/modules/ui/media/resolve.ts";

/** A committed product photograph on the bucket (`seed/data/media-variants.json`). */
const ASSET = "fo-bq-001-hero";

/** Every URL a rendered `<picture>` names: `srcset` candidates and `src`. */
function urls(html: string): readonly string[] {
  const found: string[] = [];
  for (const match of html.matchAll(/\s(srcSet|srcset|src)="([^"]*)"/gu)) {
    const value = match[2] ?? "";
    if (value.startsWith("data:")) continue;
    for (const candidate of value.split(",")) {
      const url = candidate.trim().split(/\s+/u)[0] ?? "";
      if (url !== "") found.push(url);
    }
  }
  return found;
}

describe("siteOriginMediaUrl()", () => {
  it("moves a bucket URL in the `media/` key space onto this origin, keeping the key", () => {
    expect(
      siteOriginMediaUrl(`${MEDIA_ORIGIN}/media/fo-bq-001-hero/384.avif`),
    ).toBe("/media/fo-bq-001-hero/384.avif");
  });

  it("leaves every other URL as it was", () => {
    for (const url of [
      `${MEDIA_ORIGIN}/derived/fo-bq-001-hero/384.avif`,
      "/media/home-hero/828.avif",
      "https://example.test/media/a/1.avif",
      `${MEDIA_ORIGIN}.evil.test/media/a/1.avif`,
    ]) {
      expect(siteOriginMediaUrl(url), url).toBe(url);
    }
  });
});

describe("mediaProxyRewriteRules()", () => {
  it("answers `/media/*` on this origin from the same key on the bucket", () => {
    expect(MEDIA_PROXY_PATH).toBe("/media/");
    expect(mediaProxyRewriteRules()).toEqual([
      {
        source: "/media/:path*",
        destination: `${MEDIA_ORIGIN}/media/:path*`,
      },
    ]);
  });

  it("is mounted in `afterFiles`: after `public/` (the committed hero), before the dynamic routes", () => {
    // `next.config.ts` asserts the build environment at import time, so the wiring is read.
    const config = readFileSync(
      resolve(import.meta.dirname, "../../next.config.ts"),
      "utf8",
    );
    expect(config).toMatch(/afterFiles:\s*mediaProxyRewriteRules\(\)/u);
  });
});

describe("the priority image's URLs are on this origin, every other image's on the bucket", () => {
  it("resolveMedia: `priority` moves srcset and src, and nothing else changes", () => {
    const plain = resolveMedia({ assetId: ASSET, locale: "en" });
    const priority = resolveMedia({
      assetId: ASSET,
      locale: "en",
      priority: true,
    });
    if (plain.kind !== "image" || priority.kind !== "image") {
      throw new Error(`${ASSET} must resolve to an image in en`);
    }
    expect(plain.fallbackSrc.startsWith(`${MEDIA_ORIGIN}/media/`)).toBe(true);
    expect(priority.fallbackSrc).toBe(siteOriginMediaUrl(plain.fallbackSrc));
    expect(priority.sources).toEqual(
      plain.sources.map((source) => ({
        ...source,
        srcSet: source.srcSet.replaceAll(`${MEDIA_ORIGIN}/media/`, "/media/"),
      })),
    );
    expect({ ...priority, sources: [], fallbackSrc: "" }).toEqual({
      ...plain,
      sources: [],
      fallbackSrc: "",
    });
  });

  it("the preload is built from the same lookup, so it names the same site-origin ladder (AC-19)", () => {
    const priority = resolveMedia({
      assetId: ASSET,
      locale: "en",
      priority: true,
    });
    if (priority.kind !== "image") throw new Error("not an image");
    const args = preloadArgsFor(priority);
    expect(args?.options.imageSrcSet).toBe(priority.sources[0]?.srcSet);
    expect(args?.options.imageSrcSet).toMatch(/^\/media\/fo-bq-001-hero\//u);
    expect(args?.options.imageSrcSet).not.toContain(MEDIA_ORIGIN);
  });

  it("MediaAsset: the priority box names only this origin, a plain box only the bucket", () => {
    const priority = urls(
      renderToStaticMarkup(<MediaAsset assetId={ASSET} locale="en" priority />),
    );
    const plain = urls(
      renderToStaticMarkup(<MediaAsset assetId={ASSET} locale="en" />),
    );
    expect(priority.length).toBeGreaterThan(0);
    expect(plain.length).toBe(priority.length);
    for (const url of priority) expect(url, url).toMatch(/^\/media\//u);
    for (const url of plain) {
      expect(url.startsWith(`${MEDIA_ORIGIN}/media/`), url).toBe(true);
    }
  });

  it("a swapped loader still owns the priority image's URLs (the AC-2 seam)", () => {
    const previous = setVariantLoader(
      ({ assetId, width, format }) =>
        `https://fake.test/${assetId}-${String(width)}.${format}`,
    );
    try {
      const load = priorityVariantLoader();
      expect(
        load({
          assetId: ASSET,
          width: 384,
          format: "avif",
          objectKey: "media/fo-bq-001-hero/384.avif",
        }),
      ).toBe(`https://fake.test/${ASSET}-384.avif`);
    } finally {
      setVariantLoader(previous);
    }
  });
});
