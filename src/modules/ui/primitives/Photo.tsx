/**
 * `Photo` — the photography **placeholder** (spec 004 §2 "Locale-home skeleton" and "Image
 * conventions", `plan/10` §3's honesty rule, AC-10; TASK-045).
 *
 * Every photo box on the approved canvas renders through this component, and in Phase 0 it renders
 * the `--color-photo` token gradient (v2: warm paper) with its caption and **no `<img>`**: the founder has
 * supplied no imagery, spec 006 generates it, and a demo that shows a photograph it does not have
 * is the one thing `plan/10` §3 forbids outright. The caption is not decoration either — it says
 * what the slot will hold, which is what makes the placeholder honest rather than empty.
 *
 * The box reserves its aspect ratio now, so when 006 lands imagery the LCP element changes from
 * text to image with **no layout shift and no template edit** (§2). `Media` — the wrapper with
 * the per-slot `sizes` and the R2 loader seam, TASK-052's — slots in here, and `dataset` is the
 * one prop it added: the slot name, its `sizes` and its per-locale alt text, recorded on the box
 * that is standing in for the image.
 *
 * States in `/dev/components`: the four named ratios, and caption / no-caption.
 */
import type { CSSProperties, ReactElement, ReactNode } from "react";

/** The aspect ratios the canvas uses. Named, so a call site cannot invent a sixth. */
export const PHOTO_RATIOS = [
  "hero",
  "landscape",
  "portrait",
  "card",
  "square",
  "arch",
  "wide",
] as const;
export type PhotoRatio = (typeof PHOTO_RATIOS)[number];

const RATIO_CLASS: Readonly<Record<PhotoRatio, string>> = {
  hero: "aspect-[3/2]",
  landscape: "aspect-[4/3]",
  portrait: "aspect-[3/4]",
  // The product card's box (spec 008 §2, §5.3; `docs/design/system/components.dc.html`, the
  // "Listing and card blocks" group): 4∶5 in all four card states — photograph, placeholder, tile
  // and link — so both swaps cost zero layout shift. It is a *box* ratio, not a crop: spec 006's
  // `grid` variants are derived at 3∶4 and land inside it under `object-cover`, which is the case
  // `MediaAsset` already documents ("where the asset's crop and the box's ratio differ, the
  // difference is cropped rather than letterboxed").
  card: "aspect-[4/5]",
  square: "aspect-square",
  // v2's occasion arch: the card box with a round top (`--radius-arch`).
  arch: "aspect-[4/5]",
  // The lead slot of the system sheets (`.leadslot`, 16∶9): a blog post's cover (spec 044 §2.9,
  // `blog-post-*.dc.html`'s `.bp-cover`; TASK-324).
  wide: "aspect-[16/9]",
};

/**
 * v2 rounds every photograph (components sheet "Photo"): 14 px on the 390 artboard and 18 px
 * from `md` up, 28 px for the hero, the arch for the arch. `overflow-hidden` so the `<picture>`
 * inside is clipped to the same corners.
 */
const RADIUS_CLASS: Readonly<Record<PhotoRatio, string>> = {
  hero: "rounded-hero",
  landscape: "rounded-photo-s md:rounded-photo",
  portrait: "rounded-photo-s md:rounded-photo",
  card: "rounded-photo-s md:rounded-photo",
  square: "rounded-photo-s md:rounded-photo",
  arch: "rounded-arch",
  wide: "rounded-photo-s md:rounded-photo",
};

/**
 * The hero or lead photograph's cap (spec 004 §14 A23 clause 9): its block size is at most
 * `--hero-photo-max`, and the ratio is kept by narrowing the **inline** size to the cap times the
 * box's width-to-height ratio, never by cropping differently. Written per ratio as literal classes
 * so Tailwind can read them. The home hero and the product gallery are exempt (A24 clause 5) and
 * never pass `lead`.
 */
