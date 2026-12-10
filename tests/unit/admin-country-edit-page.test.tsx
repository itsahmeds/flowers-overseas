/**
 * `/admin/countries/[iso2]/edit` without a database (spec 012b §2.9, AC-24, T-24's screen half;
 * TASK-305), after `docs/design/wireframes/admin-country-edit-*.dc.html`. The read is a fixture,
 * the session a role; the actions run the merged commands on a fake transaction, so a refusal
 * carries the seed schema's own message from the command through the redirect to the page.
 *
 *  - The form's wiring: the four values read from a post or a query, the schema's messages per
 *    field, the redirect after each outcome (saved, nothing changed, refused with the echo, the
 *    reason alone keeping the confirm step).
 *  - The page: a live country's GET form and confirm step with the diff of the changed fields
 *    only; a demo country's one-step save; each refused field with its line and the schema's
 *    words; the guide's confirm steps, its absent control and the server's refusal; read only
 *    without `country.edit`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CountryDetailView } from "../../src/modules/admin/countries.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

type Role = "admin" | "ops" | "finance" | "content";

const data = vi.hoisted(() => ({
  roles: ["admin"] as Role[],
  detail: undefined as unknown,
  row: {} as Record<string, unknown>,
  statements: 0,
  invalidated: [] as (readonly string[])[],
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
      timeZone: "Europe/Warsaw",
    });
  const run = ((_context, fn) =>
    fn({
      execute: () => {
        data.statements += 1;
        return Promise.resolve([data.row]);
      },
    } as never)) as AdminRunner;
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
    catalogueBackupWarning: () => Promise.resolve(undefined),
    defaultCountryEditDeps: () =>
      Promise.resolve({
        run,
        invalidate: (tags: readonly string[]) => {
          data.invalidated.push(tags);
          return Promise.resolve();
        },
      }),
    defaultFiscalFieldsDeps: () =>
      Promise.resolve({
        run,
        invalidate: (tags: readonly string[]) => {
          data.invalidated.push(tags);
          return Promise.resolve();
        },
      }),
  };
});

const { default: EditPage } =
  await import("../../src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx");
const actions =
  await import("../../src/app/admin/(signed-in)/countries/[iso2]/edit/actions.ts");
const form =
  await import("../../src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts");

const ZONE = "must be an IANA time zone such as Europe/Warsaw";
const CUTOFF =
  "Invalid string: must match pattern /^(?:[01]\\d|2[0-3]):[0-5]\\d$/u";
const DAYS = "Too small: expected array to have >=1 items";
const SUNDAYS = 'Invalid option: expected one of "none"|"peak"|"always"';

function country(over: Partial<CountryDetailView> = {}): CountryDetailView {
  return {
    iso2: "PL",
    status: "live",
    firstLiveAt: new Date("2026-10-01T08:00:00Z"),
    guidePublished: true,
    realFlorists: 1,
    pricedProducts: 90,
    saleableProducts: 6,
    preflight: {
      iso2: "PL",
      reasons: [],
      realFlorists: 1,
      saleableProducts: 6,
      productFloor: 6,
      coreRange: { verdict: "pass", products: [] },
    },
    vatRateBp: 800,
    supplyModel: null,
    ianaZone: "Europe/Warsaw",
    sameDayCutoffLocal: "14:00",
    deliveryDays: [1, 2, 3, 4, 5, 6],
    sundayDelivery: "none",
    sortWeight: 0,
    florists: [],
    ...over,
  };
}

/** Germany as the seed leaves it: demo, Berlin, no cutoff, no days, guide and country page on. */
const germany = (over: Partial<CountryDetailView> = {}) =>
  country({
    iso2: "DE",
    status: "demo",
    firstLiveAt: null,
    vatRateBp: null,
    ianaZone: "Europe/Berlin",
    sameDayCutoffLocal: null,
    deliveryDays: [],
    ...over,
  });

const ROW = {
  id: "7d4f8a52-1c1e-4c39-9d1e-0a6f3c2b9e11",
  status: "live",
  iana_zone: "Europe/Warsaw",
  same_day_cutoff_local: "14:00",
  delivery_days: ["1", "2", "3", "4", "5", "6"],
  sunday_delivery: "none",
  guide_published: true,
};

