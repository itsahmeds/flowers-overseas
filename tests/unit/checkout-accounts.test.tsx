/**
 * Accounts at checkout, unit layer (spec 010 §14 A-founder-2026-10-22b, AC-80 to AC-86 render,
 * source-scan and key halves; §14 A-founder-2026-10-25a item 3, AC-106, AC-107, AC-12 as amended;
 * spec 018 S.2; T-80 to T-86, T-106, T-107 unit halves; TASK-419, TASK-420).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { relayMatches } from "../../src/config/honesty.ts";
import {
  CSP_REPORT_ONLY_HEADER,
  PROVIDER_FORM_ACTION_SOURCES,
} from "../../src/lib/csp.ts";
import { checkoutCspHeaders } from "../../src/lib/checkout-csp.ts";
import {
  type CheckoutAccess,
  type StepScreen,
  accountScreen,
  savedRecipientValues,
  signedInFor,
} from "../../src/modules/checkout";
import type { SavedRecipient } from "../../src/modules/customers";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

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

const {
  DetailsAccountRow,
  SaveRecipientBox,
  SavedRecipientList,
  checkoutSignInHref,
} =
  await import("../../src/app/[locale]/(checkout)/_views/AccountTouchpoints.tsx");

const ROOT = new URL("../../", import.meta.url);

const T0 = new Date("2026-10-01T09:00:00.000Z");
const saved = (
  id: string,
  countryIso2: string,
  fullName: string,
  city: string,
  lines: string[],
  postalCode: string | null,
): SavedRecipient => ({
  id,
  fullName,
  phoneE164: "+48512345678",
  lines,
  postalCode,
  city,
  countryIso2,
  lastUsedAt: T0,
});
const PL_1 = saved(
  "00000000-0000-4000-8000-000000000001",
  "PL",
  "Maria",
  "Warszawa",
  ["ul. Długa 1"],
  "00-001",
);
const DE_1 = saved(
  "00000000-0000-4000-8000-000000000002",
  "DE",
  "Erika",
  "Berlin",
  ["Kastanienallee 12", "c/o Muster"],
  "10115",
);
const PL_2 = saved(
  "00000000-0000-4000-8000-000000000003",
  "PL",
  "Jan",
  "Kraków",
  ["ul. Krótka 2"],
  "30-001",
);

const PROFILE = {
  email: "anna@example.com",
  name: "Anna",
  phoneE164: null,
  countryIso2: "GB",
  savedRecipients: [PL_1, DE_1, PL_2],
};
const CUSTOMER = "00000000-0000-4000-8000-00000000c001";
const SIGNED_IN: CheckoutAccess = {
  open: true,
  recipients: true,
  providers: [],
  customerId: CUSTOMER,
  profile: PROFILE,
};
const GUEST: CheckoutAccess = {
  open: true,
  recipients: true,
  providers: ["google", "apple"],
  customerId: null,
  profile: null,
};
const PL_LINE = { position: 1, countryIso: "PL" as const };
const draft = (
  mode: "demo" | "test" | "live",
  lines: { position: number; recipient: unknown }[] = [
    { position: 1, recipient: null },
  ],
) =>
  ({ mode, buyer: null, lines }) as unknown as Parameters<
    typeof accountScreen
  >[1];

/* ------------------------------------------------------------------------------------------- */
/* signedInFor, accountScreen (items 1, 3, 4, 6, 7)                                             */
/* ------------------------------------------------------------------------------------------- */

describe("signedInFor (item 1)", () => {
  it("counts a session only in test and live with account on", async () => {
    expect(signedInFor(SIGNED_IN, "test")?.customerId).toBe(CUSTOMER);
    expect(signedInFor(SIGNED_IN, "live")?.customerId).toBe(CUSTOMER);
    expect(signedInFor(SIGNED_IN, "demo")).toBeNull();
    expect(signedInFor({ ...SIGNED_IN, open: false }, "test")).toBeNull();
    expect(signedInFor(GUEST, "test")).toBeNull();
    expect(signedInFor(undefined, "test")).toBeNull();
  });
});

