/**
 * T-40 / AC-40, the scope registry's pins of T-42 / AC-42 and T-44 / AC-44 (spec 003 §14 A17;
 * TASK-224).
 *
 * `unreviewedShare()` counts only the keys a page that can be indexed may render. Each case below
 * is watched red under the mutation A17 names for it:
 *
 *  - `review.ts` ignores the scope: fixture (a) reads 54/150 and is not indexable;
 *  - an unmatched key is dropped instead of counted: fixture (c) reads 4/100 and is indexable;
 *  - non-counted keys stay in the denominator: fixture (b) reads 6/150 = 0.04 and is indexable.
 *
 * The fixtures are injected with `withMessageSource` and `withReviewScope` (module path, never the
 * barrel, AC-3) over the real `en` registry entry; the exact values are asserted, not a range.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import type {
  MessageCatalogue,
  MessageSource,
} from "../../src/modules/i18n/messages.ts";
import {
  UNREVIEWED_SHARE_THRESHOLD,
  isLocaleIndexable,
  localeBetaTag,
  resetReviewCache,
  reviewBreakdown,
  unreviewedShare,
} from "../../src/modules/i18n/review.ts";
import {
  NON_INDEXABLE_SCOPE,
  SCOPE_SURFACES,
  ScopeEntrySchema,
  isCounted,
  matchReaches,
  scopeEntryFor,
  withReviewScope,
} from "../../src/modules/i18n/review-scope.ts";
import type { MessageMetaManifest } from "../../src/modules/i18n/schemas.ts";
import { withFixtureReview } from "./support/fixture-review.ts";

const REVIEWED = {
  source: "human",
  reviewed: true,
  reviewedBy: "founder",
  reviewedAt: "2026-10-05T00:00:00Z",
  sourceHash: "a".repeat(64),
} as const;
const UNREVIEWED = {
  source: "machine",
  reviewed: false,
  sourceHash: "b".repeat(64),
} as const;

const CHECKOUT = [
  { match: "checkout", surface: "checkout", paths: ["src/checkout/**"] },
] as const;

interface Fixture {
  readonly source: MessageSource;
}

/**
 * An `en` catalogue of `counted` keys under `shared.` (the first `unreviewed` of them
 * unreviewed), `checkout` keys under `checkout.` and `stray` keys under `zzz.` that no entry
 * matches.
 */
function fixture(spec: {
  readonly counted: number;
  readonly unreviewed: number;
  readonly checkout: number;
  readonly checkoutReviewed: boolean;
  readonly stray?: number;
}): Fixture {
  const catalogue: Record<string, Record<string, string>> = {
    shared: {},
    checkout: {},
    zzz: {},
  };
  const meta: Record<string, typeof REVIEWED | typeof UNREVIEWED> = {};
  const add = (
    namespace: string,
    count: number,
    reviewedAt: (index: number) => boolean,
  ): void => {
    for (let index = 0; index < count; index += 1) {
      const name = `k${String(index)}`;
      (catalogue[namespace] as Record<string, string>)[name] = name;
      meta[`${namespace}.${name}`] = reviewedAt(index) ? REVIEWED : UNREVIEWED;
    }
  };
  add("shared", spec.counted, (index) => index >= spec.unreviewed);
  add("checkout", spec.checkout, () => spec.checkoutReviewed);
  add("zzz", spec.stray ?? 0, () => false);
  const manifest: MessageMetaManifest = meta;
  return {
    source: {
      catalogue: (locale) =>
        locale === "en" ? (catalogue as MessageCatalogue) : undefined,
      meta: (locale) => (locale === "en" ? manifest : undefined),
    },
  };
}

async function within<T>(
  { source }: Fixture,
  entries: readonly unknown[],
  body: () => T,
): Promise<T> {
  resetReviewCache();
  try {
    return await withFixtureReview(source, () =>
      withReviewScope(entries, body),
    );
  } finally {
    resetReviewCache();
  }
}

const fixtureA = fixture({
  counted: 100,
  unreviewed: 4,
  checkout: 50,
  checkoutReviewed: false,
});

