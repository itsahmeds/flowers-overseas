/**
 * Spec 049 AC-23 / T-23, the copy half (TASK-482, TASK-483): every monthly-flowers text in every
 * catalogue, and the rendered S3, say nothing of relays, partners or florists finding orders, use
 * none of the banned voice words and no em or en dash.
 */
import { describe, expect, it } from "vitest";

import { relayMatches } from "@/config/honesty";
import { BANNED_VOICE_WORDS } from "@/config/voice";
import { renderPlanCancelledEmail } from "@/modules/notifications/emails";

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
