/**
 * The permission each real admin action and page asks for (spec 012 AC-4, §5.2's matrix;
 * `/break 246` hole 3; TASK-217). T-02 proves `requirePermission` comes first and T-05 proves the
 * matrix; this proves the **binding**: every action of `/admin/users` and the page itself answer
 * 403 to every role without `users.manage` (ops, finance, content), and let `admin` past the
 * guard. Nothing is written on a 403: the guard throws before the command runs (no database here).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { AdminSession } from "../../src/lib/auth/admin.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

const session = vi.hoisted(() => ({ current: null as AdminSession | null }));

vi.mock("@/lib/auth/admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/auth/admin.ts")>()),
  getAdminSession: () => Promise.resolve(session.current),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
}));

const repoRoot = resolve(import.meta.dirname, "../..");

function as(role: AdminSession["roles"][number]): AdminSession {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    displayName: "Role Test",
    roles: [role],
    timeZone: "Europe/Tallinn",
  };
}

async function digestOf(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : `other: ${error instanceof Error ? error.name : String(error)}`;
  }
  return "no error";
}

function form(): FormData {
  const data = new FormData();
  data.set("email", "someone@example.test");
  data.set("displayName", "Some One");
  data.set("role", "ops");
  data.set("userId", "00000000-0000-4000-8000-000000000002");
  data.set("updatedAt", "2026-10-18T00:00:00.000Z");
  return data;
}

const FORBIDDEN = "NEXT_HTTP_ERROR_FALLBACK;403";

describe("/admin/users is bound to users.manage (AC-4)", () => {
  it("covers every action the file exports", async () => {
    const actions =
      await import("../../src/app/admin/(signed-in)/users/actions.ts");
    expect(Object.keys(actions).sort()).toEqual([
      "deactivateUserAction",
      "grantRoleAction",
      "revokeRoleAction",
    ]);
  });

  it.each(["ops", "finance", "content"] as const)(
    "every action answers 403 to %s",
    async (role) => {
      session.current = as(role);
      const actions =
        await import("../../src/app/admin/(signed-in)/users/actions.ts");
      for (const [name, action] of Object.entries(actions)) {
        expect(
          await digestOf(() => (action as (f: FormData) => unknown)(form())),
          name,
        ).toBe(FORBIDDEN);
      }
    },
  );

  it("lets admin past the guard of every action", async () => {
    session.current = as("admin");
    const actions =
      await import("../../src/app/admin/(signed-in)/users/actions.ts");
    for (const [name, action] of Object.entries(actions)) {
      const digest = await digestOf(() =>
        (action as (f: FormData) => unknown)(form()),
      );
      expect(digest, name).not.toBe(FORBIDDEN);
      expect(digest, name).not.toMatch(/;401$/u);
    }
  });

  it.each(["ops", "finance", "content"] as const)(
    "the page answers 403 to %s (requireAdminPage honours its argument)",
    async (role) => {
      session.current = as(role);
      const page =
        await import("../../src/app/admin/(signed-in)/users/page.tsx");
      expect(
        await digestOf(() =>
          page.default({ searchParams: Promise.resolve({}) }),
        ),
      ).toBe(FORBIDDEN);
    },
  );

  it("lets admin past the page's guard", async () => {
    session.current = as("admin");
    const page = await import("../../src/app/admin/(signed-in)/users/page.tsx");
    expect(
      await digestOf(() => page.default({ searchParams: Promise.resolve({}) })),
    ).not.toBe(FORBIDDEN);
  });

  it("the home page and the layout let every role in", async () => {
    for (const role of ["admin", "ops", "finance", "content"] as const) {
      session.current = as(role);
      const layout = await import("../../src/app/admin/(signed-in)/layout.tsx");
      expect(
        await digestOf(() => layout.default({ children: null })),
        role,
      ).toBe("no error");
    }
  });

  it("names every signed-in page in this file or in T-01", () => {
    const pages = (function walk(dir: string): string[] {
      return readdirSync(join(repoRoot, dir)).flatMap((entry) => {
        const path = join(repoRoot, dir, entry);
        return statSync(path).isDirectory()
          ? walk(relative(repoRoot, path))
          : /page\.tsx$/u.test(entry)
            ? [relative(repoRoot, path)]
            : [];
      });
    })("src/app/admin/(signed-in)");
    // Every signed-in page and the permission its first statement asks for (`null`: the page
    // computes it, e.g. from the role; the binding tests above cover those). TASK-522 added the
    // pages merged since TASK-295 and the source check, so a page cannot join unguarded.
    const GUARDS: Readonly<Record<string, string | null>> = {
      "src/app/admin/(signed-in)/applications/[id]/page.tsx":
        "application.manage",
      "src/app/admin/(signed-in)/applications/page.tsx": "application.manage",
      // Spec 025 §5.3 (TASK-490): the alert log and one alert, admin and ops.
      "src/app/admin/(signed-in)/alerts/[id]/page.tsx": "alerts.view",
      "src/app/admin/(signed-in)/alerts/page.tsx": "alerts.view",
      "src/app/admin/(signed-in)/audit/page.tsx": "audit.read",
      // spec 012b §2.8 (TASK-300): any admin role reads both; the actions need `country.status`.
      "src/app/admin/(signed-in)/countries/[iso2]/page.tsx": null,
      "src/app/admin/(signed-in)/countries/page.tsx": null,
      "src/app/admin/(signed-in)/countries/[iso2]/calendar/page.tsx": null,
      // TASK-305: the edit form, any admin role reads it; saving asks `can(..., "country.edit")`.
      "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx": null,
      "src/app/admin/(signed-in)/coverage/page.tsx": "catalogue.read",
      "src/app/admin/(signed-in)/basket-reminders/page.tsx": "finance.view",
      // TASK-322: every blog page asks for `blog.edit` (admin, content).
      "src/app/admin/(signed-in)/blog/[postId]/page.tsx": "blog.edit",
      "src/app/admin/(signed-in)/blog/[postId]/preview/page.tsx": "blog.edit",
      "src/app/admin/(signed-in)/blog/authors/page.tsx": "blog.edit",
      "src/app/admin/(signed-in)/blog/new/page.tsx": "blog.edit",
      "src/app/admin/(signed-in)/blog/page.tsx": "blog.edit",
      // Spec 048 §2 "Admin" (TASK-479): the enquiries and one enquiry, admin only.
      "src/app/admin/(signed-in)/business-enquiries/[id]/page.tsx":
        "business.manage",
      "src/app/admin/(signed-in)/business-enquiries/page.tsx":
        "business.manage",
      "src/app/admin/(signed-in)/catalogue/import/[id]/page.tsx":
        "catalogue.edit",
      "src/app/admin/(signed-in)/catalogue/import/page.tsx": "catalogue.edit",
      "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx": null,
      "src/app/admin/(signed-in)/catalogue/products/new/page.tsx":
        "catalogue.edit",
      "src/app/admin/(signed-in)/catalogue/products/page.tsx": null,
      "src/app/admin/(signed-in)/discounts/[id]/page.tsx": "discounts.read",
      "src/app/admin/(signed-in)/discounts/new/page.tsx": "discounts.write",
      "src/app/admin/(signed-in)/discounts/page.tsx": "discounts.read",
      "src/app/admin/(signed-in)/finance/orders/page.tsx": "finance.view",
      "src/app/admin/(signed-in)/finance/page.tsx": "finance.view",
      "src/app/admin/(signed-in)/feeds/[feedKey]/page.tsx": "feeds.view",
      "src/app/admin/(signed-in)/feeds/page.tsx": "feeds.view",
      "src/app/admin/(signed-in)/flags/page.tsx": "flags.toggle",
      // Spec 012b §5.3 (TASK-299): every role reads the photos; upload and review are checked
      // by the route and the action (`media.upload`, `media.review`).
      "src/app/admin/(signed-in)/media/[id]/page.tsx": null,
      "src/app/admin/(signed-in)/media/page.tsx": null,
      "src/app/admin/(signed-in)/orders/[id]/page.tsx": "orders.view",
      "src/app/admin/(signed-in)/orders/page.tsx": "orders.view",
      "src/app/admin/(signed-in)/page.tsx": null,
      "src/app/admin/(signed-in)/partners/[code]/contracts/page.tsx":
        "partner.contract.view",
      "src/app/admin/(signed-in)/partners/[code]/money/page.tsx":
        "finance.view",
      "src/app/admin/(signed-in)/partners/[code]/page.tsx": null,
      // TASK-498, TASK-592: the capacity tab, whoever opens the florist page (the page checks).
      "src/app/admin/(signed-in)/partners/[code]/capacity/page.tsx": null,
      // Spec 030b §14.2 B (TASK-443): Products and prices is admin only; Supply admin and ops.
      "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx":
        "finance.view",
      "src/app/admin/(signed-in)/partners/[code]/relationship/page.tsx":
        "partner.crm.view",
      "src/app/admin/(signed-in)/partners/new/page.tsx": "partner.edit",
      "src/app/admin/(signed-in)/partners/page.tsx": null,
      "src/app/admin/(signed-in)/payouts/[id]/page.tsx": "payouts.manage",
      "src/app/admin/(signed-in)/payouts/exports/[id]/page.tsx":
        "payouts.manage",
      "src/app/admin/(signed-in)/payouts/page.tsx": "payouts.manage",
      "src/app/admin/(signed-in)/publish/page.tsx": "catalogue.publish",
      "src/app/admin/(signed-in)/referrals/page.tsx": "referrals.view",
      "src/app/admin/(signed-in)/reviews/[id]/page.tsx": "reviews.moderate",
      "src/app/admin/(signed-in)/reviews/page.tsx": "reviews.moderate",
      "src/app/admin/(signed-in)/risk/[reviewId]/page.tsx": "risk.review",
      "src/app/admin/(signed-in)/risk/page.tsx": "risk.review",
      "src/app/admin/(signed-in)/search/page.tsx": "search.insights.view",
      // Spec 049 §2 "Admin" (TASK-483): the plans and one plan, admin only.
      "src/app/admin/(signed-in)/subscriptions/[id]/page.tsx":
        "subscriptions.manage",
      "src/app/admin/(signed-in)/subscriptions/page.tsx":
        "subscriptions.manage",
      "src/app/admin/(signed-in)/supply/page.tsx": "supply.view",
      "src/app/admin/(signed-in)/translations/page.tsx": "translation.attest",
      "src/app/admin/(signed-in)/users/page.tsx": "users.manage",
    };
    expect(pages.sort()).toEqual(Object.keys(GUARDS).sort());
    for (const [page, permission] of Object.entries(GUARDS)) {
      const source = readFileSync(join(repoRoot, page), "utf8");
      expect(source, page).toContain(
        permission === null
          ? "requireAdminPage("
          : `requireAdminPage("${permission}")`,
      );
    }
  });
});

describe("/admin/publish is bound to catalogue.publish (spec 012b §5.2, AC-6; TASK-295)", () => {
  it.each(["ops", "finance"] as const)(
    "the page and the Publish action answer 403 to %s",
    async (role) => {
      session.current = as(role);
      const page =
        await import("../../src/app/admin/(signed-in)/publish/page.tsx");
      expect(
        await digestOf(() =>
          page.default({ searchParams: Promise.resolve({}) }),
        ),
      ).toBe(FORBIDDEN);
      const actions =
        await import("../../src/app/admin/(signed-in)/publish/actions.ts");
      expect(await digestOf(() => actions.publishAction())).toBe(FORBIDDEN);
    },
  );

  it.each(["admin", "content"] as const)(
    "lets %s past the page's guard",
    async (role) => {
      session.current = as(role);
      const page =
        await import("../../src/app/admin/(signed-in)/publish/page.tsx");
      const digest = await digestOf(() =>
        page.default({ searchParams: Promise.resolve({}) }),
      );
      expect(digest).not.toBe(FORBIDDEN);
      expect(digest).not.toMatch(/;401$/u);
    },
  );
});

describe("/admin/audit is bound to audit.read (AC-4; TASK-218)", () => {
  it.each(["ops", "finance", "content"] as const)(
    "the page answers 403 to %s",
    async (role) => {
      session.current = as(role);
      const page =
        await import("../../src/app/admin/(signed-in)/audit/page.tsx");
      expect(
        await digestOf(() =>
          page.default({ searchParams: Promise.resolve({}) }),
        ),
      ).toBe(FORBIDDEN);
    },
  );

  it("lets admin past the page's guard", async () => {
    session.current = as("admin");
    const page = await import("../../src/app/admin/(signed-in)/audit/page.tsx");
    const digest = await digestOf(() =>
      page.default({ searchParams: Promise.resolve({}) }),
    );
    expect(digest).not.toBe(FORBIDDEN);
    expect(digest).not.toMatch(/;401$/u);
  });
});

describe("/admin/flags is bound to flags.toggle (AC-4, AC-14; TASK-220)", () => {
  it.each(["ops", "finance", "content"] as const)(
    "the page answers 403 to %s",
    async (role) => {
      session.current = as(role);
      const page =
        await import("../../src/app/admin/(signed-in)/flags/page.tsx");
      expect(
        await digestOf(() =>
          page.default({ searchParams: Promise.resolve({}) }),
        ),
      ).toBe(FORBIDDEN);
    },
  );

  it.each(["ops", "finance", "content"] as const)(
    "the toggle action answers 403 to %s",
    async (role) => {
      session.current = as(role);
      const actions =
        await import("../../src/app/admin/(signed-in)/flags/actions.ts");
      expect(
        await digestOf(() => actions.toggleFlagAction(new FormData())),
      ).toBe(FORBIDDEN);
    },
  );

  it("lets admin past the page's guard", async () => {
    session.current = as("admin");
    const page = await import("../../src/app/admin/(signed-in)/flags/page.tsx");
    const digest = await digestOf(() =>
      page.default({ searchParams: Promise.resolve({}) }),
    );
    expect(digest).not.toBe(FORBIDDEN);
    expect(digest).not.toMatch(/;401$/u);
  });
});

describe("/admin/orders, its detail and its head are bound to orders.view (AC-4; TASK-222)", () => {
  const ORDER = "0b7e1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
  const views = {
    list: async () =>
      (await import("../../src/app/admin/(signed-in)/orders/page.tsx")).default(
        { searchParams: Promise.resolve({}) },
      ),
    detail: async () =>
      (
        await import("../../src/app/admin/(signed-in)/orders/[id]/page.tsx")
      ).default({
        params: Promise.resolve({ id: ORDER }),
        searchParams: Promise.resolve({}),
      }),
    head: async () =>
      (await import("../../src/app/admin/api/orders/head/route.ts")).GET(),
  };

  it.each(Object.keys(views))("%s answers 403 to content", async (view) => {
    session.current = as("content");
    expect(await digestOf(views[view as keyof typeof views])).toBe(FORBIDDEN);
  });

  it.each(
    (["admin", "ops", "finance"] as const).flatMap((role) =>
      (Object.keys(views) as (keyof typeof views)[]).map(
        (view) => [role, view] as const,
      ),
    ),
  )("lets %s past the guard of %s", async (role, view) => {
    session.current = as(role);
    const digest = await digestOf(views[view]);
    expect(digest).not.toBe(FORBIDDEN);
    expect(digest).not.toMatch(/;401$/u);
  });
});

describe("/admin/partners and /admin/applications are bound to the §5.2 matrix (AC-4; TASK-221)", () => {
  const APPLICATION = "0b7e1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
  const search = { searchParams: Promise.resolve({}) };
  const pages = {
    partners: async () =>
      (
        await import("../../src/app/admin/(signed-in)/partners/page.tsx")
      ).default(search),
    partner: async () =>
      (
        await import("../../src/app/admin/(signed-in)/partners/[code]/page.tsx")
      ).default({ params: Promise.resolve({ code: "pl-test-1" }), ...search }),
    newPartner: async () =>
      (
        await import("../../src/app/admin/(signed-in)/partners/new/page.tsx")
      ).default(search),
    applications: async () =>
      (
        await import("../../src/app/admin/(signed-in)/applications/page.tsx")
      ).default(search),
    application: async () =>
      (
        await import("../../src/app/admin/(signed-in)/applications/[id]/page.tsx")
      ).default({ params: Promise.resolve({ id: APPLICATION }), ...search }),
  };
  /** Who may open each page: `partner.edit` or `partner.payout`; `partner.edit`; `application.manage`. */
  const allowed: Record<keyof typeof pages, readonly string[]> = {
    partners: ["admin", "ops", "finance"],
    partner: ["admin", "ops", "finance"],
    newPartner: ["admin", "ops"],
    applications: ["admin", "ops"],
    application: ["admin", "ops"],
  };
  const cases = (["admin", "ops", "finance", "content"] as const).flatMap(
    (role) =>
      (Object.keys(pages) as (keyof typeof pages)[]).map(
        (page) => [role, page, allowed[page].includes(role)] as const,
      ),
  );

  it.each(cases)("%s opening %s: allowed %s", async (role, page, ok) => {
    session.current = as(role);
    const digest = await digestOf(pages[page]);
    if (ok) {
      expect(digest).not.toBe(FORBIDDEN);
      expect(digest).not.toMatch(/;401$/u);
    } else {
      expect(digest).toBe(FORBIDDEN);
    }
  });

  /** The permission each action asks for, and so the roles it lets in. */
  const actionRoles: Record<string, readonly string[]> = {
    createPartnerAction: ["admin", "ops"],
    updatePartnerAction: ["admin", "ops"],
    recordTermsAction: ["admin", "ops"],
    saveCoverageAction: ["admin", "ops"],
    saveBlackoutAction: ["admin", "ops"],
    saveMappingAction: ["admin", "finance"],
    // spec 030a (TASK-363): the florist's payout terms, `partner.payout`.
    savePayoutTermsAction: ["admin", "finance"],
    setPartnerStatusAction: ["admin", "ops"],
    markContactedAction: ["admin", "ops"],
    convertApplicationAction: ["admin", "ops"],
    rejectApplicationAction: ["admin", "ops"],
  };

  async function allActions(): Promise<Record<string, unknown>> {
    return {
      ...(await import("../../src/app/admin/(signed-in)/partners/actions.ts")),
      ...(await import("../../src/app/admin/(signed-in)/applications/actions.ts")),
    };
  }

  it("covers every action the two files export", async () => {
    expect(Object.keys(await allActions()).sort()).toEqual(
      Object.keys(actionRoles).sort(),
    );
  });

  it.each(["admin", "ops", "finance", "content"] as const)(
    "each action answers %s by the matrix",
    async (role) => {
      session.current = as(role);
      for (const [name, action] of Object.entries(await allActions())) {
        const digest = await digestOf(() =>
          (action as (f: FormData) => unknown)(new FormData()),
        );
        if (actionRoles[name]?.includes(role) === true) {
          expect(digest, name).not.toBe(FORBIDDEN);
        } else {
          expect(digest, name).toBe(FORBIDDEN);
        }
      }
    },
  );
});

