/**
 * The waiting list on a guide-only guide (spec 051 §2.4, §5.3, AC-16, A-orchestrator-2026-12-11a
 * item 1; T-16's unit half; TASK-663).
 *
 * What is pinned here, before a browser is involved:
 *
 *  1. **The state line.** `corridorStateKeyFor()` says "Waiting list open" for a guide-only
 *     destination (the 21: not `live`, no pricing record), "Ordering opens soon" for a priced demo
 *     one and "Delivering now" only for a `live` corridor.
 *  2. **Where the block may render.** `corridorWaitlist()` (the route's composition) answers a slot
 *     for every guide-only destination in every launch locale and nothing for the seven priced ones
 *     (the shop set, which the waitlist route refuses), and nothing at all where the locale has no
 *     privacy notice.
 *  3. **What the block is.** Rendered from a fixture guide-only view (no guide of the 21 is
 *     published yet): the unchanged `WaitlistForm` posting to `/api/waitlist/{locale}/join` with the
 *     country, one email field, one unticked box labelled `waitlist.consent` with the privacy link,
 *     inside `#waitlist` after the delivery facts, and the first screen's `corridor.waitlist.jump`
 *     link to it beside the state line. A priced guide renders neither, and nothing adds a script.
 *
 * The served half (the first viewport at 390 × 844 and 1440 × 900, JavaScript off, the headers) is
 * `tests/e2e/corridor.spec.ts` over `/dev/components/corridor-waitlist`.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { corridorWaitlist } from "../../src/app/[locale]/corridor-waitlist.ts";
import { COUNTRIES, countryConfig } from "../../src/config/countries.ts";
import { hasDestinationPricing } from "../../src/config/catalogue/prices.data.ts";
import {
  type CorridorView,
  corridorStateKeyFor,
  corridorView,
} from "../../src/modules/geo";
import { CorridorPage } from "../../src/modules/geo/ui/CorridorPage.tsx";
import { infoPagePath } from "../../src/modules/content";
import { loadMessages } from "../../src/modules/i18n";

const FROM = "2026-09-15";
const LAUNCH = ["en", "en-gb", "de", "pl"] as const;
const NAMESPACES = [
  "corridor",
  "breadcrumb",
  "destinations",
  "catalog",
  "common",
  "a11y",
  "media",
  "waitlist",
  "footer",
] as const;

/** The 21: registry destinations with no pricing record. */
const GUIDE_ONLY = COUNTRIES.filter(
  (country) => !hasDestinationPricing(country.iso2),
).map((country) => country.iso2);
/** The seven priced destinations: the shop set. */
const PRICED = COUNTRIES.filter((country) =>
  hasDestinationPricing(country.iso2),
).map((country) => country.iso2);

function render(node: ReactElement, locale: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

function text(html: string): string {
  return html
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** The fixture guide-only view: the Germany guide's prose dressed as Austria (the dev page's). */
async function guideOnlyView(locale: "en" | "en-gb"): Promise<CorridorView> {
  const guide = corridorView("DE", locale, { from: FROM });
  if (guide === undefined) throw new Error(`no ${locale} Germany guide`);
  const austria = countryConfig("AT");
  return {
    ...guide,
    iso2: "AT",
    nameKey: austria.nameKey,
    inKey: austria.inKey,
    stateKey: corridorStateKeyFor("AT", "guide"),
    liveSlots: {},
    waitlist: await corridorWaitlist(locale, "AT"),
  };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("../../src/modules/content/index.ts");
});

describe("the state line a guide prints (A-orchestrator-2026-12-11a item 1)", () => {
  it("is 'Waiting list open' for each of the 21 and 'Ordering opens soon' for the seven", () => {
    expect(GUIDE_ONLY).toHaveLength(21);
    expect(PRICED).toHaveLength(7);
    for (const iso2 of GUIDE_ONLY) {
      expect(corridorStateKeyFor(iso2, "guide"), iso2).toBe(
        "destinations.state.waitingList",
      );
    }
    for (const iso2 of PRICED) {
      expect(corridorStateKeyFor(iso2, "guide"), iso2).toBe(
        "destinations.state.guideNotDelivering",
      );
    }
  });

  it("is 'Delivering now' only for a live corridor, guide-only or not", () => {
    expect(corridorStateKeyFor("AT", "live")).toBe(
      "destinations.state.deliveringNow",
    );
    expect(corridorStateKeyFor("PL", "live")).toBe(
      "destinations.state.deliveringNow",
    );
  });

  it("is the key the priced guide's view carries", () => {
    expect(corridorView("DE", "en", { from: FROM })?.stateKey).toBe(
      "destinations.state.guideNotDelivering",
    );
  });
});

