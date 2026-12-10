/**
 * `/admin/countries` and `/admin/countries/[iso2]` without a database (spec 012b §2.8, §5.3,
 * AC-25, AC-24's slice A clause, §14 A-orchestrator-2026-10-20a; T-25's screen half; TASK-300).
 * The reads are fixtures, the session a role, and each page is rendered to HTML.
 *
 *  - The fiscal form shows exactly the null inputs (both, only the supply model, none), and never
 *    another operations input: the operations and corridor flags are text only.
 *  - Go live only on a demo country whose check is clear, with the typed-code field; Back to demo
 *    on a live one; neither control for `ops`, who reads "Only an admin can change the status."
 *  - A typed code that did not match re-opens the dialog with the refusal.
 *  - Both actions answer 403 to `ops` before any command runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CountryDetailView,
  CountryListRow,
} from "../../src/modules/admin/countries.ts";
import type { PreflightReason } from "../../src/modules/geo/go-live.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

type Role = "admin" | "ops" | "finance" | "content";

const data = vi.hoisted(() => ({
  roles: ["admin"] as Role[],
  detail: undefined as unknown,
  rows: [] as unknown[],
  commands: 0,
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "Founder Test",
      roles: data.roles,
      timeZone: "Europe/Tallinn",
    });
  return {
    ...actual,
    requireAdminPage: (
      permission?: Parameters<typeof actual.requireAdminPage>[0],
    ) => actual.requireAdminPage(permission, { session }),
    requirePermission: (
      permission: Parameters<typeof actual.requirePermission>[0],
    ) => actual.requirePermission(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
    countryDetail: () => Promise.resolve(data.detail),
    listCountries: () => Promise.resolve(data.rows),
    setCountryStatus: () => {
      data.commands += 1;
      return Promise.resolve({ ok: false, reason: "invalid" });
    },
    setGoLiveFiscalFields: (_actor: unknown, input: { reason?: string }) => {
      data.commands += 1;
      return Promise.resolve({
        ok: false,
        reason: "invalid",
        fields: input.reason === "" ? ["reason"] : [],
      });
    },
    defaultCountryStatusDeps: () => Promise.resolve({}),
    defaultFiscalFieldsDeps: () => Promise.resolve({}),
  };
});

const { default: ListPage } =
  await import("../../src/app/admin/(signed-in)/countries/page.tsx");
const { default: DetailPage } =
  await import("../../src/app/admin/(signed-in)/countries/[iso2]/page.tsx");
const actions =
  await import("../../src/app/admin/(signed-in)/countries/[iso2]/actions.ts");

function preflight(reasons: readonly PreflightReason[], saleable = 6) {
  return {
    iso2: "PL",
    reasons: [...reasons],
    realFlorists: 1,
    saleableProducts: saleable,
    productFloor: 6,
    coreRange: { verdict: "pass" as const, products: [] },
  };
}

function detail(over: Partial<CountryDetailView> = {}): CountryDetailView {
  return {
    iso2: "PL",
    status: "demo",
    firstLiveAt: null,
    guidePublished: true,
    realFlorists: 1,
    pricedProducts: 90,
    saleableProducts: 6,
    preflight: preflight([]),
    vatRateBp: 800,
    supplyModel: "principal",
    ianaZone: "Europe/Warsaw",
    sameDayCutoffLocal: "14:00",
    deliveryDays: [1, 2, 3, 4, 5, 6],
    sundayDelivery: "none",
    sortWeight: 0,
    florists: [
      {
        code: "pl-real-1",
        legalName: "Kwiaciarnia Testowa",
        cityLabel: "Kraków",
        status: "active",
        products: 6,
      },
      {
        code: "demo-pl-1",
        legalName: "Demo Warszawa 1",
        cityLabel: "Warszawa",
        status: "demo",
        products: 84,
      },
    ],
    ...over,
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderServerMarkup(
    await DetailPage({
      params: Promise.resolve({ iso2: "PL" }),
      searchParams: Promise.resolve(query),
    }),
  );
}

/** The `name` of every form control in `html`, hidden ones included. */
/** The order card's form (TASK-396), which the go-live controls below are counted without. */
const ORDER_FORM =
  /<form\b(?:(?!<\/form>)[\s\S])*?name="sortWeight"[\s\S]*?<\/form>/gu;

function controlNames(html: string): string[] {
  return [
    ...html
      .replace(ORDER_FORM, "")
      .matchAll(/<(?:input|textarea|select)\b[^>]*\bname="([^"]+)"/gu),
  ]
    .map((match) => match[1] ?? "")
    .sort();
}

async function digestOf(fn: () => unknown): Promise<string> {
  try {
    await fn();
    return "no error";
  } catch (error) {
    return typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : String(error);
  }
}

beforeEach(() => {
  data.roles = ["admin"];
  data.commands = 0;
  data.detail = detail();
});