describe("spec 030b supply routes are bound to their permissions (AC-1, AC-36; TASK-443)", () => {
  const UNAUTHORISED = /;401$/u;
  const exportUrl = "https://admin.test/admin/supply/export?country=PL";

  it("the supply CSV answers 401 without a session and 403 to every role but admin", async () => {
    const route =
      await import("../../src/app/admin/(signed-in)/supply/export/route.ts");
    session.current = null;
    expect(await digestOf(() => route.GET(new Request(exportUrl)))).toMatch(
      UNAUTHORISED,
    );
    for (const role of ["ops", "finance", "content"] as const) {
      session.current = as(role);
      expect(
        await digestOf(() => route.GET(new Request(exportUrl))),
        role,
      ).toBe(FORBIDDEN);
    }
    session.current = as("admin");
    const digest = await digestOf(() => route.GET(new Request(exportUrl)));
    expect(digest).not.toBe(FORBIDDEN);
    expect(digest).not.toMatch(UNAUTHORISED);
  });

  it("/admin/supply answers 403 to finance and content and lets admin and ops past", async () => {
    const page =
      await import("../../src/app/admin/(signed-in)/supply/page.tsx");
    const open = () => page.default({ searchParams: Promise.resolve({}) });
    for (const role of ["finance", "content"] as const) {
      session.current = as(role);
      expect(await digestOf(open), role).toBe(FORBIDDEN);
    }
    for (const role of ["admin", "ops"] as const) {
      session.current = as(role);
      expect(await digestOf(open), role).not.toBe(FORBIDDEN);
    }
  });

  it("the Products and prices tab answers 403 to ops, finance and content", async () => {
    const page =
      await import("../../src/app/admin/(signed-in)/partners/[code]/prices/page.tsx");
    const open = () =>
      page.default({ params: Promise.resolve({ code: "pl-waw-01" }) });
    for (const role of ["ops", "finance", "content"] as const) {
      session.current = as(role);
      expect(await digestOf(open), role).toBe(FORBIDDEN);
    }
    session.current = as("admin");
    expect(await digestOf(open)).not.toBe(FORBIDDEN);
  });

  it("setting a bouquet's origin answers 403 to ops and content (catalogue.supplier)", async () => {
    const { setOriginAction } =
      await import("../../src/app/admin/(signed-in)/catalogue/products/actions.ts");
    const data = new FormData();
    data.set("productId", "00000000-0000-4000-8000-000000000003");
    data.set("partnerId", "");
    data.set("expectedUpdatedAt", "");
    for (const role of ["ops", "content"] as const) {
      session.current = as(role);
      expect(await digestOf(() => setOriginAction(data)), role).toBe(FORBIDDEN);
    }
  });
});

