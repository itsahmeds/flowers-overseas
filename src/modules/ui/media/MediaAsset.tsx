/**
 * `MediaAsset` — `Photo`'s asset path: a photograph from the manifest, or the honest placeholder
 * (spec 006 §2.5, §5.3, **AC-18**, **AC-19**; spec 004 §2 "Image conventions"; `plan/01` §6;
 * TASK-079).
 *
 * **Why this is a sibling of `Media` and not a prop on it.** `Media`'s `alt` is a required prop
 * with no default, which is right for a *reserved box*: the call site is promising per-locale copy
 * for a slot that has no asset yet. On the asset path `alt` is **data** — `product_media_alt`,
 * spec 002 §5.1, read from `seed/data/alt/{locale}.json` — and a prop would let a call site
 * override the dataset, which is precisely what AC-18 forbids ("`alt` is data, never generated at
 * render"). So this component takes an asset id and a locale and has **no `alt` prop at all**, and
 * the type system carries the rule.
 *
 * **Three states, one box** (§5.3): image, placeholder, and the runtime-404 case that degrades to
 * the placeholder rather than a broken-image icon. Every state reserves the same aspect box, so
 * the swap from placeholder to image costs **zero CLS and no template edit** — spec 004 §2's
 * promise, discharged here, and the mechanism behind TASK-080's data-flip proof (AC-20).
 *
 * **`<picture>` rather than `next/image`, deliberately.** Spec §2.5 requires an "AVIF-first
 * `srcset` with WebP fallback" and states that "`next/image` optimisation is bypassed for
 * already-derived variants (the loader returns the final URL)". `next/image` emits a single
 * `srcset` in one format and cannot express two formats with a type-negotiated fallback, and with
 * the optimiser bypassed it would add client JavaScript to every page carrying an image for no
 * behaviour at all — against spec 004 §14 A1's script budget, which a locale document is already
 * over. `<picture>` gives the exact markup the spec asks for at **zero client bytes**: the format
 * negotiation is the browser's, the lazy loading is the platform's, and the loader seam (AC-2)
 * still owns every URL.
 *
 * The placeholder is the `--color-photo` box with **no words** and `aria-hidden="true"` on every
 * slot (spec 043 §5.3 F, AC-14; TASK-290): it shows no image we do not have, and it no longer
 * tells a buyer about the photograph we have still to take. The name and price beside it are the
 * content; a call site cannot add a caption, because there is no prop for one.
 */
import type { ReactElement } from "react";
import { preload } from "react-dom";

import { Photo, type PhotoRatio } from "../primitives/Photo.tsx";

import type { MediaManifest } from "./manifest.ts";

import {
  BLANK_IMAGE_SRCSET,
  PRIORITY_MEDIA_ELSEWHERE,
  type PriorityAt,
  preloadArgsFor,
} from "./preload.ts";
import { softLoadingStyle } from "./lqip.ts";
import { type ResolvedImage, resolveMedia } from "./resolve.ts";
import { type MediaSlot, mediaSlot } from "./slots.ts";