describe("the share counts only keys an indexable page can render (AC-40)", () => {
  it("(a) leaves 50 unreviewed checkout keys out of both numbers", async () => {
    await within(fixtureA, CHECKOUT, () => {
      expect(unreviewedShare("en")).toBe(4 / 100);
      expect(unreviewedShare("en")).toBe(0.04);
      expect(isLocaleIndexable("en")).toBe(true);
      expect(localeBetaTag("en")).toBe(false);
      expect(reviewBreakdown("en")).toEqual({
        counted: 100,
        notCounted: 50,
        unreviewedCounted: 4,
      });
    });
  });

  it("(a) counts them all once the entry is removed", async () => {
    await within(fixtureA, [], () => {
      expect(unreviewedShare("en")).toBe(54 / 150);
      expect(isLocaleIndexable("en")).toBe(false);
      expect(localeBetaTag("en")).toBe(true);
    });
  });

  it("(b) 6 unreviewed counted keys are 0.06 whatever the checkout keys say", async () => {
    await within(
      fixture({
        counted: 100,
        unreviewed: 6,
        checkout: 50,
        checkoutReviewed: true,
      }),
      CHECKOUT,
      () => {
        expect(unreviewedShare("en")).toBe(6 / 100);
        expect(isLocaleIndexable("en")).toBe(false);
        expect(localeBetaTag("en")).toBe(true);
      },
    );
  });

  it("(c) counts a key no entry matches: 10 stray keys make 14/110", async () => {
    await within(
      fixture({
        counted: 100,
        unreviewed: 4,
        checkout: 50,
        checkoutReviewed: false,
        stray: 10,
      }),
      CHECKOUT,
      () => {
        expect(unreviewedShare("en")).toBe(14 / 110);
        expect(isLocaleIndexable("en")).toBe(false);
      },
    );
  });

  it("(d) a scope that matches every key scores 1 and fails closed", async () => {
    await within(
      fixture({
        counted: 100,
        unreviewed: 0,
        checkout: 50,
        checkoutReviewed: true,
      }),
      [
        ...CHECKOUT,
        { match: "shared", surface: "demo", paths: ["src/demo/**"] },
      ],
      () => {
        expect(unreviewedShare("en")).toBe(1);
        expect(isLocaleIndexable("en")).toBe(false);
      },
    );
  });

  it("never answers from a cache built under another registry", async () => {
    resetReviewCache();
    try {
      await withFixtureReview(fixtureA.source, async () => {
        await withReviewScope(CHECKOUT, () => {
          expect(reviewBreakdown("en").counted).toBe(100);
        });
        // No resetReviewCache() between the two scopes: the cache must key on the registry.
        await withReviewScope([], () => {
          expect(reviewBreakdown("en").counted).toBe(150);
          expect(unreviewedShare("en")).toBe(54 / 150);
        });
      });
    } finally {
      resetReviewCache();
    }
  });

  it("answers from the committed registry again after a scope has been swapped", async () => {
    const before = unreviewedShare("en");
    await within(fixtureA, CHECKOUT, () => {
      expect(unreviewedShare("en")).toBe(0.04);
    });
    expect(unreviewedShare("en")).toBe(before);
  });
});

