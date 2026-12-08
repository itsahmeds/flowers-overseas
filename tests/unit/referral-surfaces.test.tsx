/**
 * Spec 050's buyer surfaces (§5.3, §5.4, §6, §7, §14 A-orchestrator-2026-10-25 item 3; T-05, T-06,
 * T-07, T-09, T-11 unit half, T-12, T-14, T-40 robots, T-41, T-42 path half; AC-5, AC-6, AC-7,
 * AC-9, AC-11, AC-12, AC-14, AC-40, AC-41, AC-42; TASK-486): the whole-amount money option, the
 * invite landing's answers, the robots line, the path redaction, the share block, the credit
 * page, the basket note, the B1 block, the cookie register and the keys.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies.ts";
import { relayMatches } from "../../src/config/honesty.ts";
import type { LocaleCode } from "../../src/config/locales.ts";
import { bannedVoiceWordsIn } from "../../src/config/voice.ts";
import { scrubUrlTokens } from "../../src/lib/url-tokens.ts";
import { IntegerMoneySchema } from "../../src/modules/catalog";
import type { BasketPage } from "../../src/modules/checkout";
import { formatMoney, loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import {
  balancesOf,
  basketOfferOf,
  type CreditGrantView,
  type CreditSummary,
  grantState,
  inviteLanding,
  type LandingDeps,
  type ShareOffer,
} from "../../src/modules/referrals/index.ts";
import { DISALLOWED_PATHS } from "../../src/modules/seo/robots.ts";
import { ledgerMeta, unreviewedOrDelegated } from "./support/approval.ts";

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

const { ShareBlock, whatsappShareHref } =
  await import("../../src/modules/referrals/ui/ShareBlock.tsx");
const { CreditPageView, CreditSummaryCard } =
  await import("../../src/modules/referrals/ui/CreditViews.tsx");
const { BasketView } =
  await import("../../src/app/[locale]/(checkout)/basket/BasketView.tsx");

const gbp = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "GBP" });
const eur = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "EUR" });
const pln = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "PLN" });

function text(html: string): string {
  return html
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

function withIntl(body: ReactElement, locale: LocaleCode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      {body}
    </NextIntlClientProvider>,
  );
}

describe("formatMoney wholeAmount: 'short' (§14 A-orchestrator-2026-10-25 item 3)", () => {
  it("drops the minor digits of a whole amount and keeps them otherwise", () => {
    const short = { wholeAmount: "short" } as const;
    expect(formatMoney(gbp(500), "en-gb", short)).toBe("£5");
    expect(formatMoney(eur(650), "en-gb", short)).toBe("€6.50");
    expect(formatMoney(pln(2500), "pl", short)).toBe("25\u00a0zł");
    expect(formatMoney(gbp(500), "en-gb")).toBe("£5.00");
  });
});

/** The landing over fakes: `on` the switch, `codes` the active codes by their stored form. */
function deps(on: boolean, codes: Record<string, string>): LandingDeps {
  return {
    programmeOn: () => Promise.resolve(on),
    activeCode: (value) =>
      Promise.resolve(codes[value.trim().toUpperCase()] ?? null),
    cookieDays: () => Promise.resolve(30),
  };
}

const COOKIES_FOR_A = [
  "fo_ref=K7M2Q9XD; Max-Age=2592000; Path=/; Secure; SameSite=Lax; HttpOnly",
  "fo_ref_n=1; Max-Age=2592000; Path=/; Secure; SameSite=Lax",
];

function headersOf(response: Response): Record<string, string> {
  return Object.fromEntries(
    [...response.headers.entries()].filter(([name]) => name !== "set-cookie"),
  );
}

