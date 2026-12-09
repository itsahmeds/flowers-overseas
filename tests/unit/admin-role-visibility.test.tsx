/**
 * TASK-592: what each admin role sees on three surfaces (spec 030b §2 and §13 Q1, spec 012 AC-4
 * and §2.6, spec 024 §5.3). No database: the reads each page makes are mocked, the guard is real.
 *
 *  - ADM-1: the product editor's Margin tab (florist payouts, our margin) is in the tab list and
 *    opens only with `finance.view`; `marginTab` returns nothing and opens no transaction without
 *    it, so the data cannot be read around the page.
 *  - ADM-6: the florist Capacity tab answers 403 to a role that cannot open the florist page
 *    (`partner.edit` or `partner.payout`), before it reads the florist.
 *  - ADM-11: each admin home counter that links somewhere is shown only to a role whose nav has
 *    that page, and links to it; the orders count is not shown without `orders.view`.
 */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminSession } from "../../src/lib/auth/admin.ts";
import type {
  CatalogueDeps,
  ProductEditorView,
} from "../../src/modules/admin/index.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

const session = vi.hoisted(() => ({ current: null as AdminSession | null }));
const reads = vi.hoisted(() => ({
  productEditorView: vi.fn(),
  partnerHead: vi.fn(),
}));

vi.mock("@/lib/auth/admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/auth/admin.ts")>()),
  getAdminSession: () => Promise.resolve(session.current),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
}));
vi.mock("@/modules/admin", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/admin/index.ts")
  >()),
  productEditorView: reads.productEditorView,
  catalogueBackupWarning: () => Promise.resolve(false),
  adminHomeCounts: () =>
    Promise.resolve({
      ordersToday: 3,
      newApplications: 2,
      partnersByStatus: { active: 1 },
    }),
  publishHomeCounts: () =>
    Promise.resolve({ waitingToPublish: 1, awaitingReview: [] }),
  alertLogFacts: () => Promise.resolve({ openUrgent: 0 }),
}));
vi.mock("@/modules/partners", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/partners/index.ts")
  >()),
  partnerHead: reads.partnerHead,
}));

const { adminNavFor, adminT, marginTab } =
  await import("../../src/modules/admin/index.ts");
const { AdminCounter } =
  await import("../../src/modules/ui/admin/AdminChrome.tsx");
const { AdminTabs } = await import("../../src/modules/ui/admin/AdminData.tsx");

type Role = AdminSession["roles"][number];
const ROLES = ["admin", "ops", "finance", "content"] as const;
const FORBIDDEN = "NEXT_HTTP_ERROR_FALLBACK;403";
const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";

function as(role: Role): AdminSession {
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
      : `other: ${error instanceof Error ? error.message : String(error)}`;
  }
  return "no error";
}

/** Every element in an unrendered tree whose type is `type`, in document order. */
function elementsOf(
  node: ReactNode,
  type: unknown,
): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap((n) => elementsOf(n, type));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  const own = node.type === type ? [node] : [];
  return [...own, ...elementsOf(node.props.children as ReactNode, type)];
}

const VIEW = {
  id: "00000000-0000-4000-8000-0000000000aa",
  sku: "FO-TEST-1",
  details: {},
  status: "draft",
  source: "real",
  coreRank: null,
  firstActiveAt: null,
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  tiers: [],
  copy: [],
  prices: [],
  mappings: [],
  exposed: false,
  windowOpen: false,
  unmet: [],
  countries: [],
  florists: [],
  reviewerLocales: [],
} as unknown as ProductEditorView;

beforeEach(() => {
  reads.productEditorView.mockReset().mockResolvedValue(VIEW);
  reads.partnerHead.mockReset().mockResolvedValue(undefined);
});

async function productPage(
  role: Role,
  tab: string,
): Promise<{ digest: string; tree: ReactNode }> {
  session.current = as(role);
  const page =
    await import("../../src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx");
  let tree: ReactNode = null;
  const digest = await digestOf(async () => {
    tree = await page.default({
      params: Promise.resolve({ sku: VIEW.sku }),
      searchParams: Promise.resolve({ tab }),
    });
  });
  return { digest, tree };
}

