/**
 * The delivery countdown (spec 004 §14 A-founder-2026-10-24a item 10; AC-109's served markup and
 * AC-110's cases; T-115 and T-116 unit halves; TASK-393).
 *
 * Served: a country card and the product page's box carry `data-fo-slots` equal to the facts and
 * the line `delivery.countdown.tomorrow` hidden, with no duration in the HTML; a card without
 * facts carries neither. After paint: `minutesLeftForTomorrow()` and `showCountdowns()` on the
 * served markup, with the clock and the visitor's zone fixed, and `startCountdown()`'s one timer.
 *
 * The node environment has no DOM, so the island runs on a small fake with exactly the API it uses
 * (the `basket-count.test.ts` precedent), built from the server's own HTML. The browser halves
 * (`page.clock`, `timezoneId`, JavaScript off, layout shift) are T-116's e2e, owed to the later test
 * pass.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CountryIso2 } from "../../src/config/countries.ts";
import { formatDuration, loadMessages } from "../../src/modules/i18n";
import { deliveryGrid } from "../../src/modules/geo/delivery/calendar.ts";
import { nextDeliverySlots } from "../../src/modules/geo/delivery/slots.ts";
import {
  COUNTDOWN_DURATION_ATTRIBUTE,
  COUNTDOWN_LINE_ATTRIBUTE,
  COUNTDOWN_TICK_MS,
  type CountdownFacts,
  SLOTS_ATTRIBUTE,
  minutesLeftForTomorrow,
  showCountdowns,
  startCountdown,
} from "../../src/modules/ui/shop/countdown.ts";
import { DeliveryCountdown } from "../../src/modules/ui/shop/DeliveryCountdown.tsx";
import { ProductCard } from "../../src/modules/ui/shop/ProductCard.tsx";
import type { ProductCardView } from "../../src/modules/ui/shop/viewModel.ts";
import { REFERENCE_INSTANT, WARSAW_OPERATIONS } from "../fixtures/delivery.ts";

import { PRODUCT_ASSET, mediaFixture } from "./support/media-fixture.ts";

const WARSAW = "Europe/Warsaw";

/** Tomorrow (Saturday 29 November 2026) closing at 14:00 today in Warsaw: AC-110's fixture. */
const TOMORROW_AT_TWO: CountdownFacts = {
  timeZone: WARSAW,
  slots: [
    { date: "2026-11-29", cutoff: "2026-11-28T13:00:00.000Z" },
    { date: "2026-12-01", cutoff: "2026-11-30T13:00:00.000Z" },
  ],
};

/** 10:00 on Saturday 28 November 2026 in Warsaw (CET, +01:00). */
const TEN_IN_WARSAW = new Date("2026-11-28T09:00:00Z");

function render(node: React.ReactElement, locale = "en"): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale as "en", [
        "shop",
        "catalog",
        "media",
        "a11y",
        "delivery",
      ])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

function decode(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"');
}

/* -------------------------------------------------------------------------- */
/* A fake document holding the served boxes.                                  */
/* -------------------------------------------------------------------------- */

interface FakeLine {
  hidden: boolean;
  readonly duration: { textContent: string };
  readonly text: () => string;
}

/** One served box, read from the server's HTML: its facts, its line's state and words. */
function boxFrom(html: string): {
  readonly box: Element;
  readonly line: FakeLine;
} {
  const facts = decode(
    new RegExp(`${SLOTS_ATTRIBUTE}="([^"]*)"`, "u").exec(html)?.[1] ?? "",
  );
  const lineTag = new RegExp(
    `<span ${COUNTDOWN_LINE_ATTRIBUTE}=""( hidden="")?>`,
    "u",
  ).exec(html);
  const from = (lineTag?.index ?? 0) + (lineTag?.[0].length ?? 0);
  const [before = "", after = ""] = decode(
    html
      .slice(from, html.indexOf("</p>", from))
      .replace(/<svg[\s\S]*?<\/svg>/u, ""),
  )
    .split(`<span ${COUNTDOWN_DURATION_ATTRIBUTE}=""></span>`)
    .map((part) => part.replace(/<[^>]+>/gu, ""));
  const duration = { textContent: "" };
  const line: FakeLine = {
    hidden: lineTag?.[1] !== undefined,
    duration,
    text: () => `${before}${duration.textContent}${after}`,
  };
  const lineNode = {
    get hidden() {
      return line.hidden;
    },
    set hidden(value: boolean) {
      line.hidden = value;
    },
    querySelector: (selector: string) =>
      selector === `[${COUNTDOWN_DURATION_ATTRIBUTE}]` ? duration : null,
  };
  const box = {
    getAttribute: (name: string) => (name === SLOTS_ATTRIBUTE ? facts : null),
    querySelector: (selector: string) =>
      selector === `[${COUNTDOWN_LINE_ATTRIBUTE}]` ? lineNode : null,
  } as unknown as Element;
  return { box, line };
}