export interface MediaAssetProps {
  /** The manifest's asset id (`seed/data/media.json`). */
  readonly assetId: string;
  /** The resolved request locale. Alt text is per-locale data with **no** fallback (AC-18). */
  readonly locale: string;
  /**
   * The box to render in. Omitted means the box this asset's crop belongs to, through the seed↔UI
   * slot mapping of `./slots.ts`.
   */
  readonly slot?: MediaSlot;
  /**
   * The page's single LCP candidate (`plan/01` §6, AC-19). It renders eagerly, at
   * `fetchpriority="high"`, and emits the matching `<link rel="preload">` into `<head>` from the
   * same lookup.
   * Only a slot whose spec says `aboveFold` may be one.
   */
  readonly priority?: boolean;
  /** The product's name where the caller knows it, so an alt that merely repeats it is refused. */
  readonly productName?: string;
  /**
   * Resolve against this manifest instead of the committed one. `/dev/components` passes the
   * fixture manifest that renders the image state the committed dataset cannot produce yet (no
   * bytes, no alt text until TASK-080), and a blog cover passes the one-asset manifest of its
   * uploaded photo (spec 044 §2.9, TASK-324) so that no render swaps the manifest in force. It
   * bypasses nothing — the gate of `./resolve.ts` applies to whatever manifest it is given.
   */
  readonly manifest?: MediaManifest;
  /**
   * The box to reserve, where the drawing's box is not the slot's own ratio. The product card is
   * the case that exists: spec 008 draws a **4∶5** box in all four card states while spec 006
   * derives the `grid` variants at 3∶4, and `object-cover` crops the difference rather than
   * letterboxing it. It changes the box, never the asset, the `sizes` or the alt text — and every
   * state of one call site gets the same box, which is what keeps the swap at zero CLS.
   */
  readonly ratio?: PhotoRatio;
  readonly className?: string;
  /**
   * A per-width image (spec 004 §14 A24 clause 5): displayed, and the priority candidate when
   * `priority` is set, only in this width range. Outside it the `<picture>` selects a blank
   * source, so nothing is downloaded there, and the preload carries the matching `media`. The
   * caller hides the box outside the range (`md:hidden` / `max-md:hidden`).
   */
  readonly displayedAt?: PriorityAt;
  /**
   * The box's own `sizes`, where it is not its slot's (a hub's lead figure: about 30vw from `md`
   * up, A24 clause 5). It replaces the slot's string on the `<picture>` and in the preload alike,
   * so the two still come from one lookup (AC-19).
   */
  readonly sizes?: string;
  /** The widest variant the box may load (`resolveMedia`'s `maxWidth`): a panel image's cap. */
  readonly maxWidth?: number;
}