describe("ADM-1: the product Margin tab needs finance.view (spec 030b §2, §13 Q1)", () => {
  it.each(["ops", "finance", "content"] as const)(
    "?tab=margin answers 403 to %s before the product is read",
    async (role) => {
      const { digest } = await productPage(role, "margin");
      expect(digest).toBe(FORBIDDEN);
      expect(reads.productEditorView).not.toHaveBeenCalled();
    },
  );

  it("?tab=margin opens for admin", async () => {
    const { digest } = await productPage("admin", "margin");
    expect(digest).toBe("no error");
  });

  it.each([
    ["admin", true],
    ["ops", false],
    ["finance", false],
    ["content", false],
  ] as const)("the tab list for %s has Margin: %s", async (role, shown) => {
    const { digest, tree } = await productPage(role, "details");
    expect(digest).toBe("no error");
    const [tabs] = elementsOf(tree, AdminTabs);
    const keys = (tabs?.props.tabs as readonly { key: string }[]).map(
      (t) => t.key,
    );
    expect(keys.includes("margin")).toBe(shown);
    expect(keys).toContain("madeBy");
  });

  it.each(["ops", "finance", "content"] as const)(
    "marginTab returns nothing to %s and opens no transaction",
    async (role) => {
      const run = vi.fn(() => Promise.resolve(["figures"]));
      const rows = await marginTab({ roles: [role] }, VIEW.id, "PL", {
        run: run as unknown as CatalogueDeps["run"],
      });
      expect(rows).toEqual([]);
      expect(run).not.toHaveBeenCalled();
    },
  );

  it("marginTab reads the figures for admin", async () => {
    const run = vi.fn(() => Promise.resolve(["figures"]));
    const rows = await marginTab({ roles: ["admin"] }, VIEW.id, "PL", {
      run: run as unknown as CatalogueDeps["run"],
    });
    expect(rows).toEqual(["figures"]);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("ADM-6: the florist Capacity tab needs the florist page's permission (spec 024 §5.3)", () => {
  async function capacity(role: Role): Promise<string> {
    session.current = as(role);
    const page =
      await import("../../src/app/admin/(signed-in)/partners/[code]/capacity/page.tsx");
    return digestOf(() =>
      page.default({ params: Promise.resolve({ code: "TEST-FL" }) }),
    );
  }

  it("answers 403 to content before the florist is read", async () => {
    expect(await capacity("content")).toBe(FORBIDDEN);
    expect(reads.partnerHead).not.toHaveBeenCalled();
  });

  it.each(["admin", "ops", "finance"] as const)(
    "lets %s past the guard (an unknown florist is a 404)",
    async (role) => {
      expect(await capacity(role)).toBe(NOT_FOUND);
      expect(reads.partnerHead).toHaveBeenCalledTimes(1);
    },
  );
});

describe("ADM-11: home counters link only to pages the role opens (spec 012 §2.6)", () => {
  async function counters(
    role: Role,
  ): Promise<{ label: unknown; href: unknown }[]> {
    session.current = as(role);
    const page = await import("../../src/app/admin/(signed-in)/page.tsx");
    const tree = await page.default();
    return elementsOf(tree, AdminCounter).map((c) => ({
      label: c.props.label,
      href: c.props.href,
    }));
  }

  const orders = {
    label: adminT("admin.home.ordersToday"),
    href: "/admin/orders",
  };
  const applications = {
    label: adminT("admin.home.applicationsNew"),
    href: "/admin/applications",
  };
  const partners = {
    label: adminT("admin.home.partnersByStatus"),
    href: "/admin/partners",
  };
  const alerts = {
    label: adminT("admin.alerts.home.counter"),
    href: "/admin/alerts",
  };
  const publish = {
    label: adminT("admin.home.waitingToPublish"),
    href: "/admin/publish",
  };
  const review = {
    label: adminT("admin.home.awaitingReview"),
    href: undefined,
  };

  it.each([
    ["admin", [orders, applications, partners, alerts, publish, review]],
    ["ops", [orders, applications, partners, alerts, review]],
    ["finance", [orders, partners, review]],
    ["content", [publish, review]],
  ] as const)("%s sees exactly its counters", async (role, expected) => {
    expect(await counters(role)).toEqual(expected);
  });

  it.each(ROLES)("every link %s gets is in its nav", async (role) => {
    const allowed = new Set(adminNavFor([role]).map((item) => item.href));
    for (const { href } of await counters(role)) {
      if (href !== undefined) expect(allowed.has(String(href))).toBe(true);
    }
  });
});
