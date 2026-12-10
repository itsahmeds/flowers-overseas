/**
 * T-91 and T-92's unit half (spec 004 §14 A-founder-2026-10-24a item 3, AC-85, AC-86; TASK-395):
 * the not-live page as the server renders it, the waitlist form's refusals, the consent hash, the
 * confirm and stop links, the per-address limit, the confirmation email, and the not-live target a
 * post must name. The rows and sweeps are `tests/integration/waitlist.test.ts`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COUNTRIES } from "../../src/config/countries";
import {
  ChooserPage,
  type ShopData,
  type WaitlistState,
  WaitlistStateSchema,
  chooserPageView,
  notLiveTarget,
  parseChooserNext,
  waitlistPageHref,
} from "../../src/modules/catalog";
import {
  consentTextHash,
  joinWaitlist,
  openWaitlistLink,
  parseWaitlistForm,
  waitlistLinkToken,
} from "../../src/modules/customers";
import { loadMessages } from "../../src/modules/i18n";
import { renderWaitlistConfirmEmail } from "../../src/modules/notifications/emails";
import { UNIDENTIFIED, addressLimiter } from "../../src/modules/search";

const SECRET = { secret: "s".repeat(32) };
const NOW = new Date("2030-06-01T12:00:00.000Z");
const ID = "6f1c3f0e-2b7a-4d7e-9a51-0c6a8f2f4b11";

/** Today's shop set minus Spain: Spain is a registry country with no shop root. */
const WITHOUT_SPAIN: ShopData = {
  countries: () => COUNTRIES,
  orderingOpen: () => false,
  shopRootExists: (iso2) => Promise.resolve(iso2 !== "ES"),
  products: () => Promise.resolve([]),
  demoSaleable: () => Promise.resolve(true),
  liveSaleable: () => Promise.resolve(true),
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function render(
  waitlist: WaitlistState | undefined,
  privacyHref: string | null = "/en/privacy",
): Promise<string> {
  const view = await chooserPageView(
    "en",
    parseChooserNext("en", "product/vistula-red"),
    { kind: "notLive", iso2: "ES", waitlist },
    { remembered: undefined, chips: 6, data: WITHOUT_SPAIN },
  );
  return (
    renderToStaticMarkup(
      <NextIntlClientProvider
        locale="en"
        messages={loadMessages("en", [
          "home",
          "shop",
          "destinationsHub",
          "destination",
          "waitlist",
          "footer",
        ])}
        timeZone="UTC"
      >
        <ChooserPage view={view} privacyHref={privacyHref ?? undefined} />
      </NextIntlClientProvider>,
    ).split("<script")[0] ?? ""
  );
}

describe("the not-live page (AC-85)", () => {
  it("leads with the line as the one h1, then the waitlist, then the chooser's form again", async () => {
    const html = await render(undefined);
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/u)?.[1]).toBe(
      "We don&#x27;t deliver to Spain yet.",
    );
    expect(html.match(/<h1/gu)).toHaveLength(1);
    expect(html.indexOf("data-fo-waitlist=")).toBeLessThan(
      html.indexOf("data-fo-hub-picker"),
    );
    expect(html).toContain(
      'action="/api/choose/en/product/vistula-red" method="get"',
    );
    expect(html).toContain(
      'action="/api/waitlist/en/join/product/vistula-red" method="post"',
    );
    expect(html.match(/<h2[^>]*>([^<]*)<\/h2>/u)?.[1]).toBe(
      "Where should the flowers go?",
    );
  });

  it("holds no product card, no amount and no grouped country list", async () => {
    const html = await render(undefined);
    expect(html).not.toMatch(/data-fo-card|data-fo-price|data-fo-choose-all/u);
    expect(html).not.toMatch(/[€£$]|\bPLN\b|\bEUR\b/u);
  });
});

