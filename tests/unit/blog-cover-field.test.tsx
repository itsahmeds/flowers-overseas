/**
 * T-18, the editor's half (spec 044 §2.9, AC-18; TASK-563): the admin blog editor's cover field,
 * drawn in `docs/design/wireframes/admin-blog-edit-*.dc.html`'s "Cover field" band.
 *
 *  - **The field's words and chips** (`blogCoverField`): the review chip and its tone, what the
 *    asset depicts, the AI chip by `source`, the short id, and the AI hint only for a cover the
 *    site would show with the note; a gone asset has no chips and no thumbnail.
 *  - **The field** (`BlogCoverField`): "No cover" and "Attach a photo" when empty, with no alt
 *    text box; filled, the thumbnail with the alt text, Choose another photo, Remove the cover and
 *    the alt text box; `blog/cover-asset` and `blog/cover-alt` under their own field.
 *  - **The form** (`blogFormInput`): Remove the cover saves no cover and no alt text.
 *  - **The picker's round trip** (`blogCoverPickerHref`, `blogCoverReturnHref`,
 *    `BlogCoverQuerySchema`).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  BlogCoverField,
  type BlogCoverFieldView,
} from "../../src/app/admin/(signed-in)/blog/cover-field.tsx";
import { blogFormInput } from "../../src/app/admin/(signed-in)/blog/form.ts";
import {
  BlogCoverQuerySchema,
  blogCoverField,
  blogCoverPickerHref,
  blogCoverReturnHref,
  blogEditorCopy,
} from "../../src/app/admin/(signed-in)/blog/view.tsx";
import { adminT } from "../../src/modules/admin/messages.ts";

const MEDIA = "4c1e2b3a-5d6f-4a1b-8c2d-3e4f5a6b9a07";
const POST = "11111111-1111-4111-8111-111111111111";
const ALT = "A flower market street in Kraków at dusk";
const copy = blogEditorCopy().cover;

function field(
  cover: BlogCoverFieldView | null,
  errors: { readonly error?: string; readonly altError?: string } = {},
): string {
  return renderToStaticMarkup(
    <BlogCoverField
      cover={cover}
      alt={cover === null ? "" : ALT}
      attachHref={blogCoverPickerHref(POST)}
      copy={copy}
      error={errors.error}
      altError={errors.altError}
    />,
  );
}

describe("the cover field's words and chips (AC-18)", () => {
  it("an approved AI place: Approved, A place, AI-made, the id and the AI hint", () => {
    const view = blogCoverField(MEDIA, {
      reviewState: "approved",
      depicts: "context",
      source: "ai",
    });
    expect(view.chips).toEqual([
      { label: "Approved", tone: "ok" },
      { label: "A place", tone: "plain" },
      { label: "AI-made", tone: "sky" },
    ]);
    expect(view.idLabel).toBe("media 4c1e…9a07");
    expect(view.thumb).toBe(`/admin/api/media/${MEDIA}/thumb`);
    expect(view.aiNote).toBe(true);
  });

  it("a photograph of our brand: no AI chip and no hint", () => {
    const view = blogCoverField(MEDIA, {
      reviewState: "approved",
      depicts: "brand",
      source: "photo",
    });
    expect(view.chips).toEqual([
      { label: "Approved", tone: "ok" },
      { label: "Our brand", tone: "plain" },
      { label: "Photograph", tone: "plain" },
    ]);
    expect(view.aiNote).toBe(false);
  });

  it("a rejected AI place keeps its AI chip but no hint: the site would not show it", () => {
    const view = blogCoverField(MEDIA, {
      reviewState: "rejected",
      depicts: "context",
      source: "ai",
    });
    expect(view.chips[0]).toEqual({ label: "Rejected", tone: "bad" });
    expect(view.aiNote).toBe(false);
  });

  it("an asset that is gone: no chips, no thumbnail, its id still shown", () => {
    expect(blogCoverField(MEDIA, undefined)).toEqual({
      mediaId: MEDIA,
      idLabel: "media 4c1e…9a07",
      thumb: null,
      chips: [],
      aiNote: false,
    });
  });
});

describe("the cover field (AC-18, the admin-blog-edit cover band)", () => {
  it("empty: No cover, Attach a photo to the picker, an empty cover id and no alt text box", () => {
    const html = field(null);
    expect(html).toContain(`>${copy.none}<`);
    expect(html).toMatch(
      new RegExp(
        `href="/admin/media\\?attach=blog&amp;post=${POST}"[^>]*>${copy.attach}<`,
      ),
    );
    expect(html).toContain('name="coverMediaId" value=""');
    expect(html).not.toContain('name="coverAlt"');
    expect(html).not.toContain(copy.remove);
  });

  it("filled: the thumbnail with the alt text, Choose another, Remove and the alt text box", () => {
    const html = field(
      blogCoverField(MEDIA, {
        reviewState: "approved",
        depicts: "context",
        source: "ai",
      }),
    );
    expect(html).toContain(`name="coverMediaId" value="${MEDIA}"`);
    expect(html).toMatch(
      new RegExp(`<img alt="${ALT}"[^>]*src="/admin/api/media/${MEDIA}/thumb"`),
    );
    expect(html).toContain(`>${copy.choose}<`);
    expect(html).toMatch(
      /<button type="submit"(?=[^>]*name="coverRemove")(?=[^>]*value="yes")[^>]*>Remove the cover</,
    );
    expect(html).toMatch(/<textarea[^>]*name="coverAlt"[^>]*>A flower market/);
    expect(html).toContain(`>${copy.aiNote}<`);
    expect(html).not.toContain(copy.none);
  });

  it("a photograph shows no AI hint", () => {
    const html = field(
      blogCoverField(MEDIA, {
        reviewState: "approved",
        depicts: "brand",
        source: "photo",
      }),
    );
    expect(html).not.toContain(copy.aiNote);
  });

  it("a gone asset shows the grey slot's words and no image", () => {
    const html = field(blogCoverField(MEDIA, undefined));
    expect(html).toContain(`>${copy.gone}<`);
    expect(html).not.toContain("<img");
  });

  it("both rules sit under their own field, each control marked invalid", () => {
    const assetError = `${adminT("admin.blog.rule.coverAsset")} (blog/cover-asset)`;
    const altError = `${adminT("admin.blog.rule.coverAlt")} (blog/cover-alt)`;
    const html = field(
      blogCoverField(MEDIA, {
        reviewState: "rejected",
        depicts: "context",
        source: "ai",
      }),
      { error: assetError, altError },
    );
    expect(html).toContain(`id="blog-coverMediaId-error"`);
    expect(html).toMatch(
      /<fieldset id="blog-coverMediaId"[^>]*aria-describedby="blog-coverMediaId-error"[^>]*aria-invalid="true"/,
    );
    expect(html).toContain(
      `<p id="blog-coverMediaId-error" class="text-danger text-[13px] font-bold">${assetError}</p>`,
    );
    expect(html).toMatch(
      /<textarea[^>]*aria-invalid="true"[^>]*id="blog-coverAlt"/,
    );
    expect(html).toContain(
      `<p id="blog-coverAlt-error" class="text-danger text-[13px] font-bold">${altError}</p>`,
    );
    expect(html).toContain("shadow-[inset_0_0_0_2px_var(--color-danger)]");
  });

  it("the alt text field shows its hint, then its error, as the board draws it (TASK-568)", () => {
    const altError = `${adminT("admin.blog.rule.coverAlt")} (blog/cover-alt)`;
    const html = field(
      blogCoverField(MEDIA, {
        reviewState: "approved",
        depicts: "context",
        source: "photo",
      }),
      { altError },
    );
    const hint = html.indexOf(`<p id="blog-coverAlt-hint"`);
    const error = html.indexOf(`<p id="blog-coverAlt-error"`);
    expect(hint).toBeGreaterThan(html.indexOf(`<textarea`));
    expect(error).toBeGreaterThan(hint);
    expect(html.match(/id="blog-coverAlt-(?:hint|error)"/gu)).toEqual([
      'id="blog-coverAlt-hint"',
      'id="blog-coverAlt-error"',
    ]);
  });
});

describe("Remove the cover saves no cover (AC-18)", () => {
  function form(entries: Record<string, string>): FormData {
    const data = new FormData();
    for (const [name, value] of Object.entries(entries)) data.set(name, value);
    return data;
  }

  it("keeps the chosen cover and its alt text on a plain save", () => {
    const input = blogFormInput(form({ coverMediaId: MEDIA, coverAlt: ALT }));
    expect(input.revision.coverMediaId).toBe(MEDIA);
    expect(input.revision.coverAlt).toBe(ALT);
  });

  it("drops both when Remove the cover posted the form", () => {
    const input = blogFormInput(
      form({ coverMediaId: MEDIA, coverAlt: ALT, coverRemove: "yes" }),
    );
    expect(input.revision.coverMediaId).toBeNull();
    expect(input.revision.coverAlt).toBeNull();
  });
});

describe("the picker's round trip (AC-18)", () => {
  it("goes to the picker with the post, or without one for a new post", () => {
    expect(blogCoverPickerHref(POST)).toBe(
      `/admin/media?attach=blog&post=${POST}`,
    );
    expect(blogCoverPickerHref(null)).toBe("/admin/media?attach=blog");
  });

  it("comes back to the post's editor, or the new post's, with the chosen cover", () => {
    expect(blogCoverReturnHref(POST, MEDIA)).toBe(
      `/admin/blog/${POST}?cover=${MEDIA}`,
    );
    expect(blogCoverReturnHref(null, MEDIA)).toBe(
      `/admin/blog/new?cover=${MEDIA}`,
    );
  });

  it("reads only an asset id from ?cover=", () => {
    expect(BlogCoverQuerySchema.parse({ cover: MEDIA }).cover).toBe(MEDIA);
    expect(
      BlogCoverQuerySchema.parse({ cover: "IMG_2041.jpg" }).cover,
    ).toBeUndefined();
  });
});