function pageOf(boxes: readonly Element[]): Document {
  return {
    querySelector: (selector: string) =>
      selector === `[${SLOTS_ATTRIBUTE}]` ? (boxes[0] ?? null) : null,
    querySelectorAll: (selector: string) =>
      selector === `[${SLOTS_ATTRIBUTE}]` ? boxes : [],
  } as unknown as Document;
}

const CARD: ProductCardView = {
  productId: "FO-BQ-001",
  name: "Amber Hour",
  photo: { kind: "asset", assetId: PRODUCT_ASSET, alt: "x", slot: "grid" },
  price: { amountMinor: 4590, currency: "EUR" },
  priceLabelKey: "catalog.price.inclusive",
  provenance: "ai",
  equivalents: null,
  slots: { timeZone: WARSAW, slots: [...TOMORROW_AT_TWO.slots] },
  localSpecial: false,
};

/* -------------------------------------------------------------------------- */

describe("served markup (AC-109)", () => {
  it("a country card carries the facts and the hidden line, with no duration", () => {
    const html = render(
      <ProductCard card={CARD} locale="en" manifest={mediaFixture()} />,
    );
    expect(
      decode(
        new RegExp(`${SLOTS_ATTRIBUTE}="([^"]*)"`, "u").exec(html)?.[1] ?? "",
      ),
    ).toBe(JSON.stringify(CARD.slots));
    expect(html).toContain(`<span ${COUNTDOWN_LINE_ATTRIBUTE}="" hidden="">`);
    expect(html).toContain(`<span ${COUNTDOWN_DURATION_ATTRIBUTE}=""></span>`);
    // No duration and no "tomorrow" judged on the server: the words around the empty slot only.
    const { line } = boxFrom(html);
    expect(line.hidden).toBe(true);
    expect(line.text()).toBe("Order within  for delivery tomorrow");
    expect(html).not.toContain("aria-live");
  });

  it("a card without facts (no orders taken) keeps the empty reserved box and no slots", () => {
    const html = render(
      <ProductCard
        card={{ ...CARD, slots: null }}
        locale="en"
        manifest={mediaFixture()}
      />,
    );
    expect(html).not.toContain(SLOTS_ATTRIBUTE);
    expect(html).not.toContain(COUNTDOWN_LINE_ATTRIBUTE);
    expect(html).toContain("data-fo-card-countdown");
  });

  it("reserves two lines and clamps to two, so showing it shifts nothing", () => {
    const html = render(
      <DeliveryCountdown className="mt-[6px] text-xs" slots={CARD.slots!} />,
    );
    const classes = /<p class="([^"]*)"/u.exec(html)?.[1]?.split(" ") ?? [];
    expect(classes).toEqual(
      expect.arrayContaining(["min-h-[2lh]", "line-clamp-2", "text-included"]),
    );
  });
});

