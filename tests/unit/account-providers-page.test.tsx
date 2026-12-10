/**
 * T-63's unit half and T-74's key half (spec 018 §14 A-founder-2026-10-25a S.1, S.2, S.8, S.9;
 * AC-63, AC-74; TASK-415): the signed-out account page with Google and Apple, its two states,
 * and the account page's `form-action`. The network-log half (zero requests to a provider host
 * before a click) and axe are TASK-424's e2e.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { strictPageCspHeaders } from "../../src/lib/checkout-csp.ts";
import { cspValue } from "../../src/lib/csp.ts";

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
// In the real render React writes the server action's own `action` and hidden id; a plain
// renderer given a function instead adds a client replay script, so the stand-in is a URL.
vi.mock("../../src/app/[locale]/(account)/account/provider-actions.ts", () => ({
  startProviderSignIn: "/server-action-stand-in",
}));

const { SignInView } =
  await import("../../src/app/[locale]/(account)/account/_parts/SignInView.tsx");

type Props = Parameters<typeof SignInView>[0];

async function html(props: Partial<Props> = {}): Promise<string> {
  return renderToStaticMarkup(
    await SignInView({
      locale: "en",
      state: undefined,
      returnTo: undefined,
      ...props,
    }),
  );
}

const BOTH = { google: true, apple: true };

describe("the signed-out page with Google and Apple (AC-63)", () => {
  it("renders, in order, the Google button, the Apple button, the divider and the email form", async () => {
    const page = await html({ providers: BOTH });
    const at = (needle: string) => page.indexOf(needle);
    const google = at(">Continue with Google</span></button>");
    const apple = at(">Continue with Apple</span></button>");
    const divider = at(">or</p>");
    const email = at('name="email"');
    expect(google).toBeGreaterThan(0);
    expect([google < apple, apple < divider, divider < email]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("puts each button in its own POST form carrying the provider, the return and the locale", async () => {
    const page = await html({ providers: BOTH });
    const forms = page.match(/<form[^>]*>.*?<\/form>/gsu) ?? [];
    const providerForms = forms.filter((form) =>
      form.includes('name="provider"'),
    );
    expect(providerForms).toHaveLength(2);
    for (const [form, provider] of providerForms.map(
      (form, index) => [form, ["google", "apple"][index]] as const,
    )) {
      expect(form).toMatch(/method="post"/iu);
      expect(form).toContain(`name="provider" value="${provider ?? ""}"`);
      expect(form).toContain('name="return" value="account"');
      expect(form).toContain('name="locale" value="en"');
      expect(form.match(/<button/gu)).toHaveLength(1);
      expect(form).toContain('type="submit"');
    }
  });

  it("names each button exactly by its visible label: the mark is aria-hidden SVG", async () => {
    const page = await html({ providers: BOTH });
    const buttons =
      page.match(/<button[^>]*data-fo-provider[^>]*>.*?<\/button>/gsu) ?? [];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toMatch(/<svg aria-hidden="true"/u);
      const text = button
        .replace(/<svg.*?<\/svg>/gsu, "")
        .replace(/<[^>]+>/gu, "");
      expect(["Continue with Google", "Continue with Apple"]).toContain(text);
    }
  });

  it("loads nothing from Google or Apple: no script, no iframe, no provider URL", async () => {
    const page = await html({ providers: BOTH });
    expect(page).not.toMatch(/<script|<iframe|<img/iu);
    expect(page).not.toMatch(/google\.com|apple\.com|gstatic|googleapis/iu);
  });

  it("renders one provider alone when the other is off, and none with both off: the page is C.13's", async () => {
    const google = await html({ providers: { google: true, apple: false } });
    expect(google).toContain("Continue with Google");
    expect(google).not.toContain("Continue with Apple");
    expect(google).toContain(">or</p>");
    const apple = await html({ providers: { google: false, apple: true } });
    expect(apple).not.toContain("Continue with Google");
    expect(apple).toContain("Continue with Apple");
    const none = await html({ providers: { google: false, apple: false } });
    expect(none).toBe(await html());
    expect(none).not.toContain("Continue with");
    expect(none).not.toContain(">or</p>");
  });

  it("carries return=checkout when the sign-in started at checkout", async () => {
    const page = await html({ providers: BOTH, returnTo: "/en/checkout" });
    expect(page.match(/name="return" value="checkout"/gu)).toHaveLength(2);
  });
});

describe("the two states (S.1, S.5)", () => {
  it("provider-error: one alert above the buttons, the form still there", async () => {
    const page = await html({ providers: BOTH, state: "provider-error" });
    const alert = page.indexOf(
      'role="alert">We could not sign you in that way. Please try again, or use your email.</p>',
    );
    expect(alert).toBeGreaterThan(0);
    expect(alert).toBeLessThan(page.indexOf("Continue with Google"));
    expect(page).toContain('name="email"');
  });

  it("confirm-email: the inbox sentence, no form, and Back to your order only from checkout", async () => {
    const fromAccount = await html({ providers: BOTH, state: "confirm-email" });
    expect(fromAccount).toContain(
      "Check your inbox. To finish signing in, open the link we have sent to that address.",
    );
    expect(fromAccount).not.toContain("<form");
    expect(fromAccount).not.toContain("Back to your order");
    const fromCheckout = await html({
      providers: BOTH,
      state: "confirm-email",
      returnTo: "/en/checkout",
    });
    expect(fromCheckout).toContain('href="/en/checkout"');
    expect(fromCheckout).toContain(">Back to your order</a>");
  });

  it("uses each provider's own wording in German and Polish (S.9)", async () => {
    const de = await html({ locale: "de", providers: BOTH });
    expect(de).toContain(">Weiter mit Google<");
    expect(de).toContain(">Mit Apple fortfahren<");
    const pl = await html({ locale: "pl", providers: BOTH });
    expect(pl).toContain(">Kontynuuj z Google<");
    expect(pl).toContain(">Kontynuuj z Apple<");
  });
});

describe("form-action (AC-63)", () => {
  const formAction = (policy: string) =>
    /form-action ([^;]+);/u.exec(policy)?.[1];
  const nonce = () => "AAAAAAAAAAAAAAAAAAAAAA==";

  it("is exactly 'self' and the two provider origins on /{locale}/account", () => {
    for (const path of ["/en/account", "/pl/account"]) {
      const headers = strictPageCspHeaders(
        path,
        { APP_ENV: "production" },
        nonce,
      );
      expect(headers?.map(({ value }) => formAction(value))).toEqual(
        headers?.map(
          () => "'self' https://accounts.google.com https://appleid.apple.com",
        ),
      );
      expect(headers?.length).toBeGreaterThan(0);
    }
  });

  it("is exactly 'self' on the admin, the florist pages and the account's sub-pages (TASK-591)", () => {
    for (const path of ["/admin", "/vendor", "/en/account/details"]) {
      const headers = strictPageCspHeaders(
        path,
        { APP_ENV: "production" },
        nonce,
      );
      expect([path, headers?.map(({ value }) => formAction(value))]).toEqual([
        path,
        ["'self'", "'self'"],
      ]);
    }
  });

  it("is unchanged ('self') on the public pages and checkout, which keep their own policy", () => {
    for (const path of ["/en", "/en/poland/flowers", "/en/checkout"]) {
      expect([
        path,
        strictPageCspHeaders(path, { APP_ENV: "production" }, nonce),
      ]).toEqual([path, null]);
    }
    expect(formAction(cspValue("production"))).toBe("'self'");
  });
});