const LEAD_CAP_CLASS: Readonly<Record<PhotoRatio, string>> = {
  hero: "max-w-[calc(var(--hero-photo-max)*3/2)]",
  landscape: "max-w-[calc(var(--hero-photo-max)*4/3)]",
  portrait: "max-w-[calc(var(--hero-photo-max)*3/4)]",
  card: "max-w-[calc(var(--hero-photo-max)*4/5)]",
  square: "max-w-(--hero-photo-max)",
  arch: "max-w-[calc(var(--hero-photo-max)*4/5)]",
  wide: "max-w-[calc(var(--hero-photo-max)*16/9)]",
};

export interface PhotoProps {
  /**
   * What the slot will hold, from the message catalogue. Rendered as the sheet's small
   * caption. Omitted only where the surrounding copy already says it.
   */
  readonly caption?: ReactNode;
  readonly ratio?: PhotoRatio;
  readonly className?: string;
  /**
   * Where a `Media` element goes once spec 006 has imagery. Empty in Phase 0 — and deliberately
   * not an `<img>` with a placeholder `src`.
   */
  readonly children?: ReactNode;
  /**
   * `data-*` attributes for the box, added by TASK-052 so `Media` can record on the placeholder
   * itself which slot it is rendering, that slot's `sizes` string and its per-locale alt text.
   * Typed to the `data-` prefix, so this cannot become a general attribute escape hatch.
   */
  readonly dataset?: Readonly<Record<`data-${string}`, string>>;
  /**
   * The page's hero or lead photograph: capped at `--hero-photo-max` (A23 clause 9) and marked
   * `data-fo-lead-photo` for the laptop-band probe (T-43).
   */
  readonly lead?: boolean;
  /**
   * An empty box standing where a photograph will be (spec 043 §5.3 F, AC-14; TASK-290): no words
   * and `aria-hidden="true"`, because there is nothing in it to announce; the card's name and
   * price beside it stay its accessible text.
   */
  readonly decorative?: boolean;
  /**
   * The paint under the photograph (spec 042 §5.3.4, motion 16; TASK-310): its asset's blurred
   * placeholder, or the priority photograph's mean colour. Seed data, never a colour written in a
   * component; `MediaAsset` is its one caller.
   */
  readonly backdrop?: Pick<CSSProperties, "background" | "backgroundImage">;
}

export function Photo({
  caption,
  ratio = "landscape",
  className,
  children,
  dataset,
  lead = false,
  decorative = false,
  backdrop,
}: PhotoProps): ReactElement {
  return (
    <div
      className={[
        "photo overflow-hidden",
        RATIO_CLASS[ratio],
        RADIUS_CLASS[ratio],
        "w-full",
        lead ? LEAD_CAP_CLASS[ratio] : undefined,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...dataset}
      {...(backdrop === undefined ? {} : { style: backdrop })}
      {...(lead ? { "data-fo-lead-photo": "" } : {})}
      {...(decorative ? { "aria-hidden": "true" as const } : {})}
    >
      {children}
      {caption === undefined ? null : (
        <span className="max-w-[30ch]">{caption}</span>
      )}
    </div>
  );
}

/**
 * `Placeholder` — the canvas's `.ph` bar: an inline grey stub standing in for data that does not
 * exist yet (a florist count, a price, a review score). It renders **no number**, which is the
 * point: Phase 0 AC 6 forbids inventing one, and a visible stub is how the design shows a slot
 * without faking its content.
 *
 * It is decorative and `aria-hidden`, because a screen-reader user must not be told "56 pixels of
 * grey"; the surrounding copy carries the explanation.
 */
export interface PlaceholderProps {
  readonly width?: "sm" | "md" | "lg";
  readonly className?: string;
}

export function Placeholder({
  width = "md",
  className,
}: PlaceholderProps): ReactElement {
  const size = {
    sm: "min-w-[44px] h-[12px]",
    md: "min-w-[56px] h-[14px]",
    lg: "min-w-[96px] h-[14px]",
  }[width];
  return (
    <span
      aria-hidden
      className={[
        "bg-surface-muted inline-block rounded-sm align-middle",
        size,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