describe("the registry (AC-41's module-load half, A17 clause 2)", () => {
  it("parses at load, and holds spec 010's checkout and confirmation entries (TASK-201, TASK-203)", () => {
    const paths = [
      "src/app/[locale]/(checkout)/**",
      "src/app/[locale]/@header/(checkout)/**",
      "src/app/api/checkout/**",
      "src/app/(dev)/dev/components/**",
      "src/modules/checkout/**",
      "src/config/checkout.ts",
    ];
    // Spec 018 §14 C.13 (TASK-344): the buyer account's routes and its auth surface.
    const account = [
      "src/app/[locale]/(account)/**",
      "src/app/[locale]/@header/(account)/**",
      "src/app/api/auth/buyer/**",
      "src/lib/auth/buyer.ts",
    ];
    // Spec 018 §14 C.7.2 (TASK-352): the account's details form prints these subtrees verbatim.
    const accountShared = ["buyer", "error", "field"];
    const checkoutAccountView =
      "src/app/[locale]/(checkout)/_views/AccountTouchpoints.tsx";
    expect(NON_INDEXABLE_SCOPE).toEqual([
      ...[
        // TASK-419: the checkout's account touchpoints.
        "account",
        "action",
        // The basket page and its date-gone notice (spec 010 §14 A-founder-2026-10-22; TASK-349),
        // and TASK-204's checkout page subtrees.
        "addons",
        "basket",
        "buyer",
        "card",
        "closed",
        // TASK-497: the date step's fully booked line and next free date.
        "coverage",
        // Spec 050 (TASK-486): the reduction lines, the offer's notes and the credit controls.
        "credit",
        "reduction",
        "referral",
        "date",
        "demo",
        "error",
        "expired",
        // TASK-422: the express checkout panel on the pay step.
        "express",
        "field",
        "placeKind",
        // Spec 049 (TASK-482): the monthly plan's rows on the review and pay steps.
        "plan",
        "price",
        "privacy",
        "progress",
        "recipient",
        "review",
        "step",
        "summary",
      ].map((subtree) => ({
        match: `checkout.${subtree}.*`,
        surface: "checkout",
        paths: [
          ...paths,
          ...(accountShared.includes(subtree) ? account : []),
          // TASK-580: the invoice PDF names a referral reduction with the basket's label.
          ...(subtree === "reduction" ? ["src/modules/invoices/pdf/**"] : []),
        ],
      })),
      // TASK-344: the account's order detail prints the confirmation's cancel line and dialog.
      {
        match: "confirmation",
        surface: "orderConfirmation",
        paths: [...paths, ...account],
      },
      // Spec 018 §7 (TASK-338): the tracking routes read the tracking copy; TASK-333's buyer
      // emails print its labels, refund line, photo alt text and eyebrow verbatim; TASK-340's
      // post-purchase block prints its contact line, calendar and share tiles on the confirmation.
      {
        match: "tracking",
        surface: "orderTracking",
        paths: [
          "src/app/[locale]/(track)/**",
          "src/modules/notifications/emails/**",
          ...paths,
          ...account,
        ],
      },
      // TASK-344: the account's sign-in page, order list and order detail; TASK-353's one-click
      // reminder stop answers the done sentence as plain text.
      // TASK-419, TASK-420: the provider buttons and the save box, reused on checkout steps 1 and 3.
      {
        match: "auth",
        surface: "orderTracking",
        paths: [...account, checkoutAccountView],
      },
      {
        match: "account",
        surface: "orderTracking",
        paths: [
          ...account,
          "src/modules/customers/reminder-http.ts",
          "src/modules/referrals/ui/CreditViews.tsx",
          checkoutAccountView,
        ],
      },
      // Spec 050 (TASK-486): the share block on the confirmation, the account and B1.
      {
        match: "orderConfirmation",
        surface: "orderConfirmation",
        paths: [
          ...paths,
          ...account,
          "src/modules/notifications/emails/**",
          "src/modules/referrals/ui/ShareBlock.tsx",
        ],
      },
      // TASK-339's lookup; spec 049 (TASK-483): the plan status and public cancel pages.
      ...["trackLookup", "planStatus", "planCancel"].map((match) => ({
        match,
        surface: "orderTracking",
        paths: ["src/app/[locale]/(track)/**"],
      })),
      // Spec 013 §7 (TASK-255): the payments module names the decline keys; B1's preheader is
      // the confirmation's line (TASK-333), and B1 prints the pay step's cancellation sentence.
      ...(
        [
          ["payments.error.*", "checkout", []],
          ["payments.step.*", "checkout", []],
          [
            "payments.confirmation.*",
            "orderConfirmation",
            ["src/modules/notifications/emails/**"],
          ],
          [
            "checkout.legal.*",
            "checkout",
            ["src/modules/notifications/emails/**"],
          ],
        ] as const
      ).map(([match, surface, email]) => ({
        match,
        surface,
        paths: [
          ...paths,
          "src/modules/payments/**",
          // Spec 021's pre-pay risk checks (TASK-493, TASK-521).
          "src/modules/risk/**",
          "src/app/api/webhooks/**",
          "src/app/api/internal/payments/**",
          "src/app/api/internal/jobs/**",
          ...email,
        ],
      })),
      // Spec 011 §7 (TASK-212): the florist surface under `FLORIST_BASE_PATH` and its email.
      // `floristInbox` is counted since TASK-210: the indexable walkthrough prints its labels.
      ...(
        [
          ["floristAuth", "florist"],
          ["emails.floristSignIn.*", "email"],
        ] as const
      ).map(([match, surface]) => ({
        match,
        surface,
        paths: [
          "src/app/vendor/**",
          "src/modules/partners/auth/**",
          "src/lib/auth/florist.ts",
        ],
      })),
      // TASK-332, spec 016 §5.3: the email layout, the florist emails and the WhatsApp copy.
      // TASK-395: the waitlist's confirmation email.
      ...[
        "emails.layout.*",
        "emails.florist.*",
        "emails.buyer.*",
        "emails.waitlist.*",
      ].map((match) => ({
        match,
        surface: "email",
        paths: ["src/modules/notifications/emails/**"],
      })),
      // TASK-339: T16, the tracking lookup's answer, rendered by the email module and sent from
      // the lookup's seams under `(track)`.
      {
        match: "emails.account.*",
        surface: "email",
        paths: [
          "src/modules/notifications/emails/**",
          "src/app/[locale]/(track)/**",
          ...account,
        ],
      },
      {
        match: "whatsapp.florist.*",
        surface: "email",
        paths: ["src/modules/notifications/emails/**"],
      },
      // Spec 022a (TASK-370, TASK-371): B9, and the review form with its opt-out page.
      {
        match: "emails.reviewInvite.*",
        surface: "email",
        paths: ["src/modules/notifications/emails/**"],
      },
      ...["reviews.form.*", "reviews.stop.*"].map((match) => ({
        match,
        surface: "orderTracking",
        paths: [
          "src/app/[locale]/(review)/**",
          "src/app/[locale]/@header/(review)/**",
        ],
      })),
      // TASK-214: the inbox pages' own lines; TASK-332's florist emails reuse them verbatim.
      {
        match: "floristInbox.page.*",
        surface: "florist",
        paths: [
          "src/app/vendor/**",
          "src/modules/partners/auth/**",
          "src/lib/auth/florist.ts",
          "src/modules/notifications/emails/**",
        ],
      },
      // Spec 026a (TASK-354): the paused notice, on the florist pages only.
      {
        match: "floristInbox.paused.*",
        surface: "florist",
        paths: [
          "src/app/vendor/**",
          "src/modules/partners/auth/**",
          "src/lib/auth/florist.ts",
        ],
      },
      // Spec 030b (TASK-444): My bouquets, on the florist pages only.
      {
        match: "floristInbox.bouquets.*",
        surface: "florist",
        paths: [
          "src/app/vendor/**",
          "src/modules/partners/auth/**",
          "src/lib/auth/florist.ts",
          "src/modules/partners/portal/**",
        ],
      },
      // Spec 024 (TASK-498): the florist's "Your days" page.
      {
        match: "florist.days.*",
        surface: "florist",
        paths: [
          "src/app/vendor/**",
          "src/modules/partners/auth/**",
          "src/lib/auth/florist.ts",
          "src/modules/partners/ui/portal/**",
        ],
      },
      // Spec 049 (TASK-483) and TASK-365: the plan emails and the florist's payout statement.
      ...["emails.plan.*", "emails.floristPayoutStatement.*"].map((match) => ({
        match,
        surface: "email",
        paths: ["src/modules/notifications/emails/**"],
      })),
      // TASK-213: the founder's application alert, an email.
      {
        match: "emails.floristApplicationAlert.*",
        surface: "email",
        paths: ["src/modules/partners/application/alert.ts"],
      },
      // Spec 018 §7 (TASK-342): the invoice PDF's labels, a document on no page.
      {
        match: "invoice",
        surface: "email",
        paths: [
          "src/modules/invoices/pdf/**",
          "src/app/[locale]/(account)/account/invoices/**",
        ],
      },
      // Spec 011 (TASK-210): the application and sent pages, noindex, on route files of their own;
      // TASK-213 adds the form's schema and the alert, which read `forFlorists.apply.*` keys.
      ...["forFlorists.apply.*", "forFlorists.sent.*"].map((match) => ({
        match,
        surface: "florist",
        paths: [
          "src/app/[locale]/for-florists/apply/**",
          "src/app/[locale]/fuer-floristen/bewerben/**",
          "src/app/[locale]/dla-kwiaciarni/zglos-sie/**",
          "src/modules/partners/ui/apply/**",
          "src/modules/partners/application/schema.ts",
          "src/modules/partners/application/alert.ts",
        ],
      })),
    ]);
    // The address-format labels are read by a shared module (`src/modules/i18n/address.ts`), so
    // they count: no entry may reach them.
    expect(
      scopeEntryFor("checkout.address.postcode", NON_INDEXABLE_SCOPE),
    ).toBeUndefined();
    for (const entry of NON_INDEXABLE_SCOPE) {
      expect(ScopeEntrySchema.safeParse(entry).success).toBe(true);
    }
    expect(SCOPE_SURFACES).toEqual([
      "checkout",
      "orderConfirmation",
      "orderTracking",
      "florist",
      "admin",
      "demo",
      "dev",
      "email",
    ]);
  });

  it("refuses a malformed entry rather than skipping it", async () => {
    const entry = { match: "checkout", surface: "checkout", paths: ["a/**"] };
    await expect(
      withReviewScope([{ ...entry, surface: "billing" }], () => 0),
    ).rejects.toThrow();
    for (const match of ["*", "a.b", "", "checkout.", ".*", "1abc"]) {
      await expect(
        withReviewScope([{ ...entry, match }], () => 0),
        match,
      ).rejects.toThrow();
    }
    await expect(
      withReviewScope([{ ...entry, paths: [] }], () => 0),
    ).rejects.toThrow();
    await expect(
      withReviewScope([{ ...entry, extra: true }], () => 0),
    ).rejects.toThrow();
  });

  it("matches a namespace or a dot prefix and nothing wider", () => {
    expect(matchReaches("checkout", "checkout.step.review")).toBe(true);
    expect(matchReaches("checkout", "checkout")).toBe(true);
    expect(matchReaches("checkout", "checkoutFoo.step")).toBe(false);
    expect(matchReaches("meta.checkout.*", "meta.checkout.title")).toBe(true);
    expect(matchReaches("meta.checkout.*", "meta.checkoutX.title")).toBe(false);
    expect(matchReaches("meta.checkout.*", "meta.home.title")).toBe(false);
  });

  it("counts a key unless an entry matches it", async () => {
    await withReviewScope(CHECKOUT, () => {
      expect(isCounted("checkout.step.review")).toBe(false);
      expect(isCounted("common.back")).toBe(true);
      expect(isCounted("checkoutTypo.step")).toBe(true);
      expect(scopeEntryFor("checkout.step.review")?.surface).toBe("checkout");
    });
  });
});