export function MediaAsset({
  assetId,
  locale,
  slot,
  priority = false,
  productName,
  manifest,
  ratio,
  className,
  displayedAt,
  sizes,
  maxWidth,
}: MediaAssetProps): ReactElement {
  const lookedUp = resolveMedia({
    assetId,
    locale,
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(slot === undefined ? {} : { slot }),
    ...(productName === undefined ? {} : { productName }),
    ...(manifest === undefined ? {} : { manifest }),
    // The LCP candidate's URLs on the site's own origin (TASK-650): the preload below is built
    // from this same lookup, so the two still agree (AC-19).
    ...(priority ? { priority: true } : {}),
  });
  const resolved =
    sizes === undefined || lookedUp.kind !== "image"
      ? lookedUp
      : { ...lookedUp, sizes };

  const box = resolved.kind === "image" ? resolved.slot : (slot ?? "grid");
  if (priority && !mediaSlot(box).aboveFold) {
    throw new Error(
      `media slot \`${box}\` is never above the fold and cannot be the page's priority image (plan/01 §6)`,
    );
  }

  if (resolved.kind === "placeholder") {
    return (
      // Wordless and `aria-hidden` (spec 043 §5.3 F, AC-14; TASK-290): a box with no photograph
      // in it says nothing, on every slot; the name and price around it are the content.
      <Photo
        decorative
        ratio={ratio ?? mediaSlot(box).ratio}
        {...(className === undefined ? {} : { className })}
        // Why this box is a box and not a photograph, on the box itself: a reviewer, an e2e
        // assertion and `/dev/components` all read the same reason (spec 006 §5.3's states).
        dataset={{
          "data-fo-media-asset": assetId,
          "data-fo-media-slot": box,
          "data-fo-media-placeholder": resolved.reason,
        }}
      />
    );
  }

  // AVIF-first with a WebP fallback, in the canonical `<picture>` shape and with **no ladder
  // written twice**: every format but the last is a `<source>`, and the last one is the `<img>`'s
  // own `srcset`. So a browser that understands AVIF takes the first `<source>`; one that does
  // not falls through to the WebP ladder on the `<img>`; and one that understands neither takes
  // its `src` (§2.5).
  const negotiated = resolved.sources.slice(0, -1);
  const fallback = resolved.sources.at(-1);

  // AC-19: the LCP candidate's preload, hoisted into `<head>` by React (see `preloadLcpCandidate`).
  if (priority) preloadLcpCandidate(resolved, displayedAt);
  // Motion 16 (spec 042 §5.3.4; TASK-310): the blurred placeholder under every other image, and
  // only the mean colour under the priority one, so the LCP entry stays the photograph.
  const backdrop = softLoadingStyle(assetId, priority);

  return (
    <Photo
      // No caption in the image state: a photograph does not need a sentence describing the
      // photograph that should be there. `@utility photo`'s `:has(> picture)` branch drops the
      // padding that insets the caption, so the image fills the reserved box edge to edge.
      {...(className === undefined ? {} : { className })}
      {...(backdrop === undefined ? {} : { backdrop })}
      ratio={ratio ?? resolved.ratio}
      dataset={{
        "data-fo-media-asset": assetId,
        "data-fo-media-slot": resolved.slot,
        "data-fo-media-source": resolved.asset.source,
        // The blur layer of motion 16 (`globals.css`), on a box that paints a placeholder.
        ...(backdrop?.backgroundImage === undefined
          ? {}
          : { "data-fo-lqip": "" }),
      }}
    >
      <picture className="block h-full w-full">
        {displayedAt === undefined ? null : (
          // Where this image is not displayed it is not downloaded (A24 clause 5): the first
          // matching `<source>` wins, and this one matches only outside the image's range.
          <source
            media={PRIORITY_MEDIA_ELSEWHERE[displayedAt]}
            srcSet={BLANK_IMAGE_SRCSET}
          />
        )}
        {negotiated.map((source) => (
          <source
            key={source.format}
            sizes={resolved.sizes}
            srcSet={source.srcSet}
            type={source.type}
          />
        ))}
        {/* A raw `<img>`, not `next/image` — see the header: the variants are already derived,
            so the optimiser is bypassed either way (§2.5), `next/image` cannot express the
            AVIF→WebP fallback this spec requires, and it would add client JavaScript to every
            page carrying an image. */}
        <img
          alt={resolved.alt}
          // `object-cover` inside a box whose ratio was reserved before paint: where the asset's
          // crop and the box's ratio differ (`./slots.ts`), the difference is cropped rather than
          // letterboxed, and the CLS delta of landing imagery stays 0.
          className="h-full w-full object-cover"
          decoding={priority ? undefined : "async"}
          // `low` on every other image (TASK-187): a phone's second card and next row sit in the
          // first viewport, and the browser would otherwise boost them to High, sharing the
          // connection with the one LCP photograph the page preloads.
          fetchPriority={priority ? "high" : "low"}
          height={resolved.height}
          loading={priority ? "eager" : "lazy"}
          sizes={resolved.sizes}
          src={resolved.fallbackSrc}
          srcSet={fallback?.srcSet}
          width={resolved.width}
          // Motion 11 (spec 004 §14 A24 clause 9; TASK-194): every image but the LCP candidate is
          // marked; the motion module fades in only those that start below the first viewport and
          // have not loaded yet. The priority image never carries it, so it paints at once.
          {...(priority ? {} : { "data-fo-fade": "" })}
        />
      </picture>
    </Photo>
  );
}

/**
 * The `<link rel="preload">` for the LCP candidate, emitted through React's `preload()` so that it
 * is **hoisted into `<head>`** and deduped there. It is built from the **same** `ResolvedImage` the
 * `<picture>` above rendered from, which is AC-19's "the two cannot disagree" as a data-flow fact.
 *
 * A `<link>` returned from this component would *not* be hoisted — React hoists a `<link>` only as
 * a resource keyed on `href`, and this preload carries `imagesrcset` instead — so it would sit in
 * the body immediately in front of the `<picture>` and the preload scanner would reach both in the
 * same breath. `./preload.ts` explains the `href` React's API requires and why it never reaches the
 * markup.
 */
function preloadLcpCandidate(
  image: ResolvedImage,
  displayedAt: PriorityAt | undefined,
): void {
  const args = preloadArgsFor(image, displayedAt);
  if (args === undefined) return;
  preload(args.href, args.options);
}
