/**
 * Step 1's summary total carries the checked date's fee before step 1 is saved (spec 010 AC-16,
 * spec 024 AC-8; price shown = price charged; TASK-553, found by TASK-552).
 *
 * The server prices the basket once per date fee (`StepScreen.dateTotals`, built in `screen.ts`
 * from the quote saving step 1 signs; `tests/integration/peak-checkout.test.ts` proves those
 * amounts against the saved quote). Here: the fee keys of a calendar, the radio a change event
 * names, the island's choice of view, and step 1 drawn through the page's own view and read as
 * server HTML, which is what a buyer with JavaScript off receives. Each render case asserts the
 * one total in the panel, the phone's line and the sticky bar.
 *
 * TASK-554: the panel's date line names the checked date the same way, and follows a change
 * through the same island. A change is the island's own `followDate` applied to the server's
 * checked date (`changeTo` below), so the HTML is what the scope draws after the radio's event.
 */
import { createTranslator } from "next-intl";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { IntegerMoneySchema } from "../../src/modules/catalog";
import type {
  CalendarDay,
  DateVariant,
  ScreenLine,
  StepScreen,
} from "../../src/modules/checkout";
import { dateFeeKeys } from "../../src/modules/checkout/screen.ts";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import {
  DateTotalsScope,
  DateTotalsText,
  DateTotalsView,
  dateKeyOf,
  followDate,
} from "../../src/modules/ui/checkout/DateTotals.tsx";

/** The date radio the buyer checks after the page loads; `null` leaves the server's choice. */
let changeTo: string | null = null;
vi.mock(
  import("../../src/modules/ui/checkout/DateTotals.tsx"),
  async (importOriginal) => {
    const island = await importOriginal();
    return {
      ...island,
      DateTotalsScope: (
        props: Parameters<typeof island.DateTotalsScope>[0],
      ) => {
        const next = island.followDate(
          props.byDate,
          { date: props.initialDate, key: props.initial },
          { name: "deliveryDate", value: changeTo, checked: true },
        );
        return (
          <island.DateTotalsScope
            {...props}
            initial={next.key}
            initialDate={next.date}
          />
        );
      },
    };
  },
);
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
vi.mock("../../src/app/[locale]/(account)/account/provider-actions", () => ({
  startProviderSignIn: vi.fn(),
}));
// The checkout's views read the public env at import time.
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.flowersoverseas.com");

const { CheckoutStepPage } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");

const eur = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "EUR" });

/** A day as the summary's date line names it (`deliveryDate` format, `en`). */
const NAMED = {
  "2026-11-10": "Tue, 10 Nov",
  "2026-11-11": "Wed, 11 Nov",
  "2026-11-13": "Fri, 13 Nov",
} as const;

/** A normal day, then a peak day (+€25.00), a closed day, and a second normal day. */
const NORMAL = "2026-11-10";
const PEAK = "2026-11-11";
const CLOSED = "2026-11-12";
const LATER = "2026-11-13";

function day(
  date: string,
  surcharge: number | null,
  selectable = true,
): CalendarDay {
  return {
    date,
    selectable,
    surcharge: surcharge === null ? null : eur(surcharge),
    reasonKey: selectable ? null : "delivery.reason.closedWeekday",
    occasionKeys: [],
  };
}

const NORMAL_FIRST: readonly CalendarDay[] = [
  day(NORMAL, null),
  day(PEAK, 2500),
  day(CLOSED, null, false),
  day(LATER, null),
];
const PEAK_FIRST: readonly CalendarDay[] = [
  day(PEAK, 2500),
  day(CLOSED, null, false),
  day(LATER, null),
];