describe("what AC-42 keeps (A17 clause 3)", () => {
  it("leaves the threshold at 5 %", () => {
    expect(UNREVIEWED_SHARE_THRESHOLD).toBe(0.05);
  });

  it("keeps de and pl out of the index on the committed tree", () => {
    for (const locale of ["de", "pl"]) {
      expect(isLocaleIndexable(locale), locale).toBe(false);
      expect(localeBetaTag(locale), locale).toBe(true);
    }
  });
});

describe("the docs state the scope rule (AC-44)", () => {
  const root = resolve(__dirname, "../..");
  const squash = (text: string): string => text.replace(/\s+/g, " ");
  const runbook = squash(
    readFileSync(resolve(root, "docs/runbooks/i18n-translations.md"), "utf8"),
  );
  const header = squash(
    readFileSync(resolve(root, "src/modules/i18n/review.ts"), "utf8"),
  );

  it("names the registry, check 11 and the counted default in the runbook", () => {
    expect(runbook).toContain("src/modules/i18n/review-scope.ts");
    expect(runbook).toContain("check 11");
    expect(runbook).toContain("A key that no entry matches counts");
  });

  it("carries the first two sentences of A17 clause 5", () => {
    expect(runbook).toContain("Not counted is not exempt from review.");
    expect(runbook).toContain(
      "Checkout, confirmation, tracking and buyer emails state prices, dates, cutoffs, withdrawal terms and what the buyer agrees to.",
    );
  });

  it("names the registry in the review.ts header", () => {
    expect(header).toContain("review-scope.ts");
    expect(header).toContain("The scope rule");
  });
});