async function render(
  iso2: string,
  query: Record<string, string | string[]> = {},
): Promise<string> {
  return renderServerMarkup(
    await EditPage({
      params: Promise.resolve({ iso2 }),
      searchParams: Promise.resolve(query),
    }),
  );
}

/** The `name` of every form control in `html`, hidden ones included. */
function controlNames(html: string): string[] {
  return [
    ...html.matchAll(/<(?:input|textarea|select)\b[^>]*\bname="([^"]+)"/gu),
  ].map((match) => match[1] ?? "");
}

/** The values of the ticked inputs named `name`. */
function checkedValues(html: string, name: string): string[] {
  return [...html.matchAll(/<input\b[^>]*>/gu)]
    .map((match) => match[0])
    .filter(
      (tag) => tag.includes(`name="${name}"`) && tag.includes(` checked=""`),
    )
    .map((tag) => /value="([^"]*)"/u.exec(tag)?.[1] ?? "");
}

/** Where an action redirected, from the thrown digest; or the digest itself. */
async function landing(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
    return "no redirect";
  } catch (error) {
    const digest =
      typeof error === "object" && error !== null && "digest" in error
        ? String((error as { digest: unknown }).digest)
        : String(error);
    return /^NEXT_REDIRECT;[^;]*;([^;]+);/u.exec(digest)?.[1] ?? digest;
  }
}

function post(fields: Record<string, string | readonly string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const entry of [value].flat()) data.append(name, entry);
  }
  return data;
}

const decoded = (html: string): string =>
  html
    .replaceAll("&quot;", '"')
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");

beforeEach(() => {
  data.roles = ["admin"];
  data.detail = country();
  data.row = ROW;
  data.statements = 0;
  data.invalidated = [];
});