/** The line on a basket whose bouquet is €150.00 and whose date adds `fee`. */
function line(fee: number): ScreenLine {
  const amount = eur(15000 + fee);
  return {
    position: 1,
    sku: "FO-BQ-001",
    productName: "Amber Hour",
    tier: null,
    countryIso: "PL",
    deliveryDate: null,
    addonKeys: [],
    amount,
    availability: { status: "ok" },
    totals: {
      lines: [
        {
          kind: "product",
          sku: "FO-BQ-001",
          tierKey: "classic",
          amount,
          vatRateBp: 800,
          dateSurcharge:
            fee === 0
              ? null
              : { amount: eur(fee), labelKey: "catalog.surcharge.peakDay" },
        },
      ],
      total: amount,
      vat: [
        {
          rateBp: 800,
          vatMinor: Math.round((amount.amountMinor * 8) / 108),
          currency: "EUR",
        },
      ],
      base: amount,
      ratePpm: null,
    },
    recipient: null,
    card: null,
    stepsCompleted: 0,
  } as unknown as ScreenLine;
}

function variant(fee: number): DateVariant {
  const own = line(fee);
  return {
    key: String(fee),
    lines: [own],
    total: own.amount,
    discount: null,
    reductions: null,
  };
}

/**
 * Step 1 as `checkoutScreen` builds it, with the saved (undated) basket's money at the top level
 * so a view that ignores `dateTotals` draws €150.00 whatever is checked.
 */
function stepOne(
  calendar: readonly CalendarDay[],
  carried: string | null = null,
): StepScreen {
  const saved = { ...line(0), deliveryDate: carried };
  const byDate = dateFeeKeys(calendar);
  return {
    kind: "step",
    step: "recipient",
    line: 1,
    mode: "test",
    locale: "en",
    lines: [saved],
    total: saved.amount,
    notice: null,
    buyer: null,
    reachable: { step: "recipient", line: 1 },
    reviewReachable: false,
    address: null,
    calendar,
    addons: [],
    productPath: null,
    discount: null,
    discountLost: null,
    discountControl: null,
    reductions: null,
    account: null,
    dateTotals: {
      byDate,
      // As `screen.ts` builds them: each variant's line keeps the saved date.
      variants: [...new Set(Object.values(byDate))].map((key) => {
        const priced = variant(Number(key));
        return {
          ...priced,
          lines: priced.lines.map((own) => ({ ...own, deliveryDate: carried })),
        };
      }),
    },
  } as unknown as StepScreen;
}

async function html(
  screen: StepScreen,
  echo?: Parameters<typeof CheckoutStepPage>[0]["echo"],
): Promise<string> {
  const { prelude } = await prerender(
    await CheckoutStepPage({
      screen,
      action: () => Promise.resolve(),
      ...(echo === undefined ? {} : { echo }),
    }),
  );
  return new Response(prelude).text();
}

/** The text of the first element after `marker`, tags stripped. */
function textAfter(markup: string, marker: string, until: string): string {
  const start = markup.indexOf(marker);
  if (start < 0) return "";
  const end = markup.indexOf(until, start);
  return markup
    .slice(start, end)
    .replace(/<[^>]+>/gu, "")
    .replace(/^[^>]*>/u, "")
    .trim();
}

/** The three totals step 1 draws: the panel's, the phone's line and the sticky bar's. */
function totals(markup: string): { panel: string; mini: string; bar: string } {
  const panel =
    /data-fo-total=""[^>]*>[\s\S]*?<strong[^>]*>([^<]*)<\/strong>/u.exec(
      markup,
    );
  const bar =
    /data-fo-sticky-total=""[\s\S]*?<strong[^>]*>([^<]*)<\/strong>/u.exec(
      markup,
    );
  const mini =
    /lg:hidden"><span>[^<]*<\/span><span[^>]*>([^<]*)<\/span><\/p>/u.exec(
      markup,
    );
  return {
    panel: panel?.[1] ?? "",
    mini: mini?.[1] ?? "",
    bar: bar?.[1] ?? "",
  };
}

/** The panel's date line: the item's last detail, tags stripped. */
function dateLine(markup: string): string {
  const panel = markup.slice(markup.indexOf('id="co-summary"'));
  const details = [
    ...panel.matchAll(
      /<span class="text-ink-2 block text-sm">([\s\S]*?)<\/span>/gu,
    ),
  ];
  return (details.at(-1)?.[1] ?? "").replace(/<[^>]+>/gu, "");
}