describe("accountScreen (AC-80, AC-81, AC-83, AC-84, AC-107)", () => {
  it("a guest's step 3: the row with the providers on offer; none in demo or with account off", async () => {
    expect(
      accountScreen(GUEST, draft("test"), "details", PL_LINE)?.details,
    ).toEqual({
      kind: "guest",
      providers: ["google", "apple"],
    });
    expect(
      accountScreen(
        { ...GUEST, providers: ["google"] },
        draft("live"),
        "details",
        PL_LINE,
      )?.details,
    ).toEqual({ kind: "guest", providers: ["google"] });
    expect(accountScreen(GUEST, draft("demo"), "details", PL_LINE)).toBeNull();
    expect(
      accountScreen(
        { ...GUEST, open: false },
        draft("test"),
        "details",
        PL_LINE,
      ),
    ).toBeNull();
    for (const step of ["recipient", "card", "review"]) {
      expect(
        accountScreen(GUEST, draft("test"), step, PL_LINE)?.details ?? null,
        step,
      ).toBeNull();
    }
  });

  it("a signed-in step 3: the account's email and no provider; the prefill until the buyer is saved", async () => {
    const screen = accountScreen(SIGNED_IN, draft("test"), "details", PL_LINE);
    expect(screen?.details).toEqual({
      kind: "signedIn",
      email: "anna@example.com",
    });
    expect(screen?.prefill).toEqual({
      buyerName: "Anna",
      buyerPhone: "",
      residenceCountry: "GB",
    });
    const savedBuyer = {
      ...draft("test"),
      buyer: { email: "x" },
    } as Parameters<typeof accountScreen>[1];
    expect(
      accountScreen(SIGNED_IN, savedBuyer, "details", PL_LINE)?.prefill,
    ).toBeNull();
  });

  it("step 1 lists only the line country's saved recipients, in the profile's order", async () => {
    const screen = accountScreen(
      SIGNED_IN,
      draft("test"),
      "recipient",
      PL_LINE,
    );
    expect(screen?.savedRecipients.map((entry) => entry.id)).toEqual([
      PL_1.id,
      PL_2.id,
    ]);
    const de = accountScreen(SIGNED_IN, draft("test"), "recipient", {
      position: 1,
      countryIso: "DE",
    });
    expect(de?.savedRecipients.map((entry) => entry.id)).toEqual([DE_1.id]);
    const fr = accountScreen(SIGNED_IN, draft("test"), "recipient", {
      position: 1,
      countryIso: "FR",
    });
    expect(fr?.savedRecipients).toEqual([]);
    expect(
      accountScreen(SIGNED_IN, draft("demo"), "recipient", PL_LINE),
    ).toBeNull();
    expect(
      accountScreen(GUEST, draft("test"), "recipient", PL_LINE),
    ).toBeNull();
    expect(
      accountScreen(
        { ...SIGNED_IN, recipients: false },
        draft("test"),
        "recipient",
        PL_LINE,
      ),
    ).toBeNull();
  });

  it("the save box: offered under the limit, absent for a recipient from a saved one and at 20 with other ticks", async () => {
    expect(
      accountScreen(SIGNED_IN, draft("test"), "recipient", PL_LINE)?.saveBox,
    ).toBe(true);
    const fromSaved = draft("test", [
      { position: 1, recipient: { fromSaved: true } },
    ]);
    expect(
      accountScreen(SIGNED_IN, fromSaved, "recipient", PL_LINE)?.saveBox,
    ).toBe(false);
    const nineteen = {
      ...SIGNED_IN,
      profile: {
        ...PROFILE,
        savedRecipients: Array.from({ length: 19 }, () => PL_1),
      },
    };
    expect(
      accountScreen(nineteen, draft("test"), "recipient", PL_LINE)?.saveBox,
    ).toBe(true);
    const ticked = draft("test", [
      { position: 1, recipient: null },
      { position: 2, recipient: { saveForNextTime: true } },
    ]);
    expect(accountScreen(nineteen, ticked, "recipient", PL_LINE)?.saveBox).toBe(
      false,
    );
  });
});

describe("savedRecipientValues (item 6, AC-83)", () => {
  it("copies exactly name, phone, address lines, postcode and city; place kind and note empty", async () => {
    expect(
      savedRecipientValues(PL_1, [
        "fullName",
        "street",
        "postcode",
        "city",
        "phone",
      ]),
    ).toEqual({
      fullName: "Maria",
      phone: "+48512345678",
      street: "ul. Długa 1",
      postcode: "00-001",
      city: "Warszawa",
      placeKind: "",
      deliveryNote: "",
    });
  });

  it("splits a German street line into street and house number, and fills c/o", async () => {
    expect(
      savedRecipientValues(DE_1, [
        "fullName",
        "street",
        "houseNumber",
        "careOf",
        "postcode",
        "city",
        "phone",
      ]),
    ).toMatchObject({
      street: "Kastanienallee",
      houseNumber: "12",
      careOf: "c/o Muster",
    });
  });
});

