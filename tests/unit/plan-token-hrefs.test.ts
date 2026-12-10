/**
 * The plan page's links for a real plan token (spec 049 §2 "Cancelling", AC-17; TASK-612, QA-8b).
 *
 * A plan token is `signed-link`'s `sign("plan", ...)`: base64url, a dot, base64url (mixed case,
 * `_`, `-`, `.`). The page's "Cancel monthly flowers" href and the cancel action's redirect were
 * built with `localePath(locale, "home", "plan", token)`, whose leaf segments must be lowercase
 * slugs, so every real token threw (the tracking page's 500, TASK-609). The page and the action
 * run here with their reads stubbed; the hrefs come from the real `localePath`.
 */
import { isValidElement } from "react";
import { z } from "zod";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN =
  "eyJwdWJsaWNUb2tlbiI6IlBsYW5Ub2tlbl9BYmNEZWYtMTIzNCIsInZlcnNpb24iOjF9.Qm_A-zZ9yX.k";
const PLAN = "00000000-0000-4000-8000-0000000000a1";

const seen = vi.hoisted(() => ({ redirects: [] as string[] }));

vi.mock("next/navigation", () => ({
  notFound: (): never => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string): never => {
    seen.redirects.push(url);
    throw new Error("NEXT_REDIRECT");
  },
}));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (): void => undefined,
  getTranslations: (): Promise<(key: string) => string> =>
    Promise.resolve((key: string) => key),
}));

vi.mock("@/modules/seo", () => ({ transactionalMetadata: () => ({}) }));
vi.mock("@/modules/catalog", () => ({ listTiers: () => Promise.resolve([]) }));
vi.mock("@/modules/orders", () => ({
  tracking: { linkFor: () => Promise.resolve("") },
}));
vi.mock("@/modules/subscriptions", () => ({
  planStatusView: () =>
    Promise.resolve({
      subscriptionId: PLAN,
      status: "active",
      countryIso: "PL",
      sku: "plan-sku",
      tierKey: "size_m",
      deliveries: [],
    }),
}));

vi.mock("../../src/app/[locale]/(track)/plan/[token]/plan-status.ts", () => ({
  CancelStateSchema: z.enum(["review", "done"]).optional(),
  cancelReviewFor: () => Promise.resolve(null),
  planForToken: () => Promise.resolve(PLAN),
  confirmCancel: () => Promise.resolve(true),
}));

vi.mock(
  "../../src/app/[locale]/(track)/plan/[token]/PlanStatusPage.tsx",
  () => ({
    PlanStatusPage: (): null => null,
  }),
);

const { default: PlanStatusRoute } =
  await import("../../src/app/[locale]/(track)/plan/[token]/page.tsx");
const { confirmPlanCancel } =
  await import("../../src/app/[locale]/(track)/plan/[token]/actions.ts");

async function cancelHrefFor(locale: string): Promise<unknown> {
  const element = await PlanStatusRoute({
    params: Promise.resolve({ locale, token: TOKEN }),
    searchParams: Promise.resolve({}),
  });
  if (!isValidElement<{ cancelHref?: unknown }>(element)) {
    throw new Error("the plan page rendered no element");
  }
  return element.props.cancelHref;
}

describe("plan page hrefs for a real plan token", () => {
  beforeEach(() => {
    seen.redirects.length = 0;
  });

  it("links 'Cancel monthly flowers' to the review step under the token", async () => {
    expect(await cancelHrefFor("en")).toBe(`/en/plan/${TOKEN}?cancel=review`);
  });

  it("keeps the locale prefix of the page it serves", async () => {
    expect(await cancelHrefFor("de")).toBe(`/de/plan/${TOKEN}?cancel=review`);
  });

  it("redirects a confirmed cancel to the done step under the token", async () => {
    await expect(confirmPlanCancel("en", TOKEN)).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(seen.redirects).toEqual([`/en/plan/${TOKEN}?cancel=done`]);
  });
});
