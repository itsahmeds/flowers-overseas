/**
 * Spec 044's admin and publishing, the parts without a database (§2.3, §2.5, §2.6, §5.3; AC-15,
 * AC-16, AC-19 unit halves; T-15, T-16, T-19; TASK-323).
 *
 *  - **The status chip** (`blogAdminStatusOf`): derived from the post and its newest revision.
 *  - **The form** (`blogFormInput`, `allowEntries`, `formFieldOf`): what the editor posts becomes
 *    the commands' input.
 *  - **A first publish asks for a run only when the build lacks the post** (`publishRunNeeded`).
 *  - **The removal guard's blog exemption** (`isRemovalRefused` with the exemption the publish
 *    actions pass): an unpublished post's address alone is allowed with the window closed; an
 *    indexable product removal beside it is still refused.
 *  - **Blog addresses are structural** (`isStructuralPath`, `diffAgainst`), so a publish adds and
 *    removes them.
 */
import { describe, expect, it } from "vitest";

import {
  allowEntries,
  allowText,
  blogFormInput,
  formFieldOf,
  publishRunNeeded,
} from "../../src/app/admin/(signed-in)/blog/form.ts";
import { isRemovalRefused } from "../../src/lib/publish.ts";
import {
  diffAgainst,
  isStructuralPath,
} from "../../src/modules/catalog/existence.ts";
import { blogAdminStatusOf } from "../../src/modules/content/blog/admin-status.ts";

const LATEST = "11111111-1111-4111-8111-111111111111";
const SERVED = "22222222-2222-4222-8222-222222222222";

describe("the admin status chip (§5.3)", () => {
  it("names a draft by its newest revision's approval", () => {
    const draft = {
      status: "draft" as const,
      latestRevisionId: LATEST,
      publishedRevisionId: null,
    };
    expect(blogAdminStatusOf({ ...draft, latestApproved: false })).toEqual({
      status: "awaitingApproval",
      changesWaiting: false,
    });
    expect(blogAdminStatusOf({ ...draft, latestApproved: true })).toEqual({
      status: "approved",
      changesWaiting: false,
    });
  });

  it("marks changes waiting only when a newer revision than the served one exists", () => {
    const live = {
      status: "published" as const,
      latestApproved: false,
      publishedRevisionId: SERVED,
    };
    expect(
      blogAdminStatusOf({ ...live, latestRevisionId: SERVED }).changesWaiting,
    ).toBe(false);
    expect(
      blogAdminStatusOf({ ...live, latestRevisionId: LATEST }).changesWaiting,
    ).toBe(true);
  });

  it("names an unpublished post as such, whatever its revisions", () => {
    expect(
      blogAdminStatusOf({
        status: "unpublished",
        latestRevisionId: LATEST,
        latestApproved: true,
        publishedRevisionId: SERVED,
      }),
    ).toEqual({ status: "unpublished", changesWaiting: false });
  });
});

describe("the editor form becomes the commands' input (§2.3)", () => {
  function form(fields: Record<string, string>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  }

  it("reads tags in order, upper-cases countries and keeps the body as typed", () => {
    const input = blogFormInput(
      form({
        postId: LATEST,
        slug: " polish-name-days ",
        countries: "pl, de ,",
        occasions: "name_day, mothers_day",
        bodyMd: "  ## Heading\n\nText  ",
        expectedUpdatedAt: "",
        coverMediaId: "",
        coverAlt: "ignored without a cover",
      }),
    );
    expect(input.postId).toBe(LATEST);
    expect(input.slug).toBe("polish-name-days");
    expect(input.countries).toEqual(["PL", "DE"]);
    expect(input.occasions).toEqual(["name_day", "mothers_day"]);
    expect(input.revision.bodyMd).toBe("  ## Heading\n\nText  ");
    expect(input.expectedUpdatedAt).toBeNull();
    expect(input.revision.coverMediaId).toBeNull();
    expect(input.revision.coverAlt).toBeNull();
  });

  it("is a new post without a post id", () => {
    expect(blogFormInput(form({ title: "A" })).postId).toBeUndefined();
  });

  it("reads one allowed sentence per line, its reason after the bar, and writes it back the same", () => {
    const text =
      "Orders before noon arrive the next day. | The terms say so.\n\n";
    const entries = allowEntries(text);
    expect(entries).toEqual([
      {
        sentence: "Orders before noon arrive the next day.",
        rule: "blog/claim",
        reason: "The terms say so.",
      },
    ]);
    expect(allowText(entries)).toBe(
      "Orders before noon arrive the next day. | The terms say so.",
    );
  });

  it("puts an allow-list result beside the allow-list box", () => {
    expect(
      formFieldOf({
        id: "blog/allow-stale",
        severity: "hard",
        field: "honestyAllow.2",
        params: {},
      }),
    ).toBe("honestyAllow");
  });
});

describe("a first publish asks for a run only when the build lacks the post (AC-15)", () => {
  const paths = ["/en/blog/a-post", "/en-gb/blog/a-post"];

  it("asks for none without a running manifest", () => {
    expect(
      publishRunNeeded(
        paths,
        () => false,
        () => false,
      ),
    ).toBe(false);
  });

  it("asks for one when the running build lacks an address, none when it has both", () => {
    expect(
      publishRunNeeded(
        paths,
        (path) => path === "/en/blog/a-post",
        () => true,
      ),
    ).toBe(true);
    expect(
      publishRunNeeded(
        paths,
        () => true,
        () => true,
      ),
    ).toBe(false);
  });
});

describe("the removal guard exempts an unpublished post, and only that (AC-16)", () => {
  const unpublished = new Set(["/en/blog/taken-down"]);
  const context = {
    placeholderWindowOpen: false,
    isIndexable: () => true,
    exemptions: [(url: string) => unpublished.has(url)],
  };

  it("allows removing the unpublished post's address with the window closed", () => {
    expect(isRemovalRefused("/en/blog/taken-down", context)).toBe(false);
  });

  it("still refuses an indexable product beside it", () => {
    expect(isRemovalRefused("/en/poland/bouquets/red-roses", context)).toBe(
      true,
    );
    expect(isRemovalRefused("/en/blog/still-live", context)).toBe(true);
  });
});

describe("blog addresses are structural: a publish adds and removes them (AC-15, AC-16)", () => {
  it("counts the index and a post, and nothing deeper", () => {
    expect(isStructuralPath("/en/blog")).toBe(true);
    expect(isStructuralPath("/en-gb/blog/a-post")).toBe(true);
    expect(isStructuralPath("/en/blog/a-post/extra")).toBe(false);
  });

  it("adds a new post and removes an unpublished one in the diff", () => {
    const diff = diffAgainst(
      { urls: ["/en/blog", "/en/blog/taken-down"] },
      new Set(["/en/blog", "/en/blog/new-post"]),
    );
    expect(diff.added).toEqual(["/en/blog/new-post"]);
    expect(diff.removed).toEqual(["/en/blog/taken-down"]);
  });
});
