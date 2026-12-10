/**
 * SEC-4 (TASK-590; spec 004 §14 A-founder-2026-10-24a item 3, Q-24j, AC-86): the waitlist email's
 * confirm and stop links write nothing on a `GET`, so a mail scanner's or a chat app's preview
 * cannot confirm a signup for the recipient or stop a real one.
 *
 *  1. `GET /api/waitlist/{locale}/{act}?t=…` answers one `303` to `/{locale}/waitlist/{act}?t=…`
 *     and opens no database session.
 *  2. That page renders one button whose form `POST`s the token back to the same API address; it
 *     writes nothing either. A page without a token lands on the chooser.
 *  3. The `POST` is the only write: refused cross-site (`Origin` on another host, or
 *     `Sec-Fetch-Site: cross-site`); a same-origin post or one with no `Origin` (the core's
 *     `sameOrigin` rule) confirms or stops the row and lands on the not-live page as before.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import { parseChooserNext, waitlistPageHref } from "../../src/modules/catalog";
import { waitlistLinkToken } from "../../src/modules/customers";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

const SECRET = "s".repeat(32);
vi.stubEnv("SIGNED_LINK_SECRET", SECRET);

const ID = "6f1c3f0e-2b7a-4d7e-9a51-0c6a8f2f4b11";
const SITE = "https://flowersoverseas.com";

const data = vi.hoisted(() => ({ writes: [] as string[] }));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (): void => undefined,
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

vi.mock("@/modules/customers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/customers")>();
  const place = (act: string) => (_db: unknown, id: string) => {
    data.writes.push(`${act}:${id}`);
    return Promise.resolve({ iso2: "ES", locale: "en" });
  };
  return {
    ...actual,
    systemAccountRunner:
      (label: string) =>
      <T,>(fn: (db: never) => Promise<T>) => {
        data.writes.push(`session:${label}`);
        return fn({} as never);
      },
    confirmWaitlistSignup: place("confirm"),
    stopWaitlistSignup: place("stop"),
  };
});

const route =
  await import("../../src/app/api/waitlist/[locale]/[act]/route.ts");
const { default: LinkPage } =
  await import("../../src/app/[locale]/waitlist/[act]/page.tsx");

const token = (act: "confirm" | "stop") =>
  waitlistLinkToken(ID, act, new Date(), { secret: SECRET });

const paramsOf = (act: string, locale = "en") => ({
  params: Promise.resolve({ locale, act }),
});

function post(
  act: "confirm" | "stop",
  headers: Record<string, string>,
  t = token(act),
): Request {
  const form = new FormData();
  form.set("t", t);
  return new Request(`${SITE}/api/waitlist/en/${act}`, {
    method: "POST",
    body: form,
    headers: { host: "flowersoverseas.com", ...headers },
  });
}

const digestOf = (error: unknown): string =>
  typeof error === "object" && error !== null && "digest" in error
    ? String((error as { digest: unknown }).digest)
    : `not a Next interrupt: ${String(error)}`;

async function page(act: string, t: string | undefined): Promise<string> {
  try {
    return renderToStaticMarkup(
      await LinkPage({
        params: Promise.resolve({ locale: "en", act }),
        searchParams: Promise.resolve(t === undefined ? {} : { t }),
      }),
    );
  } catch (error) {
    return digestOf(error);
  }
}

beforeEach(() => {
  data.writes = [];
});

describe("the emailed link's GET writes nothing (SEC-4)", () => {
  it.each(["confirm", "stop"] as const)(
    "%s: one 303 to the page with the token, and no database session",
    async (act) => {
      const t = token(act);
      const response = await route.GET(
        new Request(`${SITE}/api/waitlist/en/${act}?t=${t}`),
        paramsOf(act),
      );
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        `/en/waitlist/${act}?t=${t}`,
      );
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(data.writes).toEqual([]);
    },
  );

  it("a link without a token lands on the chooser, and an unknown act is 404", async () => {
    const bare = await route.GET(
      new Request(`${SITE}/api/waitlist/en/confirm`),
      paramsOf("confirm"),
    );
    expect(bare.headers.get("location")).toBe("/en/choose-country");
    const unknown = await route.GET(
      new Request(`${SITE}/api/waitlist/en/delete?t=x`),
      paramsOf("delete"),
    );
    expect(unknown.status).toBe(404);
    expect(data.writes).toEqual([]);
  });
});

describe("the link's page: one button that POSTs (SEC-4)", () => {
  it("confirm: the heading and one button posting the token to the API address", async () => {
    const t = token("confirm");
    const html = await page("confirm", t);
    expect(html).toContain(">Please confirm your email address</h1>");
    expect(html).toContain('action="/api/waitlist/en/confirm" method="post"');
    expect(html).toContain(`<input type="hidden" name="t" value="${t}"/>`);
    expect(html).toContain(">Confirm my address</button>");
    expect(data.writes).toEqual([]);
  });

  it("stop: posts to the stop address", async () => {
    const html = await page("stop", token("stop"));
    expect(html).toContain('action="/api/waitlist/en/stop" method="post"');
    expect(html).toContain(">Unsubscribe</button>");
    expect(data.writes).toEqual([]);
  });

  it("stop: its own heading", async () => {
    expect(await page("stop", token("stop"))).toContain(
      ">Unsubscribe from the waitlist</h1>",
    );
  });

  it("without a token, lands on the chooser", async () => {
    expect(await page("confirm", undefined)).toBe(
      "NEXT_REDIRECT;replace;/en/choose-country;307;",
    );
    expect(await page("confirm", "")).toBe(
      "NEXT_REDIRECT;replace;/en/choose-country;307;",
    );
  });

  it("an unknown act is not found", async () => {
    expect(await page("delete", token("confirm"))).toBe(
      "NEXT_HTTP_ERROR_FALLBACK;404",
    );
  });
});

describe("the button's POST is the only write (SEC-4)", () => {
  const confirmed = waitlistPageHref(
    parseChooserNext("en", ""),
    "ES",
    "confirmed",
  );

  it("same origin: confirms the row once and lands on the not-live page", async () => {
    const response = await route.POST(
      post("confirm", { origin: SITE, "sec-fetch-site": "same-origin" }),
      paramsOf("confirm"),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(confirmed);
    expect(data.writes).toEqual(["session:waitlist.confirm", `confirm:${ID}`]);
  });

  it("stop: stops the row and lands on the not-live page with stopped", async () => {
    const response = await route.POST(
      post("stop", { origin: SITE }),
      paramsOf("stop"),
    );
    expect(response.headers.get("location")).toBe(
      waitlistPageHref(parseChooserNext("en", ""), "ES", "stopped"),
    );
    expect(data.writes).toEqual(["session:waitlist.stop", `stop:${ID}`]);
  });

  it("no Origin (the core's sameOrigin rule): still the one write", async () => {
    const response = await route.POST(post("confirm", {}), paramsOf("confirm"));
    expect(response.headers.get("location")).toBe(confirmed);
    expect(data.writes).toEqual(["session:waitlist.confirm", `confirm:${ID}`]);
  });

  it("an Origin on another host (a sibling subdomain) is refused, and nothing is written", async () => {
    const response = await route.POST(
      post("confirm", { origin: "https://staging.flowersoverseas.com" }),
      paramsOf("confirm"),
    );
    expect(response.status).toBe(404);
    expect(data.writes).toEqual([]);
  });

  it("Sec-Fetch-Site: cross-site is refused, and nothing is written", async () => {
    const response = await route.POST(
      post("confirm", { "sec-fetch-site": "cross-site" }),
      paramsOf("confirm"),
    );
    expect(response.status).toBe(404);
    expect(data.writes).toEqual([]);
  });

  it("a forged token or the other act's token lands on the chooser, with no write", async () => {
    for (const t of [`${token("confirm")}x`, token("stop")]) {
      const response = await route.POST(
        post("confirm", { origin: SITE }, t),
        paramsOf("confirm"),
      );
      expect(response.headers.get("location")).toBe("/en/choose-country");
    }
    expect(data.writes).toEqual([]);
  });
});