describe("minutesLeftForTomorrow (AC-110's cases)", () => {
  it("at 10:00 in the country with a 14:00 cutoff for tomorrow: four hours", () => {
    const minutes = minutesLeftForTomorrow(
      TOMORROW_AT_TWO,
      TEN_IN_WARSAW,
      WARSAW,
    );
    expect(minutes).toBe(240);
    expect(formatDuration(minutes!, "en")).toBe("4 hrs");
  });

  it("a minute after the cutoff: hidden (the next slot is not tomorrow)", () => {
    expect(
      minutesLeftForTomorrow(
        TOMORROW_AT_TWO,
        new Date("2026-11-28T13:01:00Z"),
        WARSAW,
      ),
    ).toBeNull();
  });

  it("in the last minute before the cutoff: hidden", () => {
    expect(
      minutesLeftForTomorrow(
        TOMORROW_AT_TWO,
        new Date("2026-11-28T12:59:30Z"),
        WARSAW,
      ),
    ).toBeNull();
    expect(
      minutesLeftForTomorrow(
        TOMORROW_AT_TWO,
        new Date("2026-11-28T12:59:00Z"),
        WARSAW,
      ),
    ).toBe(1);
  });

  it("with the next slot the day after tomorrow: hidden", () => {
    expect(
      minutesLeftForTomorrow(
        { timeZone: WARSAW, slots: [TOMORROW_AT_TWO.slots[1]!] },
        TEN_IN_WARSAW,
        WARSAW,
      ),
    ).toBeNull();
  });

  it("with the next slot today: hidden", () => {
    expect(
      minutesLeftForTomorrow(
        {
          timeZone: WARSAW,
          slots: [{ date: "2026-11-28", cutoff: "2026-11-28T13:00:00.000Z" }],
        },
        TEN_IN_WARSAW,
        WARSAW,
      ),
    ).toBeNull();
  });

  it("where the country's tomorrow is not the visitor's: hidden", () => {
    // 13:00 in Warsaw is 01:00 on Sunday in Auckland: the visitor's tomorrow is Monday.
    const one = new Date("2026-11-28T12:00:00Z");
    expect(minutesLeftForTomorrow(TOMORROW_AT_TWO, one, WARSAW)).toBe(60);
    expect(
      minutesLeftForTomorrow(TOMORROW_AT_TWO, one, "Pacific/Auckland"),
    ).toBeNull();
  });

  it("on the autumn DST Sunday, tomorrow is Monday by the calendar, not 24 hours on", () => {
    // 00:30 CEST on Sunday 25 October 2026; 24 hours later it is still Sunday (23:30 CET).
    const facts = nextDeliverySlots(
      deliveryGrid({
        countryIso: "PL" as CountryIso2,
        operations: WARSAW_OPERATIONS,
        state: "live",
        at: new Date("2026-10-24T22:30:00Z"),
        holidayProvider: { holidays: () => [] },
      }),
    )!;
    expect(facts.slots[0]?.date).toBe("2026-10-26");
    // Shown all Sunday long, closing Monday 14:00 CET (13:00Z): at 00:30 CEST (38 h 30 min left),
    // at the reference instant 02:30 CEST (36 h 30 min), and at 23:30 CET (14 h 30 min).
    expect(
      minutesLeftForTomorrow(facts, new Date("2026-10-24T22:30:00Z"), WARSAW),
    ).toBe(2310);
    expect(
      minutesLeftForTomorrow(facts, new Date(REFERENCE_INSTANT), WARSAW),
    ).toBe(2190);
    expect(
      minutesLeftForTomorrow(facts, new Date("2026-10-25T22:30:00Z"), WARSAW),
    ).toBe(870);
  });

  it("with no slot ahead: hidden", () => {
    expect(
      minutesLeftForTomorrow(
        TOMORROW_AT_TWO,
        new Date("2026-12-02T00:00:00Z"),
        WARSAW,
      ),
    ).toBeNull();
  });
});

describe("showCountdowns and startCountdown on the served markup (AC-110)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("shows the resolved line with the duration, and hides it again", () => {
    const { box, line } = boxFrom(
      render(
        <DeliveryCountdown
          className="text-sm"
          slots={TOMORROW_AT_TWO as never}
        />,
      ),
    );
    showCountdowns(pageOf([box]), TEN_IN_WARSAW, "en", WARSAW);
    expect(line.hidden).toBe(false);
    expect(line.text()).toBe("Order within 4 hrs for delivery tomorrow");
    showCountdowns(
      pageOf([box]),
      new Date("2026-11-28T13:01:00Z"),
      "en",
      WARSAW,
    );
    expect(line.hidden).toBe(true);
  });

  it("leaves a box with unreadable facts hidden", () => {
    const html = render(
      <DeliveryCountdown
        className="text-sm"
        slots={TOMORROW_AT_TWO as never}
      />,
    ).replace(/data-fo-slots="[^"]*"/u, 'data-fo-slots="{"');
    const { box, line } = boxFrom(html);
    showCountdowns(pageOf([box]), TEN_IN_WARSAW, "en", WARSAW);
    expect(line.hidden).toBe(true);
  });

  it("runs one 60 s timer, and none on a page without facts", () => {
    vi.useFakeTimers();
    vi.stubGlobal("location", { pathname: "/en/poland/flowers" });
    startCountdown(pageOf([]));
    expect(vi.getTimerCount()).toBe(0);
    const { box } = boxFrom(
      render(
        <DeliveryCountdown
          className="text-sm"
          slots={TOMORROW_AT_TWO as never}
        />,
      ),
    );
    startCountdown(pageOf([box]));
    expect(vi.getTimerCount()).toBe(1);
    expect(COUNTDOWN_TICK_MS).toBe(60_000);
  });

  it("hides the line at the tick after which under a minute is left", () => {
    // The browser's zone is the visitor's: the process zone stands in for it, set to Warsaw.
    vi.stubEnv("TZ", WARSAW);
    vi.useFakeTimers({ now: new Date("2026-11-28T12:58:30Z") });
    vi.stubGlobal("location", { pathname: "/en/poland/flowers" });
    const { box, line } = boxFrom(
      render(
        <DeliveryCountdown
          className="text-sm"
          slots={TOMORROW_AT_TWO as never}
        />,
      ),
    );
    startCountdown(pageOf([box]));
    expect(line.hidden).toBe(false);
    expect(line.text()).toBe("Order within 1 min for delivery tomorrow");
    vi.advanceTimersByTime(COUNTDOWN_TICK_MS);
    expect(line.hidden).toBe(true);
  });
});
