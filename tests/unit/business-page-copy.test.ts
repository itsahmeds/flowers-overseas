/**
 * QA-22 of `docs/audits/qa-2026-12-08.md` (TASK-536): the corporate page's copy pointed at things
 * the page may not show. The form is drawn only while `business.enquiry_form` is on, the
 * destinations block only while a destination is live (spec 048 AC-5), and the site-wide banner
 * says when orders are not taken; yet the FAQ said "Fill in the form below", "choose Somewhere else
 * in the form", "listed under Where we deliver on this page", and "right now ... you do not need to
 * contact us first".
 *
 * The page's text (`content/pages/en/business.md`, which `en-gb` extends and `de`/`pl` fall back
 * to) now holds only sentences that are true in every state of the page.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const page = readFileSync(
  resolve(process.cwd(), "content/pages/en/business.md"),
  "utf8",
);

/** Phrases that name a part of the page that may be absent, or promise ordering now. */
const STATE_BOUND = [
  /\bthe form\b/iu,
  /\bform below\b/iu,
  /\bSomewhere else in\b/u,
  /\bon this page\b/iu,
  /\bright now\b/iu,
  /\bstraight away\b/iu,
  /\bdo not need to contact us first\b/iu,
] as const;

describe("QA-22: the corporate page's copy holds in every state of the page", () => {
  it("no sentence names the form, an optional block, or ordering now", () => {
    expect(STATE_BOUND.filter((phrase) => phrase.test(page))).toEqual([]);
  });

  it("the FAQ still answers the bulk and other-country questions", () => {
    expect(page).toContain(
      'a: "Tell us where the gifts go, roughly how many you send in a year and the first date you need.',
    );
    expect(page).toContain(
      'a: "Every country we deliver to has its own shop on this site, with its bouquets and prices.',
    );
  });
});