describe("the waitlist form (AC-86)", () => {
  it("is one email field and one unticked box with the consent text and the privacy link", async () => {
    const html = await render(undefined);
    const box = html.match(/<input[^>]*type="checkbox"[^>]*>/gu) ?? [];
    expect(box).toHaveLength(1);
    expect(box[0]).toContain('name="consent"');
    expect(box[0]).not.toMatch(/\schecked(?=[\s=/>])/u);
    expect(html).toContain(
      "Email me once when you start delivering to Spain. You can unsubscribe at any time.",
    );
    expect(html).toMatch(
      /<a class="link-inline" href="\/en\/privacy">Privacy<\/a>/u,
    );
    const named = [...html.matchAll(/<input[^>]*name="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    expect(named.filter((name) => name !== "to")).toEqual([
      "country",
      "email",
      "consent",
    ]);
    expect(html).toContain('<input type="hidden" name="country" value="es"/>');
  });

  it("draws no form while the privacy notice is unpublished", async () => {
    const html = await render(undefined, null);
    expect(html).not.toContain("data-fo-waitlist=");
    expect(html).toContain("We don&#x27;t deliver to Spain yet.");
  });

  it("refused without the tick: the labelled error, the box marked and focused", async () => {
    const html = await render("consent");
    expect(html).toContain(
      '<div role="alert" id="wl-error" class="rounded-field border-danger bg-blush text-ink grid gap-[6px] border-s-[4px] border-solid px-[16px] py-[14px] text-sm" data-fo-waitlist-error="consent"><b>Please tick the box so we may email you.</b></div>',
    );
    const box = html.match(/<input[^>]*type="checkbox"[^>]*>/u)?.[0] ?? "";
    expect(box).toContain('aria-invalid="true"');
    expect(box).toContain('aria-describedby="wl-error"');
  });

  it("after a submit: the done line and no form", async () => {
    const html = await render("sent");
    expect(html).toContain(
      "<b>Thank you. Please confirm with the link we just emailed you.</b>",
    );
    expect(html).not.toContain("data-fo-waitlist=");
  });

  it("reads the box: refused without the tick, then without an address", () => {
    expect(parseWaitlistForm(form({ email: "a@example.test" }))).toEqual({
      kind: "refused",
      reason: "consent",
    });
    expect(
      parseWaitlistForm(form({ email: "a@example.test", consent: "on" })),
    ).toEqual({ kind: "refused", reason: "consent" });
    expect(parseWaitlistForm(form({ consent: "yes", email: "nope" }))).toEqual({
      kind: "refused",
      reason: "email",
    });
    expect(
      parseWaitlistForm(form({ consent: "yes", email: " Anna@Example.TEST " })),
    ).toEqual({ kind: "entry", email: "anna@example.test" });
    expect(parseWaitlistForm(null)).toEqual({
      kind: "refused",
      reason: "consent",
    });
  });

  it("hashes the consent sentence as shown", () => {
    const sentence =
      "Email me once when you start delivering to Spain. You can unsubscribe at any time.";
    expect(consentTextHash(sentence)).toBe(
      createHash("sha256").update(sentence).digest("hex"),
    );
  });

  it("joins: one row, one email whose tokens open as that row; a confirmed row gets none", async () => {
    const sent: { email: string; confirm: string; stop: string }[] = [];
    const deps = (confirmed: boolean) => ({
      system: <T,>(fn: (db: never) => Promise<T>) =>
        fn({
          execute: () => Promise.resolve([{ id: ID, confirmed }]),
        } as never),
      now: NOW,
      send: (email: string, tokens: { confirm: string; stop: string }) => {
        sent.push({ email, ...tokens });
        return Promise.resolve();
      },
    });
    const input = {
      email: "anna@example.test",
      iso2: "ES",
      locale: "en",
      consentText: "x",
    };
    expect(await joinWaitlist(input, deps(false))).toBe(ID);
    expect(sent).toHaveLength(1);
    expect(openWaitlistLink(sent[0]?.confirm ?? null, "confirm")).toBe(ID);
    expect(openWaitlistLink(sent[0]?.stop ?? null, "stop")).toBe(ID);
    await joinWaitlist(input, deps(true));
    expect(sent).toHaveLength(1);
  });
});