/** Step 1's HTML after the buyer checks `date`, with JavaScript on. */
async function changed(screen: StepScreen, date: string): Promise<string> {
  changeTo = date;
  try {
    return await html(screen);
  } finally {
    changeTo = null;
  }
}

const PEAK_TOTAL = { panel: "€175.00", mini: "€175.00", bar: "€175.00" };
const NORMAL_TOTAL = { panel: "€150.00", mini: "€150.00", bar: "€150.00" };

describe("dateFeeKeys: each selectable date by the fee its chip shows", () => {
  it("keys the peak date by its fee, normal dates by 0, and leaves a closed date out", () => {
    expect(dateFeeKeys(NORMAL_FIRST)).toStrictEqual({
      [NORMAL]: "0",
      [PEAK]: "2500",
      [LATER]: "0",
    });
  });
});

describe("dateKeyOf: the radio a change names", () => {
  const byDate = dateFeeKeys(NORMAL_FIRST);
  const radio = (value: string, checked = true) => ({
    name: "deliveryDate",
    value,
    checked,
  });

  it("peak, then normal, then peak again", () => {
    expect(
      [PEAK, NORMAL, PEAK].map((date) => dateKeyOf(byDate, radio(date))),
    ).toStrictEqual(["2500", "0", "2500"]);
  });

  it("ignores another field, an unchecked radio and a date the calendar does not offer", () => {
    expect(
      dateKeyOf(byDate, { name: "placeKind", value: "home", checked: true }),
    ).toBeNull();
    expect(dateKeyOf(byDate, radio(PEAK, false))).toBeNull();
    expect(dateKeyOf(byDate, radio(CLOSED))).toBeNull();
    expect(dateKeyOf(byDate, null)).toBeNull();
  });
});

describe("DateTotalsView shows the server's view for the scope's key", () => {
  const views = { "0": <b>€150.00</b>, "2500": <b>€175.00</b> };
  const drawn = async (initial: string | null): Promise<string> => {
    const { prelude } = await prerender(
      <DateTotalsScope
        byDate={dateFeeKeys(NORMAL_FIRST)}
        initial={initial}
        initialDate={null}
      >
        <DateTotalsView fallback={<b>saved</b>} views={views} />
      </DateTotalsScope>,
    );
    return new Response(prelude).text();
  };

  it("the peak key's view, the normal key's view, and the server's own with no key", async () => {
    expect(await drawn("2500")).toBe("<b>€175.00</b>");
    expect(await drawn("0")).toBe("<b>€150.00</b>");
    expect(await drawn(null)).toBe("<b>saved</b>");
  });
});

describe("step 1's HTML with JavaScript off", () => {
  it("a peak date preselected: every total carries its fee, and the fee has its own row", async () => {
    const markup = await html(stepOne(PEAK_FIRST));
    expect(totals(markup)).toStrictEqual(PEAK_TOTAL);
    expect(
      textAfter(markup, 'data-fo-line="l0-surcharge"', "</div>"),
    ).toContain("€25.00");
  });

  it("a normal date preselected: no fee in the total, no fee row", async () => {
    const markup = await html(stepOne(NORMAL_FIRST));
    expect(totals(markup)).toStrictEqual(NORMAL_TOTAL);
    expect(markup).not.toContain('data-fo-line="l0-surcharge"');
  });

  it("a refused post's peak date: the total is that date's, not the preselected one's", async () => {
    const markup = await html(stepOne(NORMAL_FIRST), {
      step: "recipient",
      line: 1,
      attempt: 1,
      values: { deliveryDate: PEAK },
      errors: {},
    } as unknown as Parameters<typeof CheckoutStepPage>[0]["echo"]);
    expect(totals(markup)).toStrictEqual(PEAK_TOTAL);
  });

  it("a calendar whose dates all cost the same: the one total, no island state to follow", async () => {
    const calendar = [day(NORMAL, null), day(LATER, null)];
    const markup = await html(stepOne(calendar));
    expect(totals(markup)).toStrictEqual(NORMAL_TOTAL);
  });
});