describe("the invite landing (AC-9)", () => {
  const ACTIVE = { K7M2Q9XD: "K7M2Q9XD", B3C4D5E6: "B3C4D5E6" };

  it("an active code with the programme on: 302 home, the four headers and both cookies", async () => {
    const response = await inviteLanding(
      "en-gb",
      "K7M2Q9XD",
      deps(true, ACTIVE),
    );
    expect(response.status).toBe(302);
    expect(headersOf(response)).toEqual({
      location: "/en-gb",
      "cache-control": "no-store, private",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
    });
    expect(response.headers.getSetCookie()).toEqual(COOKIES_FOR_A);
  });

  it("a lower-case code stores the code as written in the table", async () => {
    const response = await inviteLanding(
      "en-gb",
      "k7m2q9xd",
      deps(true, ACTIVE),
    );
    expect(response.headers.getSetCookie()).toEqual(COOKIES_FOR_A);
  });

  it("unknown, malformed, disabled and switched off each answer the same with no Set-Cookie", async () => {
    const active = await inviteLanding("en-gb", "K7M2Q9XD", deps(true, ACTIVE));
    for (const response of [
      await inviteLanding("en-gb", "ZZZZZZZZ", deps(true, ACTIVE)),
      await inviteLanding("en-gb", "not-a-code!", deps(true, ACTIVE)),
      await inviteLanding("en-gb", "K7M2Q9XD", deps(true, {})),
      await inviteLanding("en-gb", "K7M2Q9XD", deps(false, ACTIVE)),
    ]) {
      expect(response.status).toBe(302);
      expect(headersOf(response)).toEqual(headersOf(active));
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it("a failing read still answers the plain 302", async () => {
    const response = await inviteLanding("de", "K7M2Q9XD", {
      ...deps(true, ACTIVE),
      activeCode: () => Promise.reject(new Error("db down")),
    });
    expect(response.headers.get("location")).toBe("/de");
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("landing with code B after code A sets fo_ref to B", async () => {
    const response = await inviteLanding(
      "en-gb",
      "B3C4D5E6",
      deps(true, ACTIVE),
    );
    expect(response.headers.getSetCookie()[0]).toMatch(/^fo_ref=B3C4D5E6;/u);
  });

  it("the route exports GET only, so any other method answers 405", () => {
    const route = readFileSync(
      resolve(
        import.meta.dirname,
        "../../src/app/[locale]/invite/[code]/route.ts",
      ),
      "utf8",
    );
    expect(
      [...route.matchAll(/export async function (\w+)/gu)].map((m) => m[1]),
    ).toEqual(["GET"]);
  });
});

describe("robots, logs and the cookie register (AC-40, AC-42, AC-12)", () => {
  it("robots.txt disallows the invite path under every locale", () => {
    expect(DISALLOWED_PATHS).toContain("/*/invite/");
  });

  it("the invite code is redacted from a logged path", () => {
    expect(
      scrubUrlTokens("https://flowersoverseas.com/en-gb/invite/K7M2Q9XD?x=1"),
    ).toBe("https://flowersoverseas.com/en-gb/invite/[redacted]?x=1");
  });

  it("the code cookie is read only by the referrals module and the no-store checkout (AC-12)", () => {
    const root = resolve(import.meta.dirname, "../../src");
    const readers = (readdirSync(root, { recursive: true }) as string[])
      .filter((path) => /\.tsx?$/u.test(path))
      .filter((path) =>
        /cookies\.code|\.get\(\s*["']fo_ref["']/u.test(
          readFileSync(resolve(root, path), "utf8"),
        ),
      )
      .sort();
    expect(readers).toEqual([
      "app/[locale]/(checkout)/basket/page.tsx",
      "app/[locale]/(checkout)/checkout/page.tsx",
      "modules/checkout/actions.ts",
      "modules/referrals/landing.ts",
    ]);
  });

  it("both cookies are set, essential and 30 days", () => {
    const rows = COOKIE_REGISTRY.filter((row) => row.name.startsWith("fo_ref"));
    expect(
      rows.map((row) => [row.name, row.status, row.category, row.lifetime]),
    ).toEqual([
      ["fo_ref", "set", "essential", { kind: "maxAge", seconds: 2_592_000 }],
      ["fo_ref_n", "set", "essential", { kind: "maxAge", seconds: 2_592_000 }],
    ]);
  });
});

const OFFER: ShareOffer = {
  code: "K7M2Q9XD",
  reward: gbp(500),
  minimum: gbp(3000),
  others: [eur(600), pln(2500)],
  capped: false,
  creditValidMonths: 6,
};

async function share(
  offer: ShareOffer,
  locale: LocaleCode = "en-gb",
  keptFor: string | null = "a•••@example.com",
): Promise<string> {
  return withIntl(
    (await ShareBlock({
      offer,
      locale,
      origin: "https://flowersoverseas.com",
      keptFor,
      idSuffix: "done",
    })) as ReactElement,
    locale,
  );
}

describe("the share block (AC-5, AC-6, AC-41)", () => {
  it("names how long credit lasts from the programme setting, not a fixed figure (TASK-487)", async () => {
    const conditions = async (
      creditValidMonths: number,
      locale: LocaleCode = "en",
    ) =>
      /data-fo-share-conditions="">([^<]*)</u.exec(
        await share({ ...OFFER, creditValidMonths }, locale),
      )?.[1] ?? "";
    expect(await conditions(12)).toMatch(/Credit lasts 12 months\.$/u);
    expect(await conditions(1)).toMatch(/Credit lasts 1 month\.$/u);
    expect(await conditions(5, "pl")).toMatch(/Środki są ważne 5 miesięcy\.$/u);
  });

  it("headline in whole amounts, the conditions as its next sibling, the other currencies", async () => {
    const html = await share(OFFER);
    expect(html).toMatch(
      /<h2[^>]*>Give £5, get £5<\/h2><p[^>]*data-fo-share-conditions="">Your friends get £5 off their first order of £30 or more\. You get £5 to spend with us once their flowers are delivered\. Credit lasts 6 months\.<\/p>/u,
    );
    expect(text(html)).toContain(
      "Friends paying in other currencies get €6 or PLN 25 off.",
    );
  });

  it("the WhatsApp href is wa.me with the message, URL-encoded once, holding exactly the link", async () => {
    const link = "https://flowersoverseas.com/en-gb/invite/K7M2Q9XD";
    const href = whatsappShareHref(
      `I send flowers with Flowers Overseas. Here is £5 off your first order: ${link}`,
    );
    expect(await share(OFFER)).toContain(
      `href="${href.replaceAll("&", "&amp;")}"`,
    );
    expect(href).toBe(
      "https://wa.me/?text=I%20send%20flowers%20with%20Flowers%20Overseas.%20Here%20is%20%C2%A35%20off%20your%20first%20order%3A%20https%3A%2F%2Fflowersoverseas.com%2Fen-gb%2Finvite%2FK7M2Q9XD",
    );
  });

  it("without JavaScript: the labelled read-only link and the WhatsApp link, no Copy or Share button", async () => {
    const html = await share(OFFER);
    expect(html).toMatch(
      /<label[^>]*for="ref-link-done">Your link<\/label>.*<input[^>]*id="ref-link-done"[^>]*readOnly=""[^>]*value="https:\/\/flowersoverseas\.com\/en-gb\/invite\/K7M2Q9XD"/su,
    );
    expect(html).not.toContain("<button");
    expect(html).toContain(
      'Your code: <bdi data-fo-discount-code="" dir="ltr">K7M2Q9XD</bdi>',
    );
  });

  it("the capped referrer reads the capped line; the kept-for line names the masked email", async () => {
    const html = await share({ ...OFFER, capped: true });
    expect(text(html)).toContain(
      "You have collected the most rewards this programme offers. Your friends still get £5 off.",
    );
    expect(html).toContain(
      'Your credit is kept for <b class="text-ink font-bold">a•••@example.com</b>. Sign in with it to use it.',
    );
  });

  it("a EUR 6.50 reward keeps its minor digits", async () => {
    expect(
      text(
        await share({
          ...OFFER,
          reward: eur(650),
          minimum: eur(3500),
          others: [],
        }),
      ),
    ).toContain("Give €6.50, get €6.50");
  });

  it("asks for no friend's email or phone and carries no pressure or relay word", async () => {
    for (const locale of ["en-gb", "de", "pl"] as const) {
      const html = await share({ ...OFFER, capped: true }, locale);
      expect(html).not.toMatch(/type="(?:email|tel)"/u);
      expect(relayMatches(text(html), locale)).toEqual([]);
      if (locale === "en-gb")
        expect(bannedVoiceWordsIn(text(html))).toEqual([]);
    }
  });
});

function grant(
  id: string,
  state: CreditGrantView["state"],
  remainingMinor: number,
  grantedAt: string,
  expiresAt: string,
): CreditGrantView {
  return {
    id,
    amount: gbp(500),
    remaining: gbp(remainingMinor),
    grantedAt: new Date(grantedAt),
    expiresAt: new Date(expiresAt),
    state,
  };
}

const GRANTS = [
  grant("g1", "available", 500, "2026-10-14T09:00:00Z", "2027-04-15T00:00:00Z"),
  grant("g2", "available", 200, "2026-08-31T10:00:00Z", "2027-03-01T00:00:00Z"),
  grant("g3", "used", 0, "2026-06-02T09:00:00Z", "2026-12-03T00:00:00Z"),
  grant("g4", "removed", 0, "2026-05-09T09:00:00Z", "2026-11-10T00:00:00Z"),
];

const CREDIT: CreditSummary = {
  balances: balancesOf(GRANTS),
  grants: GRANTS,
  waiting: 1,
  rewarded: 3,
  rewardsLeft: 6,
};

describe("store credit (AC-7, AC-34 display, AC-41)", () => {
  it("a grant's state: removed, expired, used, available, in that order", () => {
    const now = new Date("2027-02-28T23:59:59Z");
    const expiresAt = new Date("2027-03-01T00:00:00Z");
    const base = {
      remainingMinor: 500,
      expiresAt,
      revoked: false,
      expired: false,
      now,
    };
    expect(grantState(base)).toBe("available");
    expect(grantState({ ...base, now: expiresAt })).toBe("expired");
    expect(grantState({ ...base, remainingMinor: 0 })).toBe("used");
    expect(grantState({ ...base, expired: true })).toBe("expired");
    expect(grantState({ ...base, revoked: true, expired: true })).toBe(
      "removed",
    );
  });

  it("balances add the available grants per currency with the earliest expiry", () => {
    expect(balancesOf(GRANTS)).toEqual([
      { available: gbp(700), useBy: new Date("2027-03-01T00:00:00Z") },
    ]);
  });

  it("the credit page lists each grant with its use-by the UTC day before expiry", async () => {
    const html = withIntl(
      (await CreditPageView({
        credit: CREDIT,
        locale: "en-gb",
        emptyAmount: null,
      })) as ReactElement,
      "en-gb",
    );
    const rows = [
      ...html.matchAll(
        /<tr[^>]*data-fo-credit-grant="[^"]+"[^>]*>(.*?)<\/tr>/gsu,
      ),
    ].map((match) => text(match[1] ?? ""));
    expect(rows).toEqual([
      "£5.00 £5.00 14 October 2026 14 April 2027 Available",
      "£5.00 £2.00 31 August 2026 28 February 2027 Available",
      "£5.00 £0.00 2 June 2026 2 December 2026 Used",
      "£5.00 £0.00 9 May 2026 9 November 2026 Removed",
    ]);
    expect(text(html)).toContain("£7.00 available Use by 28 February 2027");
    expect(text(html)).toContain("1 friend's order on its way 6 rewards left");
  });

  it("the empty page names the reward whole; the home card is absent without credit", async () => {
    const empty: CreditSummary = {
      balances: [],
      grants: [],
      waiting: 0,
      rewarded: 0,
      rewardsLeft: 10,
    };
    const html = withIntl(
      (await CreditPageView({
        credit: empty,
        locale: "en-gb",
        emptyAmount: gbp(500),
      })) as ReactElement,
      "en-gb",
    );
    expect(text(html)).toContain(
      "No store credit yet. Share your link and get £5 when a friend's flowers are delivered.",
    );
    expect(
      await CreditSummaryCard({
        credit: empty,
        locale: "en-gb",
        href: "/en-gb/account/credit",
      }),
    ).toBeNull();
  });

  it("pl plurals for 1, 2, 5 and 22 rewards left", async () => {
    const said = await Promise.all(
      [1, 2, 5, 22].map(async (rewardsLeft) => {
        const html = withIntl(
          (await CreditSummaryCard({
            credit: { ...CREDIT, waiting: 0, rewardsLeft },
            locale: "pl",
            href: "/pl/account/credit",
          })) as ReactElement,
          "pl",
        );
        return /Pozosta\S+ \d+ nagr\S+/u.exec(text(html))?.[0];
      }),
    );
    expect(said).toEqual([
      "Pozostała 1 nagroda",
      "Pozostały 2 nagrody",
      "Pozostało 5 nagród",
      "Pozostały 22 nagrody",
    ]);
  });
});

describe("the basket note (AC-14, AC-17)", () => {
  it("at 2999 it names exactly 0.01 GBP more; at 3000 the offer is saved", () => {
    const setting = { rewardMinor: 500, minOrderMinor: 3000 };
    expect(basketOfferOf(setting, gbp(2999))).toEqual({
      kind: "short",
      reward: gbp(500),
      short: gbp(1),
    });
    expect(basketOfferOf(setting, gbp(3000))).toEqual({
      kind: "saved",
      reward: gbp(500),
      minimum: gbp(3000),
    });
  });

  it("renders the note above Check out with Remove offer in its own form", async () => {
    const page: BasketPage = {
      kind: "lines",
      mode: "live",
      lines: [],
      total: gbp(2999),
      notice: null,
      priceNotice: null,
      blocked: 0,
      continueCountry: "PL",
    };
    const noop = () => Promise.resolve();
    const html = withIntl(
      (await BasketView({
        locale: "en-gb",
        page,
        actions: {
          remove: noop,
          useNextDate: noop,
          confirmPrice: noop,
          removeOffer: noop,
        },
        hrefs: {
          home: "/en-gb",
          checkout: "/en-gb/checkout",
          continueShopping: "/en-gb",
        },
        offer: basketOfferOf(
          { rewardMinor: 500, minOrderMinor: 3000 },
          gbp(2999),
        ),
      })) as ReactElement,
      "en-gb",
    );
    const note =
      /<div[^>]*data-fo-basket-offer="short"[^>]*>(.*?)<\/form><\/div>/su.exec(
        html,
      )?.[1] ?? "";
    expect(text(note)).toBe(
      "Add £0.01 more to use your friend's £5.00 off. Remove offer",
    );
    expect(html.indexOf("data-fo-basket-offer")).toBeLessThan(
      html.indexOf("data-fo-basket-checkout"),
    );
  });
});

describe("keys (AC-41)", () => {
  it("every new buyer key exists in en, de and pl, unreviewed (en: or delegated), with no em or en dash", () => {
    const keys = Object.entries(
      ledgerMeta("en") as Record<string, { reviewed: boolean }>,
    )
      .map(([key]) => key)
      .filter((key) =>
        /^(?:orderConfirmation\.referral|referral\.savedNote|checkout\.(?:reduction|referral|credit)|account\.credit)\./u.test(
          key,
        ),
      );
    expect(keys.length).toBe(44);
    for (const locale of ["en", "de", "pl"]) {
      const meta = ledgerMeta(locale);
      const messages = loadMessages(locale as LocaleCode, MESSAGE_NAMESPACES);
      for (const key of keys) {
        // en: unreviewed, or approved since by the orchestrator's delegated record (TASK-548);
        // the de and pl drafts stay unreviewed.
        if (locale === "en") {
          expect(unreviewedOrDelegated(meta[key]), `${locale} ${key}`).toBe(
            true,
          );
        } else {
          expect(meta[key]?.reviewed, `${locale} ${key}`).toBe(false);
        }
        const value = key
          .split(".")
          .reduce<unknown>(
            (tree, part) => (tree as Record<string, unknown>)[part],
            messages,
          );
        expect(String(value)).not.toMatch(/[–—]/u);
      }
    }
  });
});