describe("where the block may render: corridorWaitlist() (AC-16)", () => {
  it("answers the join route with an empty next, and the privacy notice, for each of the 21 in every launch locale", async () => {
    for (const locale of LAUNCH) {
      for (const iso2 of GUIDE_ONLY) {
        expect(
          await corridorWaitlist(locale, iso2),
          `${locale} ${iso2}`,
        ).toEqual({
          action: `/api/waitlist/${locale}/join`,
          privacyHref: infoPagePath("privacy", locale),
        });
      }
    }
  });

  it("answers nothing for a shop-set destination, which the waitlist route refuses", async () => {
    for (const locale of LAUNCH) {
      for (const iso2 of PRICED) {
        expect(
          await corridorWaitlist(locale, iso2),
          `${locale} ${iso2}`,
        ).toBeUndefined();
      }
    }
  });

  it("answers nothing where the locale has no privacy notice", async () => {
    vi.doMock("../../src/modules/content/index.ts", async () => {
      const actual = await vi.importActual<
        typeof import("../../src/modules/content/index.ts")
      >("../../src/modules/content/index.ts");
      return {
        ...actual,
        infoPageExists: (pageId: string, locale: string) =>
          pageId === "privacy" && locale === "en-gb"
            ? false
            : actual.infoPageExists(
                pageId as Parameters<typeof actual.infoPageExists>[0],
                locale,
              ),
      };
    });
    const { corridorWaitlist: composed } =
      await import("../../src/app/[locale]/corridor-waitlist.ts");
    expect(await composed("en-gb", "AT")).toBeUndefined();
    expect(await composed("en", "AT")).toBeDefined();
  });

  it("is passed through corridorView() unchanged, with the destination's 'in' form", () => {
    const slot = {
      action: "/api/waitlist/en/join",
      privacyHref: "/en/privacy",
    };
    const view = corridorView("DE", "en", { from: FROM, waitlist: slot });
    expect(view?.waitlist).toBe(slot);
    expect(view?.inKey).toBe("destinations.de.in");
    expect(corridorView("DE", "en", { from: FROM })?.waitlist).toBeUndefined();
  });
});

describe("the block and the jump link, rendered (AC-16)", () => {
  for (const locale of ["en", "en-gb"] as const) {
    it(`${locale}: the unchanged form, in #waitlist after the facts, and the jump link beside the state line`, async () => {
      const view = await guideOnlyView(locale);
      const html = render(<CorridorPage view={view} />, locale);
      const body = text(html);

      // One form, posting to the join route with the country.
      const forms = [...html.matchAll(/<form [^>]*>/gu)];
      expect(forms).toHaveLength(1);
      expect(forms[0]?.[0]).toContain(`action="/api/waitlist/${locale}/join"`);
      expect(forms[0]?.[0]).toContain('method="post"');
      expect(html).toContain(
        '<input type="hidden" name="country" value="at"/>',
      );
      expect([...html.matchAll(/<input[^>]*type="email"/gu)]).toHaveLength(1);
      const boxes = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/gu)];
      expect(boxes).toHaveLength(1);
      // Unticked: no `checked` attribute (the class list's `checked:` variants are CSS).
      expect(boxes[0]?.[0]).not.toMatch(/\schecked(?:=|\s|\/|>)/u);
      // The consent sentence names the country and carries the privacy link.
      expect(body).toContain(
        "Email me once when you start delivering to Austria. You can unsubscribe at any time.",
      );
      expect(html).toContain(`href="${infoPagePath("privacy", locale)}"`);
      // The block's own words (Appendix A), with the "in" form.
      expect(body).toContain("Hear from us when ordering opens");
      expect(body).toContain(
        "Leave your email and we will write once, on the day you can order flowers for delivery in Austria.",
      );

      // The block is #waitlist, after the facts and before "how we will work here".
      const facts = html.indexOf("data-fo-corridor-facts");
      const block = html.indexOf('id="waitlist"');
      const steps = html.indexOf("data-fo-corridor-steps");
      expect(facts).toBeGreaterThan(-1);
      expect(block).toBeGreaterThan(facts);
      expect(steps).toBeGreaterThan(block);
      expect(html.slice(block, steps)).toContain("<form ");

      // The first screen: the state line, then the jump link to the block, before any date.
      const firstScreen =
        /data-fo-corridor-first-screen[\s\S]*?data-fo-corridor-first-dates/u.exec(
          html,
        )?.[0] ?? "";
      expect(text(firstScreen)).toContain(
        "Waiting list open · Email me when ordering opens",
      );
      expect(firstScreen).toMatch(
        /<a [^>]*data-fo-corridor-waitlist-jump[^>]*href="#waitlist"/u,
      );
      expect(html.indexOf("data-fo-corridor-waitlist-jump")).toBeLessThan(
        html.indexOf("<h2"),
      );

      // Server HTML only, and no shop entry for a country with no shop root.
      expect(html).not.toContain("<script");
      expect(html).not.toContain("data-fo-corridor-shop");
      // The fixture's related row is Germany's (priced guides), so only the first screen is asked.
      expect(text(firstScreen)).not.toContain("Ordering opens soon");
    });
  }

  it("a priced guide renders no form, no block and no jump link", async () => {
    for (const locale of ["en", "en-gb"] as const) {
      const view = corridorView("DE", locale, {
        from: FROM,
        waitlist: await corridorWaitlist(locale, "DE"),
      });
      if (view === undefined) throw new Error(`no ${locale} Germany guide`);
      const html = render(<CorridorPage view={view} />, locale);
      expect(html, locale).not.toContain("<form");
      expect(html, locale).not.toContain('id="waitlist"');
      expect(html, locale).not.toContain("data-fo-corridor-waitlist-jump");
      expect(text(html), locale).toContain("Ordering opens soon");
    }
  });
});