describe("AC-24: the form's wiring", () => {
  const draft = (over: Partial<Record<string, unknown>> = {}) => ({
    ianaZone: "Europe/Warsaw",
    sameDayCutoffLocal: "14:00",
    deliveryDays: ["1", "2", "3"],
    sundayDelivery: "none" as string | undefined,
    ...over,
  });

  it.each([
    ["Berlin", "ianaZone", { ianaZone: "Berlin" }, ZONE],
    [
      "PL, too short and no zone",
      "ianaZone",
      { ianaZone: "PL" },
      `Too small: expected string to have >=3 characters · ${ZONE}`,
    ],
    ["2pm", "sameDayCutoffLocal", { sameDayCutoffLocal: "2pm" }, CUTOFF],
    ["no day ticked", "deliveryDays", { deliveryDays: [] }, DAYS],
    [
      "no Sunday rule",
      "sundayDelivery",
      { sundayDelivery: undefined },
      SUNDAYS,
    ],
    [
      "a day of 8",
      "deliveryDays",
      { deliveryDays: ["8"] },
      "Too big: expected number to be <=7",
    ],
  ] as const)(
    "%s: the schema's own message on its field",
    (_label, field, over, message) => {
      const parsed = form.parseDraft(draft(over) as never);
      expect(parsed.ok).toBe(false);
      expect(parsed.ok ? {} : parsed.messages).toEqual({ [field]: message });
    },
  );

  it("reads a post and a query the same way, and a day stays a number", () => {
    const source = post({
      ianaZone: " Europe/Warsaw ",
      sameDayCutoffLocal: "12:00",
      deliveryDays: ["1", "6"],
      sundayDelivery: "peak",
    });
    const fromPost = form.draftFrom(source);
    expect(form.draftFrom(form.draftParams(fromPost))).toEqual(fromPost);
    expect(form.operationsInput(fromPost)).toEqual({
      ianaZone: "Europe/Warsaw",
      sameDayCutoffLocal: "12:00",
      deliveryDays: [1, 6],
      sundayDelivery: "peak",
    });
  });

  it("names a command issue's field", () => {
    expect(form.fieldOfPath("operations.deliveryDays.0")).toBe("deliveryDays");
    expect(form.fieldOfPath("operations.ianaZone")).toBe("ianaZone");
    expect(form.fieldOfPath("reason")).toBe("reason");
    expect(form.fieldOfPath("corridorPagePublished")).toBe(
      "corridorPagePublished",
    );
    expect(form.fieldOfPath("iso2")).toBeUndefined();
  });

  it("lists the changed fields only, days compared as a set", () => {
    expect(
      form.changedFields(country(), {
        ianaZone: "Europe/Warsaw",
        sameDayCutoffLocal: "12:00",
        deliveryDays: [6, 5, 4, 3, 2, 1],
        sundayDelivery: "peak",
      }),
    ).toEqual(["sameDayCutoffLocal", "sundayDelivery"]);
  });

  it("redirects a refusal with the fields and the echo; the reason alone keeps the confirm step", () => {
    const echo = draft({ ianaZone: "Berlin" }) as never;
    const invalid = (paths: string[]) => ({
      ok: false as const,
      reason: "invalid" as const,
      issues: paths.map((path) => ({ path, message: "m" })),
    });
    expect(
      form.operationsRedirect(
        "DE",
        echo,
        invalid(["operations.ianaZone"]),
        false,
      ),
    ).toBe(
      "/admin/countries/DE/edit?ianaZone=Berlin&sameDayCutoffLocal=14%3A00&deliveryDays=1&deliveryDays=2&deliveryDays=3&sundayDelivery=none&refused=operations&field=ianaZone",
    );
    expect(
      form.operationsRedirect("PL", echo, invalid(["reason"]), true),
    ).toContain("&step=check&refused=operations&field=reason");
    expect(
      form.operationsRedirect(
        "PL",
        echo,
        invalid(["reason", "operations.ianaZone"]),
        true,
      ),
    ).not.toContain("step=check");
    expect(
      form.operationsRedirect(
        "PL",
        echo,
        { ok: true, iso2: "PL", changed: true },
        true,
      ),
    ).toBe("/admin/countries/PL/edit?saved=operations");
    expect(
      form.operationsRedirect(
        "PL",
        echo,
        { ok: true, iso2: "PL", changed: false },
        false,
      ),
    ).toBe("/admin/countries/PL/edit?unchanged=1");
    expect(form.guideRedirect("PL", false, invalid(["reason"]))).toBe(
      "/admin/countries/PL/edit?guide=off&refused=guide&field=reason",
    );
    expect(
      form.guideRedirect("DE", false, invalid(["corridorPagePublished"])),
    ).toBe(
      "/admin/countries/DE/edit?refused=guide&field=corridorPagePublished",
    );
  });
});