describe("/admin/alerts, its detail and its actions are bound to alerts.* (spec 025 AC-29, AC-30; TASK-490)", () => {
  const ALERT = "5c0f3a8e-2b1d-4e6f-9a7c-1d2e3f4a5b6c";
  const alertActions = async () =>
    import("../../src/app/admin/(signed-in)/alerts/actions.ts");

  it.each(["finance", "content"] as const)(
    "the list and the detail answer 403 to %s",
    async (role) => {
      session.current = as(role);
      const list =
        await import("../../src/app/admin/(signed-in)/alerts/page.tsx");
      const detail =
        await import("../../src/app/admin/(signed-in)/alerts/[id]/page.tsx");
      expect(
        await digestOf(() =>
          list.default({ searchParams: Promise.resolve({}) }),
        ),
      ).toBe(FORBIDDEN);
      expect(
        await digestOf(() =>
          detail.default({
            params: Promise.resolve({ id: ALERT }),
            searchParams: Promise.resolve({}),
          }),
        ),
      ).toBe(FORBIDDEN);
    },
  );

  it.each(["finance", "content"] as const)(
    "acknowledge, resolve and the test alert answer 403 to %s before reading the form",
    async (role) => {
      session.current = as(role);
      const actions = await alertActions();
      const form = new FormData();
      form.set("alertId", ALERT);
      form.set("resolution", "fixed");
      expect(await digestOf(() => actions.acknowledgeAlertAction(form))).toBe(
        FORBIDDEN,
      );
      expect(await digestOf(() => actions.resolveAlertAction(form))).toBe(
        FORBIDDEN,
      );
      expect(await digestOf(() => actions.sendTestAlertAction())).toBe(
        FORBIDDEN,
      );
    },
  );

  it.each(["ops", "finance", "content"] as const)(
    "the quiet-hours save answers 403 to %s",
    async (role) => {
      session.current = as(role);
      const actions = await alertActions();
      const form = new FormData();
      form.set("quietStart", "22:00");
      form.set("quietEnd", "06:00");
      form.set("timeZone", "Europe/Warsaw");
      expect(await digestOf(() => actions.saveAlertSettingsAction(form))).toBe(
        FORBIDDEN,
      );
    },
  );
});
