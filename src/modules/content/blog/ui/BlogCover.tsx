/**
 * A post's cover: the figure on the post and the thumbnail on the index (spec 044 §2.9, AC-18;
 * §14 A-orchestrator-2026-12-09e, AC-23; artboards `blog-post-*.dc.html` `.bp-fig` and
 * `blog-index-*.dc.html` `.bx-cover`; TASK-324).
 *
 * Server Components with no client JavaScript (AC-14), each one `<figure>`: spec 006's
 * `MediaAsset` (the AVIF-first `<picture>`, its alt text, its reserved box) and, when the cover's
 * source is `ai`, `media.provenance.aiIllustration` as the `<figcaption>`, visible text directly
 * under the picture, never in `alt` and never switchable off (ruling 2).
 *
 *  - **On the post** the cover is the page's one LCP candidate: `priority` (eager, high fetch
 *    priority, a preload in `<head>`), a 16∶9 box capped at `--hero-photo-max` (the system's lead
 *    slot), full bleed with square corners on the phone.
 *  - **On the index** a lazy thumbnail: 3∶2 on columns 10 to 12 from `md`, a 96 px square on the
 *    phone, never `priority`.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { MediaAsset } from "../../../ui/index.ts";
import { BLOG_COVER_BOX, type BlogCoverView } from "../cover.ts";

/** The note's line under the picture (`.prov`). */
const NOTE = "text-ink-3 m-0 mt-[8px] text-xs leading-[1.35]";

/** The cover's `sizes` on the post: columns 3 to 10 of the 1,328 px frame, the screen on a phone. */
const POST_SIZES = "(min-width: 1440px) 877px, (min-width: 768px) 66vw, 100vw";

/** The thumbnail's `sizes`: three columns of twelve from `md`, 96 px on a phone. */
const INDEX_SIZES = "(min-width: 1440px) 314px, (min-width: 768px) 22vw, 96px";

function AiNote({ className }: { readonly className?: string }): ReactElement {
  const t = useTranslations("media.provenance");
  return (
    <figcaption
      className={[NOTE, className].filter(Boolean).join(" ")}
      data-fo-blog-cover-note
    >
      {t("aiIllustration")}
    </figcaption>
  );
}

/** The post's cover figure (`.bp-fig`). */
export function BlogCoverFigure({
  cover,
  locale,
  className,
}: {
  readonly cover: BlogCoverView;
  readonly locale: string;
  readonly className?: string;
}): ReactElement {
  return (
    <figure
      className={["m-0 max-md:-mx-(--gutter-s)", className]
        .filter(Boolean)
        .join(" ")}
      data-fo-blog-cover="post"
    >
      <MediaAsset
        assetId={cover.mediaId}
        locale={locale}
        manifest={cover.manifest}
        slot={BLOG_COVER_BOX.post}
        ratio="wide"
        sizes={POST_SIZES}
        priority
        className="max-w-[calc(var(--hero-photo-max)*16/9)] max-md:rounded-none"
      />
      {cover.aiNote ? <AiNote className="max-md:px-(--gutter-s)" /> : null}
    </figure>
  );
}

/** One index row's thumbnail (`.bx-cover`). */
export function BlogCoverThumb({
  cover,
  locale,
}: {
  readonly cover: BlogCoverView;
  readonly locale: string;
}): ReactElement {
  return (
    <figure className="m-0" data-fo-blog-cover="index">
      <MediaAsset
        assetId={cover.mediaId}
        locale={locale}
        manifest={cover.manifest}
        slot={BLOG_COVER_BOX.index}
        ratio="square"
        sizes={INDEX_SIZES}
        className="md:rounded-photo-s! md:aspect-[3/2]"
      />
      {cover.aiNote ? <AiNote /> : null}
    </figure>
  );
}