describe("the confirm and stop links (AC-86)", () => {
  it("open as their own act only, carry no address, and the confirm link ends after 7 days", () => {
    const confirm = waitlistLinkToken(ID, "confirm", NOW, SECRET);
    const stop = waitlistLinkToken(ID, "stop", NOW, SECRET);
    expect(openWaitlistLink(confirm, "confirm", SECRET)).toBe(ID);
    expect(openWaitlistLink(confirm, "stop", SECRET)).toBeNull();
    expect(openWaitlistLink(stop, "stop", SECRET)).toBe(ID);
    expect(
      Buffer.from(confirm.split(".")[0] ?? "", "base64url").toString(),
    ).not.toContain("@");
    const at = (ms: number) => ({ ...SECRET, now: () => new Date(ms) });
    const end = NOW.getTime() + 7 * 86_400_000;
    expect(openWaitlistLink(confirm, "confirm", at(end - 1))).toBe(ID);
    expect(openWaitlistLink(confirm, "confirm", at(end))).toBeNull();
    expect(openWaitlistLink(stop, "stop", at(end + 365 * 86_400_000))).toBe(ID);
    expect(openWaitlistLink(`${confirm}x`, "confirm", SECRET)).toBeNull();
  });

  it("the confirmation email links the token, never the address", () => {
    const email = renderWaitlistConfirmEmail({
      locale: "en",
      country: "Spain",
      confirmLink:
        "https://flowersoverseas.com/api/waitlist/en/confirm?t=abc.def",
      stopLink: "https://flowersoverseas.com/api/waitlist/en/stop?t=ghi.jkl",
    });
    expect(email.subject).toBe("Please confirm your email address");
    expect(email.text).toContain(
      "You asked us to email you once when we start delivering to Spain. Please confirm that this address is yours.",
    );
    expect(email.html).toContain(
      'href="https://flowersoverseas.com/api/waitlist/en/confirm?t=abc.def"',
    );
    expect(email.text).toContain(
      "Unsubscribe: https://flowersoverseas.com/api/waitlist/en/stop?t=ghi.jkl",
    );
    for (const href of email.html.matchAll(/href="([^"]+)"/gu)) {
      expect(href[1]).not.toMatch(/%40|@(?!.*\.\w+\/)/u);
    }
  });
});

describe("the per-address limit (AC-86: spec 045 §2.8's shape)", () => {
  it("refuses the eleventh submit from one address in a minute, not another address, and opens again", () => {
    let now = 0;
    const limiter = addressLimiter(10, () => now, Buffer.alloc(32, 1));
    const results = Array.from({ length: 11 }, () =>
      limiter.admit("203.0.113.9"),
    );
    expect(results.filter(Boolean)).toHaveLength(10);
    expect(results[10]).toBe(false);
    expect(limiter.admit("203.0.113.10")).toBe(true);
    expect(limiter.admit(null)).toBe(true);
    now = 60_000;
    expect(limiter.admit("203.0.113.9")).toBe(true);
  });

  it("with no CF-Connecting-IP every post shares one bucket of 2 a minute (TASK-587, SEC-3)", () => {
    let now = 0;
    const limiter = addressLimiter(10, () => now, Buffer.alloc(32, 1));
    const results = Array.from({ length: 3 }, () =>
      limiter.admit(UNIDENTIFIED),
    );
    expect(results).toEqual([true, true, false]);
    expect(limiter.admit("203.0.113.9")).toBe(true);
    now = 60_000;
    expect(limiter.admit(UNIDENTIFIED)).toBe(true);
  });

  it("the join route keys its limit through visitorKey() with the deployment environment", () => {
    const source = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "..",
        "src/app/api/waitlist/[locale]/join/[[...rest]]/route.ts",
      ),
      "utf8",
    );
    expect(source).toContain(
      "limiter.admit(visitorKey(request.headers, environment))",
    );
    expect(source).toContain(
      "const environment = appEnvironment(process.env);",
    );
    expect(source).not.toContain("clientAddress");
  });
});

describe("what a post must name, and where it lands", () => {
  it("a not-live registry country only; a shop country or a bad value is none", async () => {
    expect(
      await notLiveTarget(
        "en",
        ["product", "vistula-red"],
        "es",
        WITHOUT_SPAIN,
      ),
    ).toEqual({
      iso2: "ES",
      next: { locale: "en", kind: "product", sku: "FO-BQ-002" },
    });
    expect(await notLiveTarget("en", [], "pl", WITHOUT_SPAIN)).toBeNull();
    expect(await notLiveTarget("en", [], "Spain", WITHOUT_SPAIN)).toBeNull();
    expect(await notLiveTarget("en", [], "", WITHOUT_SPAIN)).toBeNull();
  });

  it("lands on the not-live page with the state and no address", () => {
    expect(
      waitlistPageHref(
        parseChooserNext("en", "product/vistula-red"),
        "ES",
        "sent",
      ),
    ).toBe("/en/choose-country/product/vistula-red?to=es&waitlist=sent");
    expect(WaitlistStateSchema.parse({ waitlist: "confirmed" })).toBe(
      "confirmed",
    );
    expect(WaitlistStateSchema.parse({ waitlist: "a@b.c" })).toBeUndefined();
  });
});
