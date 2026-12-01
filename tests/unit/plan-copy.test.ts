/**
 * Spec 049 AC-23 / T-23, the copy half (TASK-482, TASK-483): every monthly-flowers text in every
 * catalogue, and the rendered S1, S2 and S3, say nothing of relays, partners or florists finding
 * orders, use none of the banned voice words and no em or en dash; S1 carries the thanks, the
 * city, every date and the plan terms; S1 and S2 never speak of a refund.
 */
import { describe, expect, it } from "vitest";

import { relayMatches } from "@/config/honesty";
import { BANNED_VOICE_WORDS } from "@/config/voice";
import {
  renderPlanCancelledEmail,
  renderPlanConfirmedEmail,
  renderPlanMovedEmail,
} from "@/modules/notifications/emails";

import de from "../../messages/de.json";
import en from "../../messages/en.json";
import pl from "../../messages/pl.json";

const NAMESPACES = ["plan", "planStatus", "planCancel"] as const;

function leaves(node: unknown, path: string): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    leaves(value, `${path}.${key}`),
  );
}

function planTexts(catalogue: Record<string, unknown>): [string, string][] {
  return [
    ...NAMESPACES.flatMap((namespace) =>
      leaves(catalogue[namespace], namespace),
    ),
    ...leaves(
      (catalogue["emails"] as Record<string, unknown> | undefined)?.["plan"],
      "emails.plan",
    ),
  ];
}

describe.each([
  ["en", en],
  ["de", de],
  ["pl", pl],
] as const)("the %s plan texts (AC-23)", (locale, catalogue) => {
  const texts = planTexts(catalogue as Record<string, unknown>);

  it("exist", () => {
    expect(texts.length).toBeGreaterThan(40);
  });

  it.each(texts)("%s has no relay sentence, banned word or dash", (_, text) => {
    expect(relayMatches(text, locale)).toEqual([]);
    for (const word of BANNED_VOICE_WORDS) {
      expect(text.toLowerCase()).not.toContain(word);
    }
    expect(text).not.toMatch(/[–—]/u);
  });
});

describe("S3, the plan cancelled (AC-23)", () => {
  const rendered = renderPlanCancelledEmail({
    locale: "en-gb",
    reference: "FP-4A7C-2B9D",
    refunded: "£140.70",
    cancelledDates: "Saturday 6 February, Tuesday 9 March and Tuesday 6 April",
    link: "https://example.test/en-gb/plan/token",
  });

  it("states the cancellation, the refund and the stopped dates, with the plan link", () => {
    expect(rendered.subject).toBe(
      "Your monthly flowers are cancelled (FP-4A7C-2B9D)",
    );
    expect(rendered.text).toContain(
      "You cancelled your monthly flowers. We have refunded £140.70.",
    );
    expect(rendered.text).toContain(
      "Cancelled: Saturday 6 February, Tuesday 9 March and Tuesday 6 April",
    );
    expect(rendered.html).toContain(
      'href="https://example.test/en-gb/plan/token"',
    );
  });

  it("has no relay sentence in either part", () => {
    expect(relayMatches(rendered.text, "en-gb")).toEqual([]);
  });
});

const DATES = [
  "Friday 6 November",
  "Monday 7 December",
  "Thursday 7 January 2027",
];

/** Refund words in the three catalogues' languages. */
const REFUND = /refund|erstatt|rückzahl|zwrot/iu;

describe.each(["en-gb", "de", "pl"] as const)(
  "S1 and S2 in %s (AC-23)",
  (locale) => {
    const s1 = renderPlanConfirmedEmail({
      locale,
      reference: "FP-4A7C-2B9D",
      firstName: "Anna",
      city: "Warszawa",
      dates: DATES,
      total: "£140.70",
      perDelivery: "£46.90",
      attachments: ["terms-2026-10.pdf"],
      link: "https://example.test/plan/token",
      cancelUrl: "https://example.test/plan/cancel",
    });
    const s2 = renderPlanMovedEmail({
      locale,
      reference: "FP-4A7C-2B9D",
      month: "March",
      fromDate: "Saturday 6 March",
      toDate: "Tuesday 9 March",
      cause: "system",
      holidayCountry: "Poland",
      link: "https://example.test/plan/token",
    });

    it("S1 names the buyer, the city, every date, the total, the terms file and both links", () => {
      for (const value of [
        "Anna",
        "Warszawa",
        ...DATES,
        "£140.70",
        "£46.90",
        "terms-2026-10.pdf",
        "FP-4A7C-2B9D",
      ]) {
        expect(s1.html).toContain(value);
      }
      expect(s1.text).toContain("https://example.test/plan/token");
      expect(s1.text).toContain("https://example.test/plan/cancel");
    });

    it("S2 names the new date and the holiday", () => {
      expect(s2.text).toContain("Tuesday 9 March");
      expect(s2.text).toContain("Poland");
    });

    it.each([
      ["S1", s1],
      ["S2", s2],
    ] as const)(
      "%s has no refund word, relay sentence, banned word or dash",
      (_, email) => {
        for (const part of [email.subject, email.text]) {
          expect(part).not.toMatch(REFUND);
          expect(relayMatches(part, locale)).toEqual([]);
          for (const word of BANNED_VOICE_WORDS) {
            expect(part.toLowerCase()).not.toContain(word);
          }
          expect(part).not.toMatch(/[–—]/u);
        }
      },
    );
  },
);

describe("S1 and S2 in en-gb, the exact lines (AC-23)", () => {
  it("S1's hero, lede and paid line", () => {
    const { text, subject } = renderPlanConfirmedEmail({
      locale: "en-gb",
      reference: "FP-4A7C-2B9D",
      firstName: "Anna",
      city: "Warszawa",
      dates: DATES,
      total: "£140.70",
      perDelivery: "£46.90",
      attachments: [],
      link: "https://example.test/plan/token",
      cancelUrl: "https://example.test/plan/cancel",
    });
    expect(subject).toBe("Your monthly flowers are confirmed (FP-4A7C-2B9D)");
    expect(text).toContain(
      "Thank you, Anna.\nMonthly flowers arrive in Warszawa from Friday 6 November.",
    );
    expect(text).toContain(
      "You paid £140.70 (3 deliveries of £46.90, VAT and delivery included. Paid once. No automatic renewal.)",
    );
    expect(text).toContain("Delivery 3: Thursday 7 January 2027");
    expect(text).not.toContain("Our terms are attached.");
  });

  it("S2 says the nearest delivery day for a system move and 'as agreed' for an admin move", () => {
    const input = {
      locale: "en-gb" as const,
      reference: "FP-4A7C-2B9D",
      month: "March",
      fromDate: "Saturday 6 March",
      toDate: "Tuesday 9 March",
      holidayCountry: null,
      link: "https://example.test/plan/token",
    };
    expect(renderPlanMovedEmail({ ...input, cause: "system" }).text).toContain(
      "Your March delivery now arrives on Tuesday 9 March, the nearest delivery day.",
    );
    const agreed = renderPlanMovedEmail({ ...input, cause: "agreed" }).text;
    expect(agreed).toContain(
      "Your March delivery now arrives on Tuesday 9 March, as agreed.",
    );
    expect(agreed).not.toContain("public holiday");
  });
});