describe("followDate: what the scope holds after a change", () => {
  const byDate = dateFeeKeys(NORMAL_FIRST);
  const start = { date: NORMAL, key: "0" };
  const radio = (value: string, checked = true) => ({
    name: "deliveryDate",
    value,
    checked,
  });

  it("a checked date radio: its date and its fee key", () => {
    expect(followDate(byDate, start, radio(PEAK))).toStrictEqual({
      date: PEAK,
      key: "2500",
    });
  });

  it("another field or an unchecked radio leaves the checked date as it is", () => {
    expect(
      followDate(byDate, start, {
        name: "placeKind",
        value: "home",
        checked: true,
      }),
    ).toBe(start);
    expect(followDate(byDate, start, radio(PEAK, false))).toBe(start);
  });
});

describe("DateTotalsText names the scope's date", () => {
  const texts = { [NORMAL]: NAMED[NORMAL], [PEAK]: NAMED[PEAK] };
  const drawn = async (date: string | null): Promise<string> => {
    const { prelude } = await prerender(
      <DateTotalsScope byDate={{}} initial={null} initialDate={date}>
        <i>
          <DateTotalsText fallback="saved" texts={texts} />
        </i>
      </DateTotalsScope>,
    );
    return new Response(prelude).text();
  };

  it("the checked date's text, and the server's own with no date", async () => {
    expect(await drawn(PEAK)).toBe(`<i>${NAMED[PEAK]}</i>`);
    expect(await drawn(null)).toBe("<i>saved</i>");
  });
});

describe("step 1's summary names the selected date (TASK-554)", () => {
  it("the preselected earliest date, with JavaScript off", async () => {
    expect(dateLine(await html(stepOne(NORMAL_FIRST)))).toBe(NAMED[NORMAL]);
  });

  it("a preselected peak date, with JavaScript off", async () => {
    expect(dateLine(await html(stepOne(PEAK_FIRST)))).toBe(NAMED[PEAK]);
  });

  it("a refused post's date, with JavaScript off", async () => {
    const markup = await html(stepOne(NORMAL_FIRST, LATER), {
      step: "recipient",
      line: 1,
      attempt: 1,
      values: { deliveryDate: NORMAL },
      errors: {},
    } as unknown as Parameters<typeof CheckoutStepPage>[0]["echo"]);
    expect(dateLine(markup)).toBe(NAMED[NORMAL]);
  });

  it("a carried product-page date, then a change to another date", async () => {
    const screen = stepOne(NORMAL_FIRST, LATER);
    expect(dateLine(await html(screen))).toBe(NAMED[LATER]);
    expect(dateLine(await changed(screen, NORMAL))).toBe(NAMED[NORMAL]);
  });

  it("a change on a calendar whose dates all cost the same", async () => {
    const calendar = [day(NORMAL, null), day(LATER, null)];
    const markup = await changed(stepOne(calendar), LATER);
    expect(dateLine(markup)).toBe(NAMED[LATER]);
  });

  it("a change to a peak date: the line names it and the total carries its fee", async () => {
    const markup = await changed(stepOne(NORMAL_FIRST), PEAK);
    expect(dateLine(markup)).toBe(NAMED[PEAK]);
    expect(totals(markup)).toStrictEqual(PEAK_TOTAL);
  });
});

describe("step 1's closed-day note names the country in its case (spec 003 AC-56; TASK-632)", () => {
  const holiday: CalendarDay = {
    ...day(CLOSED, null, false),
    reasonKey: "delivery.reason.publicHoliday",
  };
  const calendar = [day(NORMAL, null), holiday, day(LATER, null)];

  for (const [locale, reason] of [
    ["en", "Public holiday in Poland"],
    ["pl", "Święto państwowe w Polsce"],
  ] as const) {
    it(`${locale}: the note reads "${reason}"`, async () => {
      const markup = await html({ ...stepOne(calendar), locale });
      const notes = [...markup.matchAll(/<p[^>]*>([^<]*: [^<]*)<\/p>/gu)]
        .map((match) => match[1] ?? "")
        .filter((text) => text.endsWith(reason));
      expect(notes.map((text) => text.slice(text.indexOf(": ") + 2))).toEqual([
        reason,
      ]);
    });
  }
});