describe("T-25: the fiscal inputs follow the stored nulls", () => {
  it("both null: the VAT and supply inputs and the reason, and no other operations input", async () => {
    data.detail = detail({
      vatRateBp: null,
      supplyModel: null,
      preflight: preflight(["vatRateMissing", "supplyModelMissing"]),
    });
    const html = await render();
    expect(controlNames(html)).toEqual([
      "fiscalStep",
      "supplyModel",
      "supplyModel",
      "vatPercent",
    ]);
    expect(html).toContain("VAT rate, in percent");
    expect(html).toContain("VAT rate and supply model set: neither is set");
  });

  it("only the supply model null (Poland at 800 bp): no VAT input", async () => {
    data.detail = detail({
      supplyModel: null,
      preflight: preflight(["supplyModelMissing"]),
    });
    const html = await render();
    expect(controlNames(html)).toEqual([
      "fiscalStep",
      "supplyModel",
      "supplyModel",
    ]);
    expect(html).toContain(
      "VAT rate and supply model set: the supply model is not set",
    );
  });

  it("both set: neither input, no reason field, and the facts are text", async () => {
    data.detail = detail({ preflight: preflight(["noRealFlorist"]) });
    const html = await render();
    expect(controlNames(html)).toEqual([]);
    expect(html).toContain("8.00%");
    expect(html).toContain("14:00, Warsaw time");
    expect(html).toContain("Monday to Saturday");
    expect(html).toContain("Principal");
  });
});

describe("TASK-594: the go-live VAT rate is typed in percent and confirmed before the save", () => {
  const bothNull = () =>
    detail({
      vatRateBp: null,
      supplyModel: null,
      preflight: preflight(["vatRateMissing", "supplyModelMissing"]),
    });

  it("23 is shown as 23.00 % with 2300 basis points, and the save posts 2300 with a reason", async () => {
    data.detail = bothNull();
    const html = await render({
      fiscalStep: "check",
      vatPercent: "23",
      supplyModel: "principal",
    });
    expect(html).toContain("Save Poland’s VAT rate and supply model?");
    expect(html).toContain("23.00% vat_rate_bp 2300");
    expect(controlNames(html)).toEqual([
      "iso2",
      "reason",
      "supplyModel",
      "vatPercent",
      "vatRateBp",
    ]);
    expect(html).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="2300"/u);
  });

  it("8.5 is 850 basis points, never a float", async () => {
    data.detail = bothNull();
    const html = await render({ fiscalStep: "check", vatPercent: "8.5" });
    expect(html).toContain("8.50% vat_rate_bp 850");
    expect(html).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="850"/u);
  });

  it("a rate typed in basis points (800) is refused with the echo, nothing to save", async () => {
    data.detail = bothNull();
    const html = await render({ fiscalStep: "check", vatPercent: "800" });
    expect(html).toContain(
      "Enter a percentage from 0 to 100, such as 23 or 8.5.",
    );
    expect(html).toMatch(/<input[^>]*name="vatPercent"[^>]*value="800"/u);
    expect(controlNames(html)).not.toContain("vatRateBp");
  });

  it("a crafted rate for a value already set is not offered", async () => {
    data.detail = detail({
      supplyModel: null,
      preflight: preflight(["supplyModelMissing"]),
    });
    const html = await render({
      fiscalStep: "check",
      vatPercent: "23",
      supplyModel: "agent",
    });
    expect(controlNames(html)).toEqual(["iso2", "reason", "supplyModel"]);
    expect(html).not.toContain("vat_rate_bp 2300");
  });
});

describe("T-25: the flip controls", () => {
  it("a demo country with an unmet condition has no Go live", async () => {
    data.detail = detail({
      preflight: preflight(["tooFewSaleableProducts"], 4),
    });
    const html = await render();
    expect(html).not.toContain("Go live in Poland");
    expect(html).toContain("At least 6 products can be bought here: 4 of 6");
    expect(controlNames(html)).toEqual([]);
  });

  it("a ready demo country offers Go live behind the typed code", async () => {
    const html = await render();
    expect(html).toContain("Go live in Poland");
    expect(html).toContain("Type PL to confirm");
    expect(controlNames(html)).toEqual(["confirmCode", "from", "iso2", "to"]);
    expect(html).toContain('name="to" value="live"');
    expect(html).not.toContain("Back to demo");
  });

  it("a code that did not match re-opens the dialog with the refusal", async () => {
    const html = await render({ result: "mismatch" });
    expect(html).toContain("That is not PL. Nothing changed.");
    expect(html).toContain('aria-invalid="true"');
  });

  it("a live country: the read-only check, Back to demo, no disabled", async () => {
    data.detail = detail({
      status: "live",
      firstLiveAt: new Date("2026-10-20T09:40:00Z"),
      preflight: preflight(["noRealFlorist", "tooFewSaleableProducts"], 0),
    });
    const html = await render();
    expect(html).toContain("Still true?");
    expect(html).toContain("No real florist covers Poland");
    expect(html).toContain("Back to demo");
    expect(html).toContain('name="to" value="demo"');
    expect(html).not.toContain('value="disabled"');
    expect(html).not.toContain("Go live in Poland");
    expect(html).toContain("Disabled is not offered for a live country");
  });

  it("ops reads the check with no control and the reason", async () => {
    data.roles = ["ops"];
    data.detail = detail({
      supplyModel: null,
      preflight: preflight(["supplyModelMissing"]),
    });
    const html = await render();
    expect(html).toContain("Only an admin can change the status.");
    expect(html).not.toContain("Go live in Poland");
    expect(controlNames(html)).toEqual([]);
  });

  it("the demo florists are listed and never count", async () => {
    const html = await render();
    expect(html).toContain("Kwiaciarnia Testowa");
    expect(html).toContain("never counts");
  });
});