/* ------------------------------------------------------------------------------------------- */
/* The drawn elements (AC-12, AC-80, AC-81, AC-83, AC-84, AC-107)                                */
/* ------------------------------------------------------------------------------------------- */

const signOut = vi.fn();
function screen(overrides: Partial<StepScreen>): StepScreen {
  return {
    kind: "step",
    step: "details",
    line: 1,
    mode: "test",
    locale: "en-gb",
    lines: [],
    ...overrides,
  } as unknown as StepScreen;
}
async function row(
  account: StepScreen["account"],
  step: StepScreen["step"] = "details",
): Promise<string> {
  const element = await DetailsAccountRow({
    screen: screen(account === undefined ? { step } : { step, account }),
    signOut,
  });
  return element === null ? "" : renderToStaticMarkup(element);
}
const guestRow = (providers: ("google" | "apple")[]) =>
  row({
    details: { kind: "guest", providers },
    savedRecipients: [],
    saveBox: false,
    prefill: null,
  });

describe("step 3's account row (AC-80, AC-107)", () => {
  it("both providers: two secondary buttons, each in its own post form with return=checkout, then the one link", async () => {
    const html = await guestRow(["google", "apple"]);
    expect(html.match(/<form/gu)).toHaveLength(2);
    expect(
      html.match(/<input type="hidden" name="return" value="checkout"\/>/gu),
    ).toHaveLength(2);
    expect(html).toContain(
      '<input type="hidden" name="provider" value="google"/>',
    );
    expect(html).toContain(
      '<input type="hidden" name="provider" value="apple"/>',
    );
    expect(html).toContain(">Continue with Google<");
    expect(html).toContain(">Continue with Apple<");
    expect(html.match(/min-h-\(--control-sm\)/gu)).toHaveLength(2);
    expect(html.match(/<a /gu)).toHaveLength(1);
    expect(html).toContain('href="/en-gb/account?return=checkout"');
    expect(html).toContain(">Have an account? Sign in</a>");
    expect(html.indexOf('data-fo-provider="apple"')).toBeLessThan(
      html.indexOf("data-fo-account-sign-in"),
    );
    expect(html).not.toMatch(/<dialog|type="password"|type="email"/u);
  });

  it("one provider off: only the other's button; none on offer: the link alone", async () => {
    const apple = await guestRow(["apple"]);
    expect(apple).not.toContain('value="google"');
    expect(apple.match(/<form/gu)).toHaveLength(1);
    const none = await guestRow([]);
    expect(none).not.toContain("<form");
    expect(none).toContain('href="/en-gb/account?return=checkout"');
  });

  it("signed in: the account's email as text in <bdi>, no email input, and 'Not you? Sign out' posting the locale only", async () => {
    const html = await row({
      details: { kind: "signedIn", email: "anna@example.com" },
      savedRecipients: [],
      saveBox: false,
      prefill: null,
    });
    expect(html).toContain("<bdi>anna@example.com</bdi>");
    expect(html).not.toContain('<input type="email"');
    expect(html).not.toContain("data-fo-provider");
    expect(html).not.toContain("account?return=checkout");
    expect(html.match(/<input /gu)).toEqual(["<input "]);
    expect(html).toContain(
      '<input type="hidden" name="_locale" value="en-gb"/>',
    );
    expect(html).toContain(">Not you? Sign out</button>");
  });

  it("nothing in demo, with account off, or on another step", async () => {
    expect(await row(null)).toBe("");
    expect(await row(undefined)).toBe("");
    expect(
      await row(
        {
          details: { kind: "guest", providers: ["google"] },
          savedRecipients: [],
          saveBox: false,
          prefill: null,
        },
        "recipient",
      ),
    ).toBe("");
  });

  it("the link carries only return=checkout", async () => {
    expect(checkoutSignInHref("pl")).toBe("/pl/account?return=checkout");
  });
});

