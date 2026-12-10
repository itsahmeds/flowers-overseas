/**
 * TASK-596: the admin lists' shared offset pager (`src/lib/paging.ts`) and its component
 * (`src/app/admin/(signed-in)/list-pager.tsx`). The URL carries a page number and nothing else;
 * a page past the end is clamped to the last one; the list prints "{first} to {last} of {total}"
 * and offers the page before and after only where there is one.
 */
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AdminListPager } from "../../src/app/admin/(signed-in)/list-pager.tsx";
import {
  MAX_PAGE,
  PageParamSchema,
  pageHref,
  pager,
  parsePage,
} from "../../src/lib/paging.ts";
import { renderServerMarkup } from "./support/render-server.ts";

describe("parsePage", () => {
  it.each([
    [undefined, 1],
    ["", 1],
    ["0", 1],
    ["-2", 1],
    ["2.5", 1],
    ["03", 1],
    ["abc", 1],
    ["7", 7],
    [["4", "9"], 4],
    [3, 3],
    ["999999", MAX_PAGE],
  ])("reads %j as page %i", (value, page) => {
    expect(parsePage(value)).toBe(page);
    expect(PageParamSchema.parse(value)).toBe(page);
  });
});

describe("pager", () => {
  it("places page 3 of 250 rows at 100 a page: rows 201 to 250, offset 200", () => {
    expect(pager(3, 100, 250)).toEqual({
      page: 3,
      pages: 3,
      size: 100,
      count: 250,
      first: 201,
      last: 250,
      limit: 100,
      offset: 200,
    });
  });

  it("clamps a page past the end to the last page", () => {
    expect(pager(40, 50, 120)).toMatchObject({
      page: 3,
      offset: 100,
      first: 101,
      last: 120,
    });
  });

  it("is one empty page when nothing matches", () => {
    expect(pager(5, 50, 0)).toMatchObject({
      page: 1,
      pages: 1,
      first: 0,
      last: 0,
      offset: 0,
    });
  });

  it("is exactly full at the boundary: 200 rows at 100 a page is two pages", () => {
    expect(pager(2, 100, 200)).toMatchObject({
      pages: 2,
      first: 101,
      last: 200,
    });
    expect(pager(3, 100, 200).page).toBe(2);
  });
});

describe("pageHref", () => {
  it("keeps the filters that have a value and sets the page past the first", () => {
    expect(
      pageHref(
        "/admin/media",
        { state: "pending", source: undefined, sku: "" },
        3,
      ),
    ).toBe("/admin/media?state=pending&page=3");
  });

  it("leaves page 1 out of the URL", () => {
    expect(pageHref("/admin/reviews", { status: "all" }, 1)).toBe(
      "/admin/reviews?status=all",
    );
    expect(pageHref("/admin/applications", {}, 1)).toBe("/admin/applications");
  });
});

describe("AdminListPager", () => {
  const href = (page: number) => `/admin/media?page=${String(page)}`;

  it("says where the page sits and links to the page before, not past the last", async () => {
    const html = await renderServerMarkup(
      createElement(AdminListPager, { pager: pager(3, 100, 250), href }),
    );
    expect(html).toContain("201 to 250 of 250");
    expect(html).toContain('href="/admin/media?page=2"');
    expect(html).toContain("Previous page");
    expect(html).not.toContain("Next page");
  });

  it("links to the next page from the first and to no page before it", async () => {
    const html = await renderServerMarkup(
      createElement(AdminListPager, { pager: pager(1, 100, 250), href }),
    );
    expect(html).toContain("1 to 100 of 250");
    expect(html).toContain('href="/admin/media?page=2"');
    expect(html).toContain("Next page");
    expect(html).not.toContain("Previous page");
  });

  it("links both ways from the page before the last", async () => {
    const html = await renderServerMarkup(
      createElement(AdminListPager, { pager: pager(2, 100, 250), href }),
    );
    expect(html).toContain("101 to 200 of 250");
    expect(html).toContain('href="/admin/media?page=1"');
    expect(html).toContain('href="/admin/media?page=3"');
  });

  it("draws nothing for an empty list", async () => {
    const html = await renderServerMarkup(
      createElement(AdminListPager, { pager: pager(1, 100, 0), href }),
    );
    expect(html).toBe("");
  });
});

describe("PageParamSchema in a list filter", () => {
  it("reads an absent page as page 1 and keeps the other filters", () => {
    const filter = z.object({
      state: z.string().optional(),
      page: PageParamSchema,
    });
    expect(filter.parse({ state: "pending" })).toEqual({
      state: "pending",
      page: 1,
    });
  });
});