describe("the list", () => {
  it("one row per country with its go-live check", async () => {
    const row = (
      iso2: string,
      status: CountryListRow["status"],
      reasons: PreflightReason[],
    ): CountryListRow => ({
      iso2,
      status,
      firstLiveAt: null,
      guidePublished: true,
      realFlorists: 0,
      pricedProducts: 84,
      saleableProducts: 0,
      preflight: { ...preflight(reasons), iso2 },
    });
    data.rows = [
      row("DE", "demo", ["operationsIncomplete", "noRealFlorist"]),
      row("PL", "demo", []),
      row("NL", "live", ["noRealFlorist"]),
    ];
    const html = await renderServerMarkup(await ListPage());
    expect(html).toContain('href="/admin/countries/DE"');
    expect(html).toContain("2 to fix");
    expect(html).toContain("Ready");
    expect(html).toContain("1 no longer holds");
    expect(controlNames(html)).toEqual([]);
  });
});

describe("Core range in {country} and the order card (spec 004 AC-113; TASK-396)", () => {
  const core = (florists: readonly number[]) => ({
    verdict: florists.some((count) => count === 0)
      ? ("fail" as const)
      : florists.some((count) => count < 2)
        ? ("warn" as const)
        : ("pass" as const),
    products: florists.map((count, index) => ({
      sku: `FO-BQ-00${String(index + 1)}`,
      name: `Bouquet ${String(index + 1)}`,
      florists: count,
    })),
  });

  it("lists each core product's count, fails with a 0, and says the typed code goes past it", async () => {
    data.detail = detail({
      preflight: { ...preflight([]), coreRange: core([1, 0, 0]) },
    });
    const html = await render();
    expect(html).toContain("Core range in Poland");
    expect(html).toContain("Bouquet 1 1, Bouquet 2 0 and Bouquet 3 0");
    expect(html).toContain("Fails");
    expect(html).toContain("2 core products have no florist here");
    expect(html).toContain(
      "You can still go live by typing the country code; the override is recorded in the audit log.",
    );
    // The flip stays offered: a failing core range is not a reason.
    expect(controlNames(html)).toEqual(["confirmCode", "from", "iso2", "to"]);
  });

  it("warns with a 1 and passes at 2, without the override note", async () => {
    data.detail = detail({
      preflight: { ...preflight([]), coreRange: core([1, 2]) },
    });
    const warned = await render();
    expect(warned).toContain("1 core product has fewer than 2 florists here.");
    expect(warned).not.toContain("typing the country code");
    data.detail = detail({
      preflight: { ...preflight([]), coreRange: core([2, 3]) },
    });
    expect(await render()).toContain(
      "Every core product has at least 2 florists here.",
    );
  });

  it("offers the sort weight to catalogue.edit, and shows it as text to ops", async () => {
    data.detail = detail({ sortWeight: 4 });
    const admin = await render();
    expect(admin).toMatch(
      /name="sortWeight"[^>]*value="4"|value="4"[^>]*name="sortWeight"/u,
    );
    data.roles = ["ops"];
    const ops = await render();
    expect(ops).not.toContain('name="sortWeight"');
    expect(ops).toContain("Sort weight 4");
  });
});

describe("the actions answer 403 to ops before any command", () => {
  const FORBIDDEN = "NEXT_HTTP_ERROR_FALLBACK;403";

  it.each(["flipCountryStatusAction", "saveFiscalFieldsAction"] as const)(
    "%s",
    async (name) => {
      data.roles = ["ops"];
      const form = new FormData();
      form.set("iso2", "PL");
      expect(await digestOf(() => actions[name](form))).toBe(FORBIDDEN);
      expect(data.commands).toBe(0);
    },
  );
});

describe("TASK-594: a refused go-live save keeps the draft", () => {
  it("a reason refused alone brings the confirm step back with the percentage typed", async () => {
    data.commands = 0;
    const form = new FormData();
    form.set("iso2", "PL");
    form.set("vatPercent", "23");
    form.set("vatRateBp", "2300");
    form.set("reason", "");
    const digest = await digestOf(() => actions.saveFiscalFieldsAction(form));
    expect(digest).toContain(
      "/admin/countries/PL?vatPercent=23&fiscalStep=check&fiscal=invalid&field=reason;",
    );
    expect(data.commands).toBe(1);
  });
});

describe("AC-24: the country page links to its editor", () => {
  it("in place of the Later banner, the operations stay text", async () => {
    const html = await render();
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/countries\/PL\/edit"[^>]*>Edit delivery and guide<\/a>/u,
    );
    expect(html).not.toContain("Editing these comes after the first sale");
    expect(controlNames(html)).not.toContain("ianaZone");
  });
});
