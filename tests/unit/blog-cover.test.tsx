/**
 * T-18 and T-24, unit halves (spec 044 §2.9, AC-18; §14 A-orchestrator-2026-12-09e, AC-23;
 * TASK-324): the blog cover.
 *
 *  - **What may be attached** (`validateBlogRevision`): only an approved `context` or `brand`
 *    asset (`blog/cover-asset`), with alt text that is not empty and not a file name
 *    (`blog/cover-alt`).
 *  - **The view model** (`blogCoverView`): a cover renders only when the resolver would display
 *    it; the AI note follows the asset's `source`, never what it depicts.
 *  - **The templates**: on the post one `<figure>` with the cover `<img>` as the page's only
 *    `priority` image, its preload, and the note as the `<figcaption>`; on the index a lazy
 *    thumbnail with the same caption once; never spec 006's `aiExample`, never the note in `alt`.
 *  - **`BlogPosting.image`** is the rendered cover's URL exactly when a cover renders (AC-11).
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { adminT } from "../../src/modules/admin/messages.ts";
import {
  type BlogCoverAsset,
  blogCoverView,
  isCoverEligible,
} from "../../src/modules/content/blog/cover.ts";
import {
  type BlogPostRecord,
  recordsBlogProvider,
} from "../../src/modules/content/blog/provider.ts";
import {
  type BlogRuleContext,
  blogRuleMessageKey,
  validateBlogRevision,
} from "../../src/modules/content/blog/rules/index.ts";
import { BlogIndexPage } from "../../src/modules/content/blog/ui/BlogIndexPage.tsx";
import { BlogPostPage } from "../../src/modules/content/blog/ui/BlogPostPage.tsx";
import {
  blogIndexPageView,
  postPageView,
} from "../../src/modules/content/blog/view.ts";
import { loadMessages } from "../../src/modules/i18n/index.ts";
import { CANONICAL_HOST, blogPostJsonLd } from "../../src/modules/seo/index.ts";
import { blogRevisionFields } from "../fixtures/blog.ts";
import { fakeTargets, postRecord } from "../fixtures/blog-pages.ts";

const COVER_ID = "6a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const ALT = "A flower market street in Kraków at dusk";
const AI_NOTE = "Picture made with AI, not a photograph.";
const AI_EXAMPLE = "Example arrangement · our florist hand-makes each one";
const MEDIA = "https://media.flowersoverseas.com";

/** A derived context photo: the 3∶2 ladder `media.derive_variants` writes for `context`. */
function asset(overrides: Partial<BlogCoverAsset> = {}): BlogCoverAsset {
  const variants = [384, 640, 828].flatMap((width) =>
    (["avif", "webp"] as const).map((format) => ({
      variant: String(width),
      format,
      width,
      height: (width * 2) / 3,
      bytes: 20_000 + width,
      objectKey: `context/${COVER_ID}/${String(width)}.${format}`,
    })),
  );
  return { source: "ai", depicts: "context", variants, ...overrides };
}

function withCover(
  overrides: Partial<BlogCoverAsset> | null = {},
  alt = ALT,
): BlogPostRecord {
  return postRecord({
    coverMediaId: COVER_ID,
    coverAlt: alt,
    coverAsset: overrides === null ? null : asset(overrides),
  });
}

const NAMESPACES = [
  "a11y",
  "blog",
  "breadcrumb",
  "common",
  "destinations",
  "infoPages",
  "media",
] as const;