describe("a line's step 1 (AC-83, AC-84)", () => {
  const recipientScreen = (saveBox: boolean) =>
    screen({
      step: "recipient",
      account: {
        details: null,
        savedRecipients: [{ id: PL_1.id, fullName: "Maria", city: "Warszawa" }],
        saveBox,
        prefill: null,
      },
    });

  it("each saved recipient is a submit naming its id in the body, labelled 'Use {name}, {city}'", async () => {
    const element = await SavedRecipientList({ screen: recipientScreen(true) });
    const html = element === null ? "" : renderToStaticMarkup(element);
    expect(html).toContain(">Your saved recipients</h2>");
    expect(html).toContain("<bdi>Maria</bdi>, <bdi>Warszawa</bdi>");
    expect(html).toContain(
      `type="submit" value="${PL_1.id}" name="savedRecipientId"`,
    );
    expect(html).toContain('aria-label="Use Maria, Warszawa"');
    expect(html).toContain(">Use</button>");
    expect(html).not.toMatch(/checked|<input/u);
  });

  it("the box: unticked, the exact label and hint, hidden by :has() for the three place kinds", async () => {
    const element = await SaveRecipientBox({
      screen: recipientScreen(true),
      checked: false,
      fromSaved: false,
    });
    const html = element === null ? "" : renderToStaticMarkup(element);
    expect(html).toContain(
      'type="checkbox" name="saveForNextTime" value="on"/>',
    );
    expect(html).not.toContain(' checked=""');
    expect(html).toContain(
      ">Save this recipient&#x27;s name, phone and address for next time.</label>",
    );
    expect(html).toContain(
      "Only if they would be happy for you to. We keep them until you remove them, or for 2 years after you last use them.",
    );
    for (const kind of ["hospital", "funeral_home", "cemetery"]) {
      expect(html).toContain(
        `group-has-[[name=placeKind][value=${kind}]:checked]/co-recipient:hidden`,
      );
    }
    expect(html).not.toContain("value=home]");
  });

  it("no box for a recipient from a saved one, or where the screen offers none", async () => {
    expect(
      await SaveRecipientBox({
        screen: recipientScreen(true),
        checked: false,
        fromSaved: true,
      }),
    ).toBeNull();
    expect(
      await SaveRecipientBox({
        screen: recipientScreen(false),
        checked: false,
        fromSaved: false,
      }),
    ).toBeNull();
  });
});