describe("AC-24: the actions run the merged commands", () => {
  it("a demo save refused: nothing written, the fields and the four values echoed", async () => {
    data.row = { ...ROW, status: "demo" };
    const to = await landing(() =>
      actions.saveCountryOperationsAction(
        post({
          iso2: "DE",
          ianaZone: "Berlin",
          sameDayCutoffLocal: "2pm",
          sundayDelivery: "none",
          reason: "Seed values",
        }),
      ),
    );
    expect(to).toBe(
      "/admin/countries/DE/edit?ianaZone=Berlin&sameDayCutoffLocal=2pm&sundayDelivery=none&refused=operations&field=ianaZone&field=sameDayCutoffLocal&field=deliveryDays",
    );
    expect(data.statements).toBe(0);
    expect(data.invalidated).toEqual([]);
  });

  it("a live save from the confirm step: one row, one invalidation, Saved", async () => {
    const to = await landing(() =>
      actions.saveCountryOperationsAction(
        post({
          iso2: "PL",
          step: "check",
          ianaZone: "Europe/Warsaw",
          sameDayCutoffLocal: "12:00",
          deliveryDays: ["1", "2", "3", "4", "5", "6"],
          sundayDelivery: "peak",
          reason: "Florists close earlier in winter",
        }),
      ),
    );
    expect(to).toBe("/admin/countries/PL/edit?saved=operations");
    expect(data.statements).toBe(2);
    expect(data.invalidated).toEqual([
      ["catalog:PL", "corridor:PL", "country:PL"],
    ]);
  });

  it("the stored values again: Nothing changed, no invalidation", async () => {
    const to = await landing(() =>
      actions.saveCountryOperationsAction(
        post({
          iso2: "PL",
          ianaZone: "Europe/Warsaw",
          sameDayCutoffLocal: "14:00",
          deliveryDays: ["1", "2", "3", "4", "5", "6"],
          sundayDelivery: "none",
          reason: "Check",
        }),
      ),
    );
    expect(to).toBe("/admin/countries/PL/edit?unchanged=1");
    expect(data.invalidated).toEqual([]);
  });

  it("no reason on the confirm step: back to the confirm step with the reason refused", async () => {
    const to = await landing(() =>
      actions.saveCountryOperationsAction(
        post({
          iso2: "PL",
          step: "check",
          ianaZone: "Europe/Warsaw",
          sameDayCutoffLocal: "12:00",
          deliveryDays: ["1"],
          sundayDelivery: "peak",
          reason: "  ",
        }),
      ),
    );
    expect(to).toBe(
      "/admin/countries/PL/edit?ianaZone=Europe%2FWarsaw&sameDayCutoffLocal=12%3A00&deliveryDays=1&sundayDelivery=peak&step=check&refused=operations&field=reason",
    );
    expect(data.statements).toBe(0);
  });

  it("taking a demo's guide down while it has a country page: refused by the corridor rule", async () => {
    data.row = { ...ROW, status: "demo" };
    const to = await landing(() =>
      actions.setCountryGuideAction(
        post({ iso2: "DE", guidePublished: "false", reason: "Thin" }),
      ),
    );
    expect(to).toBe(
      "/admin/countries/DE/edit?refused=guide&field=corridorPagePublished",
    );
    expect(data.invalidated).toEqual([]);
  });

  it("taking a live country's guide down: one invalidation, Saved", async () => {
    const to = await landing(() =>
      actions.setCountryGuideAction(
        post({ iso2: "PL", guidePublished: "false", reason: "Rewrite" }),
      ),
    );
    expect(to).toBe("/admin/countries/PL/edit?saved=guide");
    expect(data.invalidated).toHaveLength(1);
  });

  it.each(["finance", "content"] as const)(
    "%s is refused with 403 before any command",
    async (role) => {
      data.roles = [role];
      for (const action of [
        actions.saveCountryOperationsAction,
        actions.setCountryGuideAction,
      ]) {
        expect(await landing(() => action(post({ iso2: "PL" })))).toBe(
          "NEXT_HTTP_ERROR_FALLBACK;403",
        );
      }
      expect(data.statements).toBe(0);
    },
  );
});