function render(node: ReactElement): string {
  return renderToString(
    <NextIntlClientProvider
      locale="en"
      messages={loadMessages("en", [...NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const deps = (record: BlogPostRecord) => ({
  source: recordsBlogProvider([record]),
  targets: fakeTargets,
  datesOpen: true,
  routeLocales: ["en", "en-gb"],
  corridorHref: () => undefined,
});

async function postHtml(record: BlogPostRecord): Promise<string> {
  return render(
    <BlogPostPage view={await postPageView(record, "en", deps(record))} />,
  );
}

async function indexHtml(record: BlogPostRecord): Promise<string> {
  const view = await blogIndexPageView(
    "en",
    ["en", "en-gb"],
    recordsBlogProvider([record]),
  );
  expect(view, "the index exists with one post").toBeDefined();
  return render(<BlogIndexPage view={view!} />);
}

const count = (html: string, needle: string | RegExp): number =>
  needle instanceof RegExp
    ? (html.match(new RegExp(needle.source, "gu")) ?? []).length
    : html.split(needle).length - 1;

/* -------------------------------------------------------------------------- */

describe("AC-18: what may be a cover", () => {
  const coverRules = (
    cover: BlogRuleContext["cover"],
    alt = ALT,
  ): readonly string[] =>
    validateBlogRevision(
      {
        locale: "en",
        slug: "send-flowers-to-poland",
        countries: ["PL"],
        revision: blogRevisionFields({ coverMediaId: COVER_ID, coverAlt: alt }),
      },
      {
        existingRefs: new Set(["fo:corridor/PL", "fo:occasion-hub/name_day"]),
        otherPosts: [],
        corridorGuides: [],
        ...(cover === undefined ? {} : { cover }),
      },
    )
      .map((result) => result.id)
      .filter((id) => id.startsWith("blog/cover"));

  it.each([
    ["approved", "context", []],
    ["approved", "brand", []],
    ["pending", "context", ["blog/cover-asset"]],
    ["rejected", "brand", ["blog/cover-asset"]],
    ["approved", "product", ["blog/cover-asset"]],
    ["approved", "delivery", ["blog/cover-asset"]],
  ])("a %s %s asset: %j", (reviewState, depicts, expected) => {
    expect(coverRules({ reviewState, depicts })).toEqual(expected);
  });

  it("a cover id whose asset does not exist is refused", () => {
    expect(coverRules(undefined)).toEqual(["blog/cover-asset"]);
  });

  it.each([
    ["   ", ["blog/cover-alt"]],
    ["kraków-market.webp", ["blog/cover-alt"]],
    ["IMG_2041.JPG", ["blog/cover-alt"]],
    [COVER_ID, ["blog/cover-alt"]],
    [ALT, []],
  ])("alt text %j: %j", (alt, expected) => {
    expect(
      coverRules({ reviewState: "approved", depicts: "context" }, alt),
    ).toEqual(expected);
  });

  it("a revision with no cover runs no cover rule", () => {
    expect(
      validateBlogRevision(
        {
          locale: "en",
          slug: "send-flowers-to-poland",
          countries: ["PL"],
          revision: blogRevisionFields(),
        },
        {
          existingRefs: new Set(["fo:corridor/PL", "fo:occasion-hub/name_day"]),
          otherPosts: [],
          corridorGuides: [],
        },
      ).filter((result) => result.id.startsWith("blog/cover")),
    ).toEqual([]);
  });

  it("isCoverEligible: approved, and a place or our brand", () => {
    expect(
      isCoverEligible({ reviewState: "approved", depicts: "context" }),
    ).toBe(true);
    expect(isCoverEligible({ reviewState: "approved", depicts: "brand" })).toBe(
      true,
    );
    expect(
      isCoverEligible({ reviewState: "approved", depicts: "product" }),
    ).toBe(false);
    expect(
      isCoverEligible({ reviewState: "pending", depicts: "context" }),
    ).toBe(false);
  });

  it("each refusal has its admin message", () => {
    expect(adminT(blogRuleMessageKey("blog/cover-asset") as never)).toBe(
      "Choose a cover that is an approved photo of a place or of our brand.",
    );
    expect(adminT(blogRuleMessageKey("blog/cover-alt") as never)).toBe(
      "Write alt text that says what the cover shows, not a file name.",
    );
  });
});

describe("the cover view model (T-24 unit half)", () => {
  it("an AI cover renders with the note; the URL is the largest WebP", () => {
    const view = blogCoverView(COVER_ID, ALT, asset(), "en");
    expect(view?.aiNote).toBe(true);
    expect(view?.alt).toBe(ALT);
    expect(view?.url).toBe(`${MEDIA}/context/${COVER_ID}/828.webp`);
  });

  it("the note follows the source, not what the picture depicts", () => {
    expect(
      blogCoverView(
        COVER_ID,
        ALT,
        asset({ source: "ai", depicts: "brand" }),
        "en",
      )?.aiNote,
    ).toBe(true);
    expect(
      blogCoverView(COVER_ID, ALT, asset({ source: "photo" }), "en")?.aiNote,
    ).toBe(false);
  });

  it("no cover renders without an attached, readable asset or with a file-name alt", () => {
    expect(blogCoverView(null, null, null, "en")).toBeUndefined();
    expect(blogCoverView(COVER_ID, ALT, null, "en")).toBeUndefined();
    expect(
      blogCoverView(COVER_ID, "IMG_2041.jpg", asset(), "en"),
    ).toBeUndefined();
  });
});

describe("the post page (AC-18, AC-23)", () => {
  it("an AI cover: one figure holding the image and the note as its caption", async () => {
    const html = await postHtml(withCover());
    expect(count(html, "<figure")).toBe(1);
    const figure =
      /<figure[^>]*data-fo-blog-cover="post"[^>]*>(.*?)<\/figure>/su.exec(
        html,
      )?.[1];
    expect(figure, "the cover figure renders").toBeDefined();
    expect(figure).toMatch(new RegExp(`<img [^>]*alt="${ALT}"`, "u"));
    expect(figure).toMatch(
      /<figcaption[^>]*data-fo-blog-cover-note[^>]*>Picture made with AI, not a photograph\.<\/figcaption>/u,
    );
    expect(count(html, AI_NOTE)).toBe(1);
    expect(html).not.toContain(AI_EXAMPLE);
  });

  it("the note is never in alt", async () => {
    const html = await postHtml(withCover());
    expect(html).not.toMatch(/alt="[^"]*made with AI/iu);
  });

  it("the cover is the page's only priority image, with its preload", async () => {
    const html = await postHtml(withCover());
    expect(count(html, /<img [^>]*fetchPriority="high"/iu)).toBe(1);
    expect(count(html, /<img [^>]*loading="eager"/u)).toBe(1);
    expect(
      count(
        html,
        /<link rel="preload" as="image"[^>]*imageSrcSet="[^"]*828\.avif/iu,
      ),
    ).toBe(1);
  });

  it("a cover from a photograph has no note", async () => {
    const html = await postHtml(withCover({ source: "photo" }));
    expect(html).toContain(`alt="${ALT}"`);
    expect(html).not.toContain(AI_NOTE);
    expect(html).not.toContain("<figcaption");
  });

  it("a post without a renderable cover has no image block", async () => {
    for (const record of [postRecord(), withCover(null)]) {
      const html = await postHtml(record);
      expect(html).not.toContain("<figure");
      expect(html).not.toContain("<img");
    }
  });
});

describe("the index (AC-18, AC-23)", () => {
  it("an AI cover: a lazy thumbnail with the note once", async () => {
    const html = await indexHtml(withCover());
    expect(html).toMatch(/<figure[^>]*data-fo-blog-cover="index"/u);
    expect(html).toMatch(/<img [^>]*loading="lazy"/u);
    expect(html).not.toMatch(/fetchPriority="high"/iu);
    expect(count(html, AI_NOTE)).toBe(1);
    expect(html).not.toContain(AI_EXAMPLE);
  });

  it("a photograph's thumbnail has no note; no cover draws no image", async () => {
    expect(await indexHtml(withCover({ source: "photo" }))).not.toContain(
      AI_NOTE,
    );
    expect(await indexHtml(postRecord())).not.toContain("<img");
  });
});

describe("BlogPosting.image (AC-11 with a cover)", () => {
  const LABEL = (key: string) => key;
  const SITE = {
    environment: "production" as const,
    siteUrl: `https://${CANONICAL_HOST}`,
  };
  const posting = async (record: BlogPostRecord) => {
    const view = await postPageView(record, "en", deps(record));
    const [node] = blogPostJsonLd(view, LABEL, SITE);
    return node as Readonly<Record<string, unknown>> | undefined;
  };

  it("is the rendered cover's URL when a cover renders", async () => {
    expect((await posting(withCover()))?.["image"]).toBe(
      `${MEDIA}/context/${COVER_ID}/828.webp`,
    );
  });

  it("is absent when no cover renders", async () => {
    expect("image" in ((await posting(withCover(null))) ?? {})).toBe(false);
  });
});