describe("step 3's letter order (AC-106) and the details form (AC-81)", () => {
  const view = readFileSync(
    new URL("src/app/[locale]/(checkout)/_views/CheckoutView.tsx", ROOT),
    "utf8",
  );
  it("the panel, then the account row, then the details form", async () => {
    const letter = view.slice(view.indexOf('data-fo-details-letter=""'));
    const order = ["{express}", "{accountRow}", "<StepForm"].map((marker) =>
      letter.indexOf(marker),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("a signed-in buyer's details form has no email input", async () => {
    expect(view).toMatch(
      /\{signedIn \? null : \(\s*<TextField\s+autoComplete="email"/u,
    );
  });
});

/* ------------------------------------------------------------------------------------------- */
/* Step 3's form-action (spec 018 S.2, S.5; AC-107)                                              */
/* ------------------------------------------------------------------------------------------- */

const NONCE = "AAAAAAAAAAAAAAAAAAAAAA==";
const STRIPE = {
  STRIPE_SECRET_KEY: "sk_test_x",
  STRIPE_PUBLISHABLE_KEY: "pk_test_x",
};
const GOOGLE = {
  AUTH_GOOGLE_ID: "id.apps.googleusercontent.com",
  AUTH_GOOGLE_SECRET: "secret",
};
const formAction = (source: Record<string, string>): string | undefined =>
  /form-action ([^;]+);/u.exec(
    checkoutCspHeaders("/en-gb/checkout", source, () => NONCE)?.[0]?.value ??
      "",
  )?.[1];

describe("step 3's form-action (AC-107, spec 018 S.2)", () => {
  it("names the two provider origins when a provider is configured", async () => {
    expect(formAction({ ...STRIPE, ...GOOGLE })).toBe(
      ["'self'", ...PROVIDER_FORM_ACTION_SOURCES].join(" "),
    );
    expect(formAction(GOOGLE)).toBe(
      ["'self'", ...PROVIDER_FORM_ACTION_SOURCES].join(" "),
    );
  });
  it("stays 'self' without a provider's configuration, and the policy stays static with neither", async () => {
    expect(formAction(STRIPE)).toBe("'self'");
    expect(checkoutCspHeaders("/en-gb/checkout", {})).toBeNull();
    expect(
      checkoutCspHeaders("/en-gb/checkout", GOOGLE, () => NONCE)?.[0]?.key,
    ).toBe(CSP_REPORT_ONLY_HEADER);
  });
  it("no other path gains a provider origin", async () => {
    expect(
      checkoutCspHeaders("/en-gb/checkout/done", { ...STRIPE, ...GOOGLE }),
    ).toBeNull();
    expect(checkoutCspHeaders("/en-gb/basket", GOOGLE)).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------- */
/* The seams (AC-85) and the keys (AC-86)                                                        */
/* ------------------------------------------------------------------------------------------- */

function files(dir: URL): string[] {
  const out: string[] = [];
  const walk = (path: string) => {
    for (const name of readdirSync(path)) {
      const full = join(path, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/u.test(name)) out.push(full);
    }
  };
  walk(dir.pathname);
  return out;
}

describe("the seams (AC-85)", () => {
  it("nothing under src/modules/checkout reads a session, an auth cookie or an account table", async () => {
    for (const file of files(new URL("src/modules/checkout/", ROOT))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(
        /@\/lib\/auth|buyerSessionToken|getBuyerContext|(FROM|JOIN|INTO|UPDATE)\s+saved_recipient\b|__Secure-fo-buyer|checkout-profile/u,
      );
    }
  });

  it("under (checkout), only the account source, the sign-out and the confirmation's nudge touch the buyer surface", async () => {
    const touching = files(new URL("src/app/[locale]/(checkout)/", ROOT))
      .filter((file) =>
        /@\/lib\/auth|checkout-profile|saveRecipientFromOrder/u.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => file.slice(file.indexOf("(checkout)")));
    expect(touching.sort()).toEqual([
      "(checkout)/checkout/account-source.ts",
      "(checkout)/checkout/actions.ts",
      // Spec 018 AC-36's "the confirmation's nudge" read path (§14 C.6; TASK-555).
      "(checkout)/checkout/done/account-nudge-sources.ts",
    ]);
    const actions = readFileSync(
      new URL("src/app/[locale]/(checkout)/checkout/actions.ts", ROOT),
      "utf8",
    );
    expect(actions.match(/buyerAuth\.\w+/gu)).toEqual([
      "buyerAuth.signOut",
      "buyerAuth.cookies",
    ]);
  });
});

const NEW_KEYS = [
  "checkout.account.signIn",
  "checkout.account.notYou",
  "checkout.recipient.savedHeading",
  "checkout.recipient.use",
  "checkout.recipient.useLabel",
  "checkout.recipient.saveForNextTime",
] as const;
const EN = {
  "checkout.account.signIn": "Have an account? Sign in",
  "checkout.account.notYou": "Not you? Sign out",
  "checkout.recipient.savedHeading": "Your saved recipients",
  "checkout.recipient.use": "Use",
  "checkout.recipient.useLabel": "Use {name}, {city}",
  "checkout.recipient.saveForNextTime":
    "Save this recipient's name, phone and address for next time.",
} as const;

describe("the six keys (AC-86)", () => {
  const read = (path: string): Record<string, unknown> =>
    JSON.parse(readFileSync(new URL(path, ROOT), "utf8")) as Record<
      string,
      unknown
    >;
  const at = (messages: Record<string, unknown>, key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        messages,
      );

  it("en carries the spec's exact text", async () => {
    const en = read("messages/en.json");
    for (const key of NEW_KEYS) expect(at(en, key), key).toBe(EN[key]);
  });

  it("de and pl carry drafts; no dash, no relay word, no review field in any locale", async () => {
    for (const locale of ["en", "de", "pl"]) {
      const messages = read(`messages/${locale}.json`);
      const meta = read(`messages/${locale}.meta.json`);
      for (const key of NEW_KEYS) {
        const text = at(messages, key);
        expect(typeof text, `${locale} ${key}`).toBe("string");
        expect(text as string).not.toMatch(/[–—]/u);
        expect(
          relayMatches(text as string, locale),
          `${locale} ${key}`,
        ).toEqual([]);
        const record = meta[key] as Record<string, unknown>;
        expect(Object.keys(record).sort(), `${locale} ${key}`).toEqual([
          "source",
          "sourceHash",
        ]);
      }
    }
  });
});
