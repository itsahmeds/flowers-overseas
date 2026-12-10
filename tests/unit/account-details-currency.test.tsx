/**
 * SITE-2 (TASK-588; spec 018 §14 C.7.2, AC-53; spec 008 §13 Q9): the account's "Currency"
 * preference changed nothing. Saving it set `fo_currency`, and no page, island, checkout step or
 * email reads that cookie: spec 008 deferred the repaint island that would, and the site has no
 * currency switcher. Until a reader ships, the control is gone from the form (no dead setting), the
 * stored `customer.preferred_currency` rides through a save unchanged, and a save expires any
 * `fo_currency` an earlier save left rather than writing one.
 *
 * The form is rendered as the page renders it; the action runs over a mocked session, a recorded
 * cookie jar and a recorded `saveDetails`.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const CUSTOMER = "6f1e2d3c-4b5a-4968-8776-655443322110";

const data = vi.hoisted(() => ({
  set: [] as { name: string; value: string; maxAge: unknown }[],
  saved: [] as unknown[],
}));

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      set: (name: string, value: string, options: { maxAge?: number }) => {
        data.set.push({ name, value, maxAge: options.maxAge });
      },
    }),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock("@/lib/auth/buyer", () => ({
  buyerAuth: {},
  getBuyerContext: () =>
    Promise.resolve({ customerId: CUSTOMER, userId: CUSTOMER }),
  signInHref: () => "/en/sign-in",
}));
vi.mock("@/modules/customers", () => ({
  saveDetails: (_run: unknown, _id: string, input: unknown) => {
    data.saved.push(input);
    return Promise.resolve(true);
  },
}));
vi.mock(
  "../../src/app/[locale]/(account)/account/_parts/account-request.ts",
  () => ({
    accountLocale: (code: string) => code,
    accountOpen: () => Promise.resolve(true),
    asCustomerAccount: () => () => Promise.resolve([]),
    detailsPath: (locale: string) => `/${locale}/account/details`,
  }),
);

const { saveDetailsAction } =
  await import("../../src/app/[locale]/(account)/account/details/actions.ts");
const { DetailsForm } =
  await import("../../src/app/[locale]/(account)/account/details/DetailsForm.tsx");

const IDLE = { status: "idle", attempt: 0, values: null, errors: [] } as const;

const LABELS = {
  email: "Email",
  emailNote: "Note",
  name: "Name",
  phone: "Phone",
  optional: "optional",
  country: "Country",
  language: "Language",
  save: "Save",
  saved: "Saved.",
  summaryTitle: "Check",
};

function posted(currency: string): FormData {
  const form = new FormData();
  form.set("buyerName", "Anna Example");
  form.set("buyerPhone", "");
  form.set("residenceCountry", "GB");
  form.set("preferredLocale", "en-gb");
  form.set("preferredCurrency", currency);
  return form;
}

function rendered(currency: string): string {
  return renderToStaticMarkup(
    <DetailsForm
      action={() => Promise.resolve(IDLE)}
      countries={[{ value: "GB", label: "United Kingdom" }]}
      defaults={{
        buyerName: "Anna Example",
        buyerPhone: "",
        residenceCountry: "GB",
        preferredLocale: "en-gb",
        preferredCurrency: currency,
      }}
      email="anna@example.test"
      labels={LABELS}
      languages={[{ value: "en-gb", label: "English (UK)" }]}
    />,
  );
}

beforeEach(() => {
  data.set.length = 0;
  data.saved.length = 0;
});

describe("the account form offers no currency it cannot honour (SITE-2)", () => {
  it("renders no currency control, and carries the stored preference in a hidden field", () => {
    const page = rendered("PLN");
    expect(page).not.toMatch(/<select[^>]*name="preferredCurrency"/u);
    expect(page.match(/<input[^>]*name="preferredCurrency"[^>]*>/gu)).toEqual([
      '<input type="hidden" name="preferredCurrency" value="PLN"/>',
    ]);
  });

  it("a buyer with no stored preference posts none", () => {
    expect(rendered("")).toContain(
      '<input type="hidden" name="preferredCurrency" value=""/>',
    );
  });
});

describe("saving the details writes no `fo_currency` (SITE-2)", () => {
  it("saves the stored currency unchanged and expires the cookie instead of setting it", async () => {
    const answer = await saveDetailsAction("en-gb", IDLE, posted("PLN"));
    expect(answer.status).toBe("saved");
    expect(data.saved).toEqual([
      expect.objectContaining({ preferredCurrency: "PLN" }),
    ]);
    expect(data.set).toEqual([{ name: "fo_currency", value: "", maxAge: 0 }]);
  });

  it("with no preference, the cookie an earlier save left is expired too", async () => {
    await saveDetailsAction("en-gb", IDLE, posted(""));
    expect(data.saved).toEqual([
      expect.objectContaining({ preferredCurrency: null }),
    ]);
    expect(data.set).toEqual([{ name: "fo_currency", value: "", maxAge: 0 }]);
  });

  it("a refused form writes no cookie at all", async () => {
    const form = posted("PLN");
    form.set("buyerName", " ");
    const answer = await saveDetailsAction("en-gb", IDLE, form);
    expect(answer.status).toBe("invalid");
    expect(data.saved).toEqual([]);
    expect(data.set).toEqual([]);
  });
});