describe("AC-24: the page", () => {
  it("a live country: a GET form with the four inputs and Check the changes, no reason", async () => {
    const html = await render("PL");
    expect(html).toMatch(
      /<form(?=[^>]*method="get")(?=[^>]*action="\/admin\/countries\/PL\/edit")/u,
    );
    expect(controlNames(html)).toEqual([
      "ianaZone",
      "sameDayCutoffLocal",
      ...Array<string>(7).fill("deliveryDays"),
      ...Array<string>(3).fill("sundayDelivery"),
      "guide",
      "fiscalStep",
      "vatPercent",
      "supplyModel",
      "supplyModel",
    ]);
    expect(html).toMatch(/<button(?=[^>]*name="step")(?=[^>]*value="check")/u);
    expect(html).toContain(
      "Poland is live, so you see the changes before they are saved.",
    );
    expect(html).toContain("Check the changes");
    expect(html).toContain("Take the guide down");
    expect(checkedValues(html, "deliveryDays")).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
    expect(checkedValues(html, "sundayDelivery")).toEqual(["none"]);
  });

  it("the confirm step shows the changed fields only, and carries all four values", async () => {
    const html = decoded(
      await render("PL", {
        step: "check",
        ianaZone: "Europe/Warsaw",
        sameDayCutoffLocal: "12:00",
        deliveryDays: ["1", "2", "3", "4", "5", "6"],
        sundayDelivery: "peak",
      }),
    );
    expect(html).toContain("Save these changes to Poland?");
    const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/gu)]
      .slice(1)
      .map((row) =>
        [...(row[1] ?? "").matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(
          (cell) => (cell[1] ?? "").replace(/<[^>]+>/gu, ""),
        ),
      );
    expect(rows).toEqual([
      ["Same-day order by", "14:00, Warsaw time", "12:00, Warsaw time"],
      ["Sundays", "No delivery", "Peak days only"],
    ]);
    expect(controlNames(html)).toEqual([
      "iso2",
      "step",
      "ianaZone",
      "sameDayCutoffLocal",
      ...Array<string>(6).fill("deliveryDays"),
      "sundayDelivery",
      "reason",
    ]);
    expect(html).toContain("Save and update the pages");
    expect(html).toContain(
      'href="/admin/countries/PL/edit?ianaZone=Europe%2FWarsaw&sameDayCutoffLocal=12%3A00&deliveryDays=1&deliveryDays=2&deliveryDays=3&deliveryDays=4&deliveryDays=5&deliveryDays=6&sundayDelivery=peak"',
    );
  });

  it("the confirm step with the reason refused keeps the review open with its error", async () => {
    const html = await render("PL", {
      step: "check",
      ianaZone: "Europe/Warsaw",
      sameDayCutoffLocal: "12:00",
      deliveryDays: "1",
      sundayDelivery: "peak",
      refused: "operations",
      field: "reason",
    });
    expect(html).toContain("Save these changes to Poland?");
    expect(html).toContain("Give a reason. It is stored on the audit row.");
  });

  it("checked values that change nothing: no confirm step, Nothing changed", async () => {
    const html = await render("PL", {
      step: "check",
      ianaZone: "Europe/Warsaw",
      sameDayCutoffLocal: "14:00",
      deliveryDays: ["1", "2", "3", "4", "5", "6"],
      sundayDelivery: "none",
    });
    expect(html).not.toContain("Save these changes");
    expect(html).toContain("Nothing changed: these were already the values.");
  });

  it("a demo refused: the count, each field's line and the schema's words, the echo, the reason again", async () => {
    data.detail = germany();
    const html = decoded(
      await render("DE", {
        ianaZone: "Berlin",
        sameDayCutoffLocal: "2pm",
        sundayDelivery: "none",
        refused: "operations",
        field: ["ianaZone", "sameDayCutoffLocal", "deliveryDays"],
      }),
    );
    expect(html).toContain("Nothing was saved. Fix 3 fields.");
    for (const text of [
      "Enter an IANA time zone, such as Europe/Warsaw.",
      ZONE,
      "Enter a time as HH:MM, from 00:00 to 23:59.",
      CUTOFF,
      "Tick at least one delivery day.",
      DAYS,
      "Enter the reason again: it is not carried back after a refusal.",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("Choose one of the three Sunday rules.");
    expect(html).toMatch(/name="ianaZone"[^>]*value="Berlin"/u);
    expect(html).toMatch(
      /id="edit-zone"[^>]*aria-describedby="edit-zone-error edit-zone-schema edit-zone-hint"[^>]*aria-invalid="true"/u,
    );
    expect(controlNames(html)).toContain("reason");
    expect(html).not.toContain('name="step"');
  });

  it("a tampered Sunday rule: its line and the schema's words", async () => {
    data.detail = germany();
    const html = decoded(
      await render("DE", {
        ianaZone: "Europe/Berlin",
        sameDayCutoffLocal: "13:00",
        deliveryDays: "1",
        sundayDelivery: "often",
        refused: "operations",
        field: "sundayDelivery",
      }),
    );
    expect(html).toContain("Nothing was saved. Fix 1 field.");
    expect(html).toContain("Choose one of the three Sunday rules.");
    expect(html).toContain(SUNDAYS);
  });

  it("Germany before its first save: not set yet, blank time, no day, the guide held", async () => {
    data.detail = germany();
    const html = await render("DE");
    expect(html).toContain(
      "Not set yet: Germany has no same-day time and no delivery days, so the go-live check is not met.",
    );
    expect(html).toMatch(/name="sameDayCutoffLocal"[^>]*value=""/u);
    expect(checkedValues(html, "deliveryDays")).toEqual([]);
    expect(html).toContain(
      "The guide stays published while Germany is a demo with a country page",
    );
    expect(controlNames(html)).not.toContain("guide");
  });

  it("the guide's confirm step is not offered where the control is absent", async () => {
    data.detail = germany();
    expect(await render("DE", { guide: "off" })).not.toContain(
      "Take Germany’s guide down?",
    );
  });

  it("taking a live country's guide down: its confirm step with the reason", async () => {
    const html = await render("PL", { guide: "off" });
    expect(html).toContain("Take Poland’s guide down?");
    expect(controlNames(html)).toEqual(["iso2", "guidePublished", "reason"]);
    expect(html).toMatch(/name="guidePublished" value="false"/u);
    expect(html).toContain("Take it down");
  });

  it("publishing a guide that is down: the ghost button, then its confirm step", async () => {
    data.detail = country({ guidePublished: false });
    expect(await render("PL")).toContain("Publish the guide");
    const html = await render("PL", { guide: "on" });
    expect(html).toContain("Publish Poland’s guide?");
    expect(html).toMatch(/name="guidePublished" value="true"/u);
  });

  it("the server's corridor refusal shows the refinement's own words", async () => {
    data.detail = germany();
    const html = decoded(
      await render("DE", { refused: "guide", field: "corridorPagePublished" }),
    );
    expect(html).toContain(
      "Not saved: Germany’s country page would have no guide and no delivery.",
    );
    expect(html).toContain(
      "`DE` publishes a corridor page while it is neither `live` nor `guidePublished`",
    );
  });

  it("saved and nothing changed", async () => {
    expect(await render("PL", { saved: "operations" })).toContain(
      "Saved. Poland’s pages show it within a minute.",
    );
    expect(await render("PL", { unchanged: "1" })).toContain(
      "Nothing changed: these were already the values.",
    );
  });

  it.each(["finance", "content"] as const)(
    "%s reads the values with no control",
    async (role) => {
      data.roles = [role];
      const html = await render("PL", { guide: "off", step: "check" });
      expect(controlNames(html)).toEqual([]);
      expect(html).toContain("Only admin and ops can change these.");
      expect(html).toContain("Monday to Saturday");
      expect(html).toContain("14:00, Warsaw time");
    },
  );

  it("ops read the VAT rate and supply model, with no control for them", async () => {
    data.roles = ["ops"];
    const html = await render("PL");
    expect(html).toContain("vat_rate_bp 800");
    expect(html).toContain("Not changed here");
    expect(html).toContain(
      "VAT rate and supply model: only an admin can change them.",
    );
    expect(controlNames(html)).not.toContain("vatPercent");
    expect(controlNames(html)).not.toContain("supplyModel");
  });
});

/** The facts row `correctFiscalFields` reads: Poland with a rate typed as 2.3 %. */
const FACTS_ROW = {
  ...ROW,
  iso2: "PL",
  vat_rate_bp: 230,
  supply_model: "principal",
  first_live_at: "2026-10-01T08:00:00Z",
  sort_weight: 0,
  real_florists: 1,
  priced_products: 90,
  saleable_products: 6,
};

describe("TASK-594: an admin corrects the VAT rate or supply model (AC-24)", () => {
  it("the card offers the stored rate in percent and both models, by GET", async () => {
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const html = await render("PL");
    expect(html).toContain("VAT rate and supply model");
    expect(html).toMatch(/<input[^>]*name="vatPercent"[^>]*value="2.3"/u);
    expect(checkedValues(html, "supplyModel")).toEqual(["principal"]);
    expect(html).toMatch(
      /<form(?=[^>]*method="get")(?=[^>]*action="\/admin\/countries\/PL\/edit")[^>]*>(?:(?!<\/form>)[\s\S])*name="fiscalStep"/u,
    );
  });

  it("the confirm step shows 2.30 % becoming 23.00 % with the basis points, and posts 2300", async () => {
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const html = decoded(
      await render("PL", {
        fiscalStep: "check",
        vatPercent: "23",
        supplyModel: "principal",
      }),
    );
    expect(html).toContain("Save Poland’s VAT rate and supply model?");
    expect(html).toContain("2.30% vat_rate_bp 230");
    expect(html).toContain("23.00% vat_rate_bp 2300");
    expect(html).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="2300"/u);
    expect(controlNames(html)).toEqual([
      "iso2",
      "vatPercent",
      "vatRateBp",
      "reason",
    ]);
    expect(html).toContain(
      "Orders already placed keep the rate they were charged at",
    );
  });

  it("a rate with two decimals and a zero rate each reach the confirm step exactly", async () => {
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const decimals = decoded(
      await render("PL", { fiscalStep: "check", vatPercent: "7,75" }),
    );
    expect(decimals).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="775"/u);
    const zero = decoded(
      await render("PL", { fiscalStep: "check", vatPercent: "0" }),
    );
    expect(zero).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="0"/u);
    expect(zero).toContain("0.00% vat_rate_bp 0");
  });

  it("a rate typed in basis points is refused on the card, with the echo", async () => {
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const html = await render("PL", {
      fiscalStep: "check",
      vatPercent: "2300",
    });
    expect(html).toContain(
      "Enter a percentage from 0 to 100, such as 23 or 8.5.",
    );
    expect(html).toMatch(/<input[^>]*name="vatPercent"[^>]*value="2300"/u);
    expect(controlNames(html)).not.toContain("vatRateBp");
  });

  it("the stored values again: Nothing changed, no confirm step", async () => {
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const html = await render("PL", {
      fiscalStep: "check",
      vatPercent: "2.3",
      supplyModel: "principal",
    });
    expect(html).toContain("Nothing changed: these were already the values.");
    expect(controlNames(html)).not.toContain("vatRateBp");
  });

  it("ops get no confirm step from a crafted query", async () => {
    data.roles = ["ops"];
    const html = await render("PL", { fiscalStep: "check", vatPercent: "23" });
    expect(controlNames(html)).not.toContain("vatRateBp");
    expect(html).not.toContain("VAT rate and supply model?");
  });

  it("the save: one UPDATE, one invalidation, Saved", async () => {
    data.row = FACTS_ROW;
    const to = await landing(() =>
      actions.correctCountryFiscalAction(
        post({
          iso2: "PL",
          vatPercent: "23",
          vatRateBp: "2300",
          reason: "Typed 2.3 at go-live; the accountant says 23",
        }),
      ),
    );
    expect(to).toBe("/admin/countries/PL/edit?saved=fiscal");
    expect(data.statements).toBe(2);
    expect(data.invalidated).toEqual([
      ["catalog:PL", "corridor:PL", "country:PL"],
    ]);
  });

  it("no reason: back to the confirm step with the draft, nothing written", async () => {
    data.row = FACTS_ROW;
    const to = await landing(() =>
      actions.correctCountryFiscalAction(
        post({ iso2: "PL", vatPercent: "23", vatRateBp: "2300", reason: "" }),
      ),
    );
    expect(to).toBe(
      "/admin/countries/PL/edit?vatPercent=23&fiscalStep=check&refused=fiscal&field=reason",
    );
    expect(data.statements).toBe(0);
    data.detail = country({ vatRateBp: 230, supplyModel: "principal" });
    const html = await render("PL", {
      vatPercent: "23",
      fiscalStep: "check",
      refused: "fiscal",
      field: "reason",
    });
    expect(html).toContain("Name the accountant’s answer.");
    expect(html).toMatch(/<input[^>]*name="vatRateBp"[^>]*value="2300"/u);
  });

  it("ops posting the save: 403 before any command", async () => {
    data.roles = ["ops"];
    const to = await landing(() =>
      actions.correctCountryFiscalAction(
        post({ iso2: "PL", vatRateBp: "2300", reason: "x" }),
      ),
    );
    expect(to).toBe("NEXT_HTTP_ERROR_FALLBACK;403");
    expect(data.statements).toBe(0);
  });
});
