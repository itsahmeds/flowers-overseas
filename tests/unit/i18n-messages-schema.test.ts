/**
 * T-04 (meta half) and the catalogue/manifest invariants of AC-4 and AC-23 (TASK-038).
 *
 * Three things are asserted, in order of how expensive they would be to discover later:
 *
 *  1. **`MESSAGE_META_COLUMNS` is a literal pin on spec 002 §5.1's `message_catalog` review
 *     columns.** Editing `MessageMetaSchema` or the column names alone fails here, which is the
 *     whole of AC-4's third clause: spec 012 mirrors this manifest into the table instead of
 *     translating field names.
 *  2. **The schemas reject the shapes that would otherwise fail silently** — a non-string leaf,
 *     an empty message, an unknown meta field, a non-sha256 `sourceHash`, and `reviewed: true`
 *     with no reviewer or date.
 *  3. **Every shipped manifest parses and covers every key of its own catalogue**, for all four
 *     locales including the thin `en-gb` override. A key with no review record is a key whose
 *     honesty `unreviewedShare()` (TASK-039) cannot judge, so `isLocaleIndexable()` would answer
 *     from incomplete data.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import enSource from "../../messages/en.json";
import type { Messages } from "../../src/modules/i18n";
import {
  MESSAGE_META_COLUMNS,
  MessageMetaManifestSchema,
  MessageMetaSchema,
  MessagesSchema,
  REPO_ONLY_META_FIELDS,
} from "../../src/modules/i18n/schemas.ts";
import { messageApproval } from "./support/approval.ts";

const repoRoot = resolve(__dirname, "../..");
const messagesDir = join(repoRoot, "messages");

/** The catalogues this spec ships, `en` first: everything else resolves through it. */
const LOCALES = ["en", "en-gb", "de", "pl"] as const;

const readJson = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(messagesDir, name), "utf8")) as Record<
    string,
    unknown
  >;

const flatten = (
  tree: Record<string, unknown>,
  prefix = "",
): Record<string, string> => {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") flat[path] = value;
    else if (typeof value === "object" && value !== null)
      Object.assign(flat, flatten(value as Record<string, unknown>, path));
  }
  return flat;
};

const sha256 = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");

const enFlat = flatten(readJson("en.json"));

/** A valid machine record, for tests that break exactly one field. */
const machineMeta = {
  source: "machine",
  sourceHash: sha256("x"),
} as const;

describe("MESSAGE_META_COLUMNS (AC-4, T-04)", () => {
  it("maps every `MessageMetaSchema` field onto spec 002 §5.1's review columns", () => {
    // The review columns left the manifest with spec 012b slice B: the ledger holds review.
    expect(MESSAGE_META_COLUMNS).toEqual({
      source: "source",
      sourceHash: "source_hash",
    });
  });

  it("accounts for every schema field as either a column or a repo-only field", () => {
    const schemaFields = Object.keys(MessageMetaSchema.shape).sort();

    expect(schemaFields).toEqual(
      [...Object.keys(MESSAGE_META_COLUMNS), ...REPO_ONLY_META_FIELDS].sort(),
    );
  });

  it("keeps `retained` repo-only: `message_catalog` has no such column", () => {
    expect(REPO_ONLY_META_FIELDS).toEqual(["retained"]);
    expect(Object.values(MESSAGE_META_COLUMNS)).not.toContain("retained");
  });

  it("names the columns spec 002 §5.1 actually declares for `message_catalog`", () => {
    const spec = readFileSync(join(repoRoot, "specs/002-schema-v1.md"), "utf8");
    // The declaration line, not a balanced-paren match: `source CHECK IN ('human','machine')`
    // contains parentheses of its own.
    const declaration =
      spec.split("\n").find((line) => line.includes("`message_catalog(")) ?? "";

    expect(declaration).not.toBe("");
    for (const column of Object.values(MESSAGE_META_COLUMNS)) {
      expect(declaration, column).toContain(column);
    }
  });
});

describe("MessagesSchema", () => {
  it("accepts a nested catalogue of ICU strings", () => {
    expect(
      MessagesSchema.parse({
        errors: { notFound: { heading: "Page not found" } },
        common: {
          floristCount: "{count, plural, one {# florist} other {# florists}}",
        },
      }),
    ).toEqual({
      errors: { notFound: { heading: "Page not found" } },
      common: {
        floristCount: "{count, plural, one {# florist} other {# florists}}",
      },
    });
  });

  it("rejects a non-string leaf, an array and an empty message", () => {
    expect(MessagesSchema.safeParse({ meta: { count: 3 } }).success).toBe(
      false,
    );
    expect(MessagesSchema.safeParse({ meta: { list: ["a"] } }).success).toBe(
      false,
    );
    expect(MessagesSchema.safeParse({ meta: { heading: "" } }).success).toBe(
      false,
    );
  });

  it("rejects a key that is not a camelCase identifier", () => {
    expect(MessagesSchema.safeParse({ "meta.home": "x" }).success).toBe(false);
    expect(MessagesSchema.safeParse({ "not a key": "x" }).success).toBe(false);
  });
});

describe("MessageMetaSchema", () => {
  it("accepts an unreviewed machine draft with a hash and nothing else", () => {
    expect(MessageMetaSchema.parse(machineMeta)).toEqual(machineMeta);
  });

  it("accepts a human record and the `retained` escape", () => {
    const human = { source: "human", sourceHash: sha256("x"), retained: true };

    expect(MessageMetaSchema.parse(human)).toEqual(human);
  });

  it("rejects `reviewed: true` without a reviewer and a date", () => {
    expect(
      MessageMetaSchema.safeParse({ ...machineMeta, reviewed: true }).success,
    ).toBe(false);
    expect(
      MessageMetaSchema.safeParse({
        ...machineMeta,
        reviewed: true,
        reviewedBy: "founder",
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown field, an unknown source and a non-sha256 hash", () => {
    expect(
      MessageMetaSchema.safeParse({ ...machineMeta, translator: "x" }).success,
    ).toBe(false);
    expect(
      MessageMetaSchema.safeParse({ ...machineMeta, source: "llm" }).success,
    ).toBe(false);
    expect(
      MessageMetaSchema.safeParse({ ...machineMeta, sourceHash: "abc" })
        .success,
    ).toBe(false);
    expect(
      MessageMetaSchema.safeParse({
        ...machineMeta,
        sourceHash: sha256("x").toUpperCase(),
      }).success,
    ).toBe(false);
  });
});

describe("the shipped catalogues and manifests", () => {
  it("pairs every committed catalogue with exactly one manifest", () => {
    // Pseudo-locales (`en-XA`, `ar-XB`, TASK-042) are generated and git-ignored, carry no review
    // metadata by definition and are never indexable, so they are excluded by name rather than
    // by hoping nobody ran `pnpm i18n:pseudo` before `pnpm test`.
    const files = readdirSync(messagesDir).filter(
      (name) => !/-(?:XA|XB)\./.test(name),
    );
    const catalogues = files
      .filter((name) => name.endsWith(".json") && !name.endsWith(".meta.json"))
      .map((name) => name.replace(/\.json$/, ""))
      .sort();

    expect(catalogues).toEqual([...LOCALES].sort());
    for (const locale of catalogues) {
      expect(files, locale).toContain(`${locale}.meta.json`);
    }
  });

  for (const locale of LOCALES) {
    it(`parses \`${locale}.json\` as a catalogue and \`${locale}.meta.json\` as a manifest`, () => {
      expect(
        MessagesSchema.safeParse(readJson(`${locale}.json`)).success,
        locale,
      ).toBe(true);
      expect(
        MessageMetaManifestSchema.safeParse(readJson(`${locale}.meta.json`))
          .success,
        locale,
      ).toBe(true);
    });

    it(`covers every \`${locale}\` key with a review record and no orphan record`, () => {
      const keys = Object.keys(flatten(readJson(`${locale}.json`))).sort();
      const manifest = Object.keys(readJson(`${locale}.meta.json`)).sort();

      expect(manifest, locale).toEqual(keys);
    });

    it(`hashes every \`${locale}\` record against the \`en\` value it came from`, () => {
      const manifest = MessageMetaManifestSchema.parse(
        readJson(`${locale}.meta.json`),
      );

      for (const [key, meta] of Object.entries(manifest)) {
        const sourceValue = enFlat[key];
        expect(sourceValue, `${locale}/${key} exists in en.json`).toBeDefined();
        expect(meta.sourceHash, `${locale}/${key}`).toBe(
          sha256(sourceValue ?? ""),
        );
      }
    });
  }

  /**
   * The English the founder has skimmed, and the exact list of what he has not (TASK-084).
   *
   * A copy pass reworded seven shipped keys, and spec 004 §14 A5 binds it to hand the reworded
   * strings back to the founder rather than re-attest them itself — so `reviewed: false` with no
   * `reviewedBy` is the honest record, and this array is the queue. It is pinned rather than
   * counted because "some keys are unreviewed" is a state that grows quietly: adding a key here
   * is a deliberate line in a diff, and removing one is what the founder's review looks like.
   * `unreviewedShare("en")` must stay at or under the 5 % gate either way — `home-honesty` owns
   * that half.
   */
  const AWAITING_FOUNDER_REVIEW = [
    // TASK-428 and TASK-430 (spec 004 §14 round 2 P6 and A-orchestrator-2026-11-01a): the support
    // line and the nine body texts rewritten without their dash, sorted in below, until
    // record-approval-428.py.
    // TASK-322, spec 044 Appendix A: the blog's public strings, approved by the founder
    // ("blog ok", 2026-10-21) and shipped `reviewed: false` until the founder's own
    // record-approval-322 run attests the exact values.
    // TASK-395 (spec 004 §14 A-founder-2026-10-24a item 3; destination-not-live-*): the not-live
    // line, the waitlist's form and outcomes (`waitlist.*`) and the confirmation email
    // (`emails.waitlist.confirm.*`), sorted in below, until record-approval-395.py.
    // TASK-345 (spec 018 §5.3 task 5; the account-privacy-* and email-account-* slots): the privacy
    // page, the guest request page, T15 and T17, sorted in below, until record-approval-345.py.
    // TASK-373 (spec 022a §5.3, §7, §8 "Checkout notice"): the reviews page, the blocks, the two
    // footer links and the pay step's notice, sorted in below, until record-approval-373.py.
    // TASK-353 (spec 018 C.7.4, C.13, C.15; the account-reminders-* and email-account-* slots):
    // the reminders page, the stop page and T18, until record-approval-353.py.
    // TASK-352 (spec 018 C.13, C.15; the account-details-* and account-recipients-* slots): the
    // details and saved-recipients texts, until record-approval-352.py.
    // TASK-384 (spec 004 §14 A-founder-2026-10-24a item 5, the i18n table): the selector's two
    // summaries, `nav.sendingTo*`, sorted in below, until record-approval-384.py.
    // The basket page (spec 010 §14 A-founder-2026-10-22, Appendix A; TASK-349).
    // TASK-662 and TASK-663 (spec 051 A-orchestrator-2026-12-11a items 1 to 3): the hub intro,
    // phone line and meta description true at every stage, and the guide waiting list block,
    // sorted in below, until the orchestrator records them under the delegation.
    "account.credit.available",
    "account.credit.column.added",
    "account.credit.column.amount",
    "account.credit.column.remaining",
    "account.credit.column.state",
    "account.credit.column.useBy",
    "account.credit.empty",
    "account.credit.emptyPlain",
    "account.credit.pageTitle",
    "account.credit.rewardsLeft",
    "account.credit.see",
    "account.credit.state.available",
    "account.credit.state.expired",
    "account.credit.state.removed",
    "account.credit.state.used",
    "account.credit.title",
    "account.credit.useBy",
    "account.credit.waiting",
    "account.emails.add",
    "account.emails.addHint",
    "account.emails.added",
    "account.emails.confirmAccount",
    "account.emails.confirmAdding",
    "account.emails.confirmButton",
    "account.emails.confirmSignIn",
    "account.emails.confirmTitle",
    "account.emails.expired",
    "account.emails.heading",
    "account.emails.limit",
    "account.emails.primary",
    "account.emails.refusedAdded",
    "account.emails.refusedPrimary",
    "account.emails.relayCard",
    "account.emails.remove",
    "account.emails.removed",
    "account.emails.send",
    "account.emails.sent",
    "account.emails.signInTitle",
    "account.emails.taken",
    "account.emails.toAccount",
    "account.emails.toDetails",
    "account.nav.credit",
    "account.signInMethods.disconnect",
    "account.signInMethods.disconnected",
    "account.signInMethods.email",
    "account.signInMethods.heading",
    "account.signInMethods.linked",
    "account.signInMethods.note",
    "account.signInMethods.provider",
    "auth.account.backToOrder",
    "auth.account.confirmEmail",
    "auth.account.continueApple",
    "auth.account.continueGoogle",
    "auth.account.or",
    "auth.account.providerError",
    "checkout.account.notYou",
    "checkout.account.signIn",
    "checkout.basket.addOns",
    "checkout.basket.added",
    "checkout.basket.checkout",
    "checkout.basket.continue",
    "checkout.basket.dateLater",
    "checkout.basket.empty",
    "checkout.basket.emptyLink",
    "checkout.basket.full",
    "checkout.basket.included",
    "checkout.basket.otherCurrency",
    "checkout.basket.otherMode",
    "checkout.basket.remove",
    "checkout.basket.removeLabel",
    "checkout.basket.title",
    "checkout.basket.to",
    "checkout.basket.total",
    "checkout.basket.unavailable",
    "checkout.basket.unavailableSummary",
    "checkout.basket.useNext",
    "checkout.coverage.nextDate",
    "checkout.coverage.noCapacity",
    "checkout.credit.keep",
    "checkout.credit.otherCurrency",
    "checkout.credit.use",
    "checkout.date.gone",
    // Spec 004 §14 A-founder-2026-10-24a, the commerce structure: TASK-385's chooser keys
    // (`home.picker.*`, `shop.choose.*`) and TASK-386/387's home keys (`shop.price.choose`,
    // `shop.cta.chooseCountry`, `shop.seeAll`, `shop.price.bandWord.*`, `shop.toolbar.howWeSort`,
    // `nav.mega.byPrice`, `nav.mega.comingUp`, `home.comingUp.more`), each the amendment's i18n
    // table's text, `reviewed: false` until the founder's own record-approval run attests it.
    // TASK-242/243 (spec 003 §14 A-founder-2026-10-15a): head copy without a dash. The approved
    // targets ("specs ok", 2026-10-15; the home title and description by the founder's own words,
    // 2026-10-18) ship `reviewed: false` until the founder's record run attests the exact values.
    // TASK-120's honest-chrome sweep (spec 004 §14 A19, `/review 70`) added eight of these: the
    // gated fallbacks, the FAQ answer's split and the three home sentences it reworded. They are
    // the implementer's wording, proposed to the founder in the task brief's `## Escalations`,
    // and they wait here until he attests them — the same rule §14 A5 applied to TASK-084.
    //
    // On 2026-09-18 the founder attested four of them and they left this queue:
    // `nav.utility.datesPending` and `finder.datesPending`, `nav.utility.datesPendingShort` and
    // `nav.category.ourSelection` ("Our selection", id `our-selection`). The two
    // `nav.utility.datesPending*` keys left every catalogue with spec 004 §14 A23 clause 12
    // (TASK-193). The decision is in
    // `docs/decisions-log.md`; their `en` manifest entries carry `reviewedBy: "founder"` and
    // `reviewedAt: "2026-09-18T00:00:00Z"`. The `de` and `pl` entries stay `source: "machine"`
    // and unreviewed: what he attested is the English wording, not a German or Polish rendering
    // of it, and those two catalogues still echo the English string verbatim.
    // TASK-112 added four (spec 008 AC-7, AC-11). The two hub artboards were the founder's
    // 2026-09-16 design round, so the strings transcribed from them carry his attestation; these
    // four are **not** on the sheets. `categoryHub.destinationLink` and `occasionHub.datesCaption`
    // are reworded off it (the sheet's "See them with Poland's prices" is not English for the
    // other six destinations; the sheet's caption carries a year literal, which AC-11 forbids in
    // a message string), and `occasionHub.dateUnknown` and `occasionHub.destinationsHeading` are
    // drawn nowhere — the sheet states Romania's honest blank as an annotation and labels the
    // out-links block "Out of this page", which is architecture, not copy. Recorded in
    // `docs/design/README.md`'s TASK-112 row, clauses (c), (d) and (e).
    // TASK-178's `catalog.price.equivalents` left this queue when the founder's attestation was
    // recorded (2026-10-04).
    // TASK-179's `catalog.floristSentence` left this queue on the founder's attestation, 2026-10-04.
    // TASK-193's neutral batch, N1–N7 (spec 004 §14 A23 clause 12), left this queue on the
    // founder's `record-approval-193.py` run, 2026-10-05.
    // TASK-201, spec 010's checkout primitives: 66 strings, the implementer's wording from spec 010
    // Appendix A and the boards, all waiting for the founder's batch approval (listed in PR 206's
    // "Copy for the founder"). Not counted in the unreviewed share (`review-scope.ts`, A17), but
    // not exempt from the founder's tick (A17 clause 5). The five address-format labels
    // (`checkout.address.{city,fullName,phone,postcode,street}`), which a shared module reads and
    // which therefore count, were approved by the founder in chat on 2026-10-12 and are not here.
    // TASK-188 (spec 004 §14 A23 clause 6, Appendix A A1-A5 and A8; A24 clause 10 P4 and P5): the
    // approved hub copy and the two proposed lines, each `reviewed: false` until the founder's own
    // script attests the exact value. The A3 exception keeps the shipped wording under a new key.
    // TASK-176's chrome strings (`company.description`, `company.support.hours`, `nav.send`,
    // `nav.utility.guarantee`, `nav.notice.lead`, `footer.signoff`) were attested by the founder
    // in the 2026-10-04 copy batch ("ok from my end") and are not in this queue.
    // TASK-126/127, the product page: the founder attested the 28 drawn strings in chat on
    // 2026-10-03, and the three the page needed beyond them (the calendar reasons
    // `beforeEarliest` and `notDeliveryDay`, and the trust block's substitution sentence) the
    // same day ("approve 3"), so none of the page's keys waits here.
    // TASK-177 (v2 home): the occasion labels' possessive forms ("her birthday", "a loss"). The
    // founder approved the sentence frame and the who options (copy batch, 2026-10-04), not these.
    // `home.sentence.who`, with "my partner" (§14 A22), was attested by the founder on 2026-10-04
    // (09:54:22Z) and left this queue.
    // TASK-119's seven `languagePopup.*` strings left this queue on the founder's own
    // record-approval-119 run, 2026-10-05.
    // Copy batch 4 (28 keys) left this queue on the founder's record-approval-batch4.py run, 2026-10-18.
    // Copy batch 5 (79 keys) left this queue on the founder's record-approval-batch5.py run, 2026-10-19.
    // TASK-183, spec 041's legal set: the controller sentence and the privacy link (Appendix A.1,
    // batch 1) ship `reviewed: false` until the founder's own record-approval run.
    // Spec 010's lawyer-gated cancellation sentence, which B1 prints (TASK-333).
    // TASK-447 (spec 047 §7): the discount control's 18 `checkout.discount.*` texts, until record-approval-447.py.
    "checkout.express.heading",
    "checkout.express.lineLabel",
    "checkout.express.or",
    "checkout.express.walletPrivacy",
    "checkout.legal.cancellation",
    "checkout.legal.payButton",
    // TASK-482 (spec 049 §8, AC-7; checkout-plan-*): the plan checkout's step 4 and its
    // lawyer-gated pre-contract block, until record-approval-482b.py.
    "checkout.legal.plan.cancelLink",
    "checkout.legal.plan.cancelling",
    "checkout.legal.plan.duration",
    "checkout.legal.plan.durationTerm",
    "checkout.legal.plan.payButton",
    "checkout.legal.plan.total",
    "checkout.legal.plan.whatYouBuy",
    "checkout.plan.firstDate",
    "checkout.plan.label",
    "checkout.plan.perDelivery",
    "checkout.plan.reviewTitle",
    "checkout.plan.row",
    // TASK-353 (spec 018 C.7.4, C.15; email-account-* T18): until record-approval-353.py.
    // TASK-340 (spec 018 §5.2, §7; §14 A-founder-2026-10-14b): the post-purchase block, the quiet
    // cancel line and its dialog, the spec's and the boards' words, `reviewed: false` until the
    // record run (`.claude/state/record-approval-340.py`) attests them.
    // TASK-332's 34 florist email, email layout and WhatsApp keys and TASK-213's 21 application
    // keys left this queue under the delegation (spec 003 A-founder-2026-10-31a, TASK-433), 2026-11-02.
    // TASK-182, spec 041's trust pages: Appendix A.1's chrome lines and the destination table's
    // "Status" label ship `reviewed: false` until the founder's own record-approval run.
    // TASK-212, spec 011 Appendix A: the florist sign-in, inbox chrome and sign-in email copy,
    // shipped `reviewed: false` (founder copy pending on the artboards); not counted in the
    // unreviewed share (`review-scope.ts`, A17).
    // TASK-333 (spec 016 §5.2, §7): the buyer emails B1 to B6 and B8, the spec's and the boards'
    // words and the builder's proposals, `reviewed: false` until the record run
    // (`.claude/state/record-approval-333.py`) attests them.
    // TASK-365's florist payout statement keys (PR 475) left this queue under the delegation, all
    // but the lawyer-gated `deleteReminder` (spec 030a §13 Q12; TASK-436).
    // TASK-431's three `destinationsHub.*` count lines (spec 007 AC-37) left this queue under the delegation.
    // TASK-393 (spec 004 §14 A-founder-2026-10-24a item 10): the delivery countdown's line, the
    // amendment's i18n table text, until record-approval-393.py.
    "checkout.recipient.saveForNextTime",
    "checkout.recipient.savedHeading",
    "checkout.recipient.use",
    "checkout.recipient.useLabel",
    "checkout.reduction.friendOffer",
    "checkout.reduction.storeCredit",
    "checkout.referral.addMore",
    "checkout.referral.basketNote",
    "checkout.referral.changed",
    "checkout.referral.remove",
    // TASK-555 (PR 695): the confirmation's save-to-account nudge, unreviewed.
    "confirmation.postPurchase.accountNudge",
    "confirmation.postPurchase.accountNudgeButton",
    "confirmation.postPurchase.accountNudgeSent",
    // TASK-535 and TASK-537: the staff-session cookie row, held by the orchestrator for the
    // founder's lawyer when TASK-576 recorded the rest of the notice.
    "consent.cookies.staffSession.purpose",
    // TASK-632 (spec 003 §14 A-orchestrator-2026-12-10c clause 3, AC-56): the seven case keys and
    // the lines that now read `{inCountry}`, until the founder approves them.
    "corridor.waitlist.body",
    "corridor.waitlist.heading",
    "corridor.waitlist.jump",
    "delivery.picker.allBooked",
    "delivery.picker.preview",
    "delivery.picker.unavailable",
    "delivery.reason.notDeliveryDay",
    "delivery.reason.publicHoliday",
    "delivery.reason.sundayClosed",
    "destinations.de.in",
    "destinations.es.in",
    "destinations.fr.in",
    "destinations.it.in",
    "destinations.nl.in",
    "destinations.pl.in",
    "destinations.ro.in",
    "destinationsHub.intro",
    "destinationsHub.phoneIntro",
    "destinationsHub.seoDescription",
    "emails.account.addEmail.body",
    "emails.account.addEmail.button",
    "emails.account.addEmail.subject",
    "emails.account.addEmail.why",
    "emails.floristPayoutStatement.deleteReminder",
    "emails.floristSignIn.body",
    "emails.floristSignIn.subject",
    // TASK-482 and TASK-483 (spec 049): plan, plan status, cancel and S3 texts, until record-approval-482.py.
    "emails.plan.cancelled.body",
    "emails.plan.cancelled.dates",
    "emails.plan.cancelled.heading",
    "emails.plan.cancelled.subject",
    "emails.plan.confirmed.datesHeading",
    "emails.plan.confirmed.delivery",
    "emails.plan.confirmed.hero",
    "emails.plan.confirmed.lede",
    "emails.plan.confirmed.paid",
    "emails.plan.confirmed.paidNote",
    "emails.plan.confirmed.subject",
    "emails.plan.confirmed.termsAttached",
    "emails.plan.confirmed.termsHeading",
    "emails.plan.deliveryLine",
    "emails.plan.link.body",
    "emails.plan.link.heading",
    "emails.plan.link.subject",
    "emails.plan.moved.body",
    "emails.plan.moved.bodyAgreed",
    "emails.plan.moved.heading",
    "emails.plan.moved.holiday",
    "emails.plan.moved.subject",
    "emails.plan.seePlan",
    // TASK-210: the florist chrome's five keys moved from `floristInbox` to `floristAuth`, the
    // scoped namespace, when the walkthrough made `floristInbox` counted; `floristInbox.orders` is
    // the walkthrough's "Orders" and left this queue with record-approval-210.py.
    "florist.days.booked",
    "florist.days.busy",
    "florist.days.change",
    "florist.days.changeLabel",
    "florist.days.dayOff",
    "florist.days.edit.dayOff",
    "florist.days.edit.error",
    "florist.days.edit.fewer",
    "florist.days.edit.have",
    "florist.days.edit.hint",
    "florist.days.edit.label",
    "florist.days.edit.more",
    "florist.days.edit.reopen",
    "florist.days.edit.save",
    "florist.days.edit.saving",
    "florist.days.edit.useUsual",
    "florist.days.empty",
    "florist.days.error",
    "florist.days.holiday",
    "florist.days.intro",
    "florist.days.noDelivery",
    "florist.days.notSet",
    "florist.days.range",
    "florist.days.refused.belowCommitted",
    "florist.days.refused.dayOffHasOrders",
    "florist.days.saved",
    "florist.days.setByUs",
    "florist.days.setByYou",
    "florist.days.setNumber",
    "florist.days.setNumberLabel",
    "florist.days.title",
    "florist.days.usual.belowCommitted",
    "florist.days.usual.change",
    "florist.days.usual.changeLabel",
    "florist.days.usual.error",
    "florist.days.usual.hint",
    "florist.days.usual.label",
    "florist.days.usual.note",
    "florist.days.usual.title",
    "florist.days.usual.value",
    "floristAuth.confirmSubmit",
    "floristAuth.demoNotice",
    "floristAuth.email",
    "floristAuth.expiredBody",
    "floristAuth.homeLabel",
    "floristAuth.language",
    "floristAuth.menu",
    "floristAuth.sentBody",
    "floristAuth.sentTitle",
    "floristAuth.signOut",
    "floristAuth.submit",
    "floristAuth.title",
    // TASK-322 (spec 044 Appendix A), with the blog keys above.
    // TASK-214's 11 inbox page keys and TASK-215's 13 florist action keys left this queue under
    // the delegation (spec 003 A-founder-2026-10-31a, TASK-433), 2026-11-02.
    // TASK-329's withdrawn inbox stage and spec 041's chrome left this queue under the delegation (TASK-436).
    // Spec 030b §14.10 Appendix A (TASK-444): My bouquets, awaiting the delegated copy record.
    "forFlorists.apply.crumb",
    "forFlorists.apply.error.area",
    "forFlorists.apply.error.capacity",
    "forFlorists.apply.error.contactName",
    "forFlorists.apply.error.country",
    "forFlorists.apply.error.email",
    "forFlorists.apply.error.phone",
    "forFlorists.apply.error.shopName",
    "forFlorists.apply.error.town",
    "forFlorists.apply.error.website",
    "forFlorists.apply.errorSummary",
    "forFlorists.apply.failed",
    "forFlorists.apply.field.area.help",
    "forFlorists.apply.field.area.label",
    "forFlorists.apply.field.capacity.help",
    "forFlorists.apply.field.capacity.label",
    "forFlorists.apply.field.contactBy.email",
    "forFlorists.apply.field.contactBy.label",
    "forFlorists.apply.field.contactBy.phone",
    "forFlorists.apply.field.contactBy.whatsapp",
    "forFlorists.apply.field.contactName.label",
    "forFlorists.apply.field.country.choose",
    "forFlorists.apply.field.country.label",
    "forFlorists.apply.field.email.label",
    "forFlorists.apply.field.language.de",
    "forFlorists.apply.field.language.en",
    "forFlorists.apply.field.language.label",
    "forFlorists.apply.field.language.pl",
    "forFlorists.apply.field.phone.help",
    "forFlorists.apply.field.phone.label",
    "forFlorists.apply.field.registration.help",
    "forFlorists.apply.field.registration.label",
    "forFlorists.apply.field.shopName.help",
    "forFlorists.apply.field.shopName.label",
    "forFlorists.apply.field.town.label",
    "forFlorists.apply.field.website.label",
    "forFlorists.apply.field.weekends.label",
    "forFlorists.apply.field.weekends.no",
    "forFlorists.apply.field.weekends.sometimes",
    "forFlorists.apply.field.weekends.yes",
    "forFlorists.apply.formOff",
    "forFlorists.apply.h1",
    "forFlorists.apply.honeypot",
    "forFlorists.apply.intro",
    "forFlorists.apply.next.body",
    "forFlorists.apply.next.heading",
    "forFlorists.apply.notice.body",
    "forFlorists.apply.notice.controller",
    "forFlorists.apply.notice.heading",
    "forFlorists.apply.notice.privacyLink",
    "forFlorists.apply.optional",
    "forFlorists.apply.submit",
    "forFlorists.apply.title",
    "forFlorists.apply.tooMany",
    "forFlorists.sent.body",
    "forFlorists.sent.h1",
    "forFlorists.sent.title",
    "forFlorists.sent.walkthrough",
    // Spec 041 AC-36, AC-39's register line and Art. 27 representative headings (TASK-559, PR 710)
    // left this queue under the delegation (record-approval-572.py, TASK-572).
    // Spec 018 §7's invoice PDF wording (TASK-342), awaiting the founder's exact-text approval.
    "invoice.label.buyer",
    "invoice.label.corrects",
    "invoice.label.currency",
    "invoice.label.description",
    "invoice.label.gross",
    "invoice.label.issueDate",
    "invoice.label.lineNo",
    "invoice.label.net",
    "invoice.label.number",
    "invoice.label.order",
    "invoice.label.outsideVat",
    "invoice.label.page",
    "invoice.label.paid",
    "invoice.label.pricesInclude",
    "invoice.label.rateSource",
    "invoice.label.refunded",
    "invoice.label.registryCode",
    "invoice.label.seller",
    "invoice.label.supplyDate",
    "invoice.label.totalAtRate",
    "invoice.label.totalDue",
    "invoice.label.totalRefunded",
    "invoice.label.vat",
    "invoice.label.vatAtRate",
    "invoice.label.vatId",
    "invoice.label.vatInCurrency",
    "invoice.label.vatRate",
    "invoice.line.quantity",
    "invoice.line.surcharge",
    "invoice.title.creditNote",
    "invoice.title.receiptOnBehalf",
    "invoice.title.vatInvoice",
    // The header Basket link's name and count (spec 010 D10; TASK-349).
    // TASK-636 (spec 003 §14 A-founder-2026-10-19d clause 4): the language bar's lead-in, until a record run.
    "languagePopup.leadIn",
    "orderConfirmation.referral.capped",
    "orderConfirmation.referral.codeLabel",
    "orderConfirmation.referral.conditions",
    "orderConfirmation.referral.copied",
    "orderConfirmation.referral.copy",
    "orderConfirmation.referral.keptFor",
    "orderConfirmation.referral.linkLabel",
    "orderConfirmation.referral.otherCurrencies",
    "orderConfirmation.referral.share",
    "orderConfirmation.referral.terms",
    "orderConfirmation.referral.title",
    "orderConfirmation.referral.whatsapp",
    "orderConfirmation.referral.whatsappLabel",
    "payments.confirmation.arrival",
    "payments.confirmation.cancelled",
    "payments.confirmation.cancelledByYouRefunded",
    "payments.confirmation.cancelledByYouRefunding",
    "payments.confirmation.notCompleted",
    "payments.confirmation.notDeliveredRefunded",
    "payments.confirmation.notDeliveredRefunding",
    "payments.confirmation.paid",
    "payments.error.authenticationFailed",
    "payments.error.cardDeclined",
    "payments.error.expiredCard",
    "payments.error.generic",
    "payments.error.incorrectCvc",
    "payments.error.insufficientFunds",
    "payments.error.methodsChanged",
    "payments.error.processingError",
    "payments.error.tryAnotherMethod",
    "payments.error.unavailable",
    "payments.step.hostedNotice",
    "payments.step.noScript",
    "payments.step.redirecting",
    "payments.step.submitting",
    "payments.step.testLabel",
    "planCancel.button",
    "planCancel.email",
    "planCancel.honeypot",
    "planCancel.intro",
    "planCancel.limited",
    "planCancel.optional",
    "planCancel.reason",
    "planCancel.receipt",
    "planCancel.reference",
    "planCancel.referenceHint",
    "planCancel.title",
    "planStatus.cancelIntro",
    "planStatus.completed",
    "planStatus.deliveries",
    "planStatus.done",
    "planStatus.eyebrow",
    "planStatus.metaTitle",
    "planStatus.movedFrom",
    "planStatus.paid",
    "planStatus.refunded",
    "planStatus.review.keep",
    "planStatus.review.nothing",
    "planStatus.review.refund",
    "planStatus.review.stillArriving",
    "planStatus.review.stops",
    "planStatus.scheduled",
    "planStatus.summary",
    "planStatus.summaryCity",
    "planStatus.track",
    // TASK-627 (spec 009 §14 A-orchestrator-2026-12-10d clause 3): the line under the product
    // page's card field, approved by the orchestrator under delegation; it waits here until its
    // approval-ledger entry is recorded (the brief's Escalations).
    "product.card.carried",
    "product.seo.description",
    "product.seo.title",
    "waitlist.link.confirmSubmit",
    "waitlist.link.confirmTitle",
    "waitlist.link.stopSubmit",
    "waitlist.link.stopTitle",
    // TASK-590 (finding SEC-4): the waitlist link page's four `waitlist.link.*` texts, the email's
    // own words, sorted in above, until the orchestrator's record run under the delegation.
    // TASK-576 recorded the cookie notice's rows, the account links, the date-picker lines, the
    // plan page and the saved-offer note (record-approval-576.py, audit C2).
    // TASK-406's two `*.disclosureWithMargin` texts left this queue under the delegation
    // (record-approval-406.py, PR 705).
    // TASK-390's three `shop.price.band.*` texts and TASK-391's `shop.chosen.line` left this queue under the delegation.
    // TASK-402's 14 `search.*` keys (spec 045 Appendix A) left this queue under the delegation.
    // TASK-389's `shop.card.localSpecial` left this queue under the delegation (record-approval-389.py).
    // TASK-520 (spec 045 §14 A-founder-2026-11-08a, Appendix A; the board slots): the 14 `search.*`
    // texts and the changed `nav.search.label`, sorted in above, until record-approval-520.py.
    // TASK-418 (spec 010 §14 A-founder-2026-10-25a, AC-108): the four steps' keys; `checkout.progress.card`
    // and `checkout.action.toYourCard` are design gaps G6 and G7 (PR 417), queued for the copy batch.
    // TASK-449 (spec 034 Appendix A): the basket reminder box, the two basket notices, the two
    // basket pages and the reminder email (`emails.basketReminder.*`), sorted in above.
    // TASK-493 (spec 021 §7): the three `checkout.risk.*` texts, sorted in above, until record-approval-493.py.
    // TASK-392 and TASK-394 (spec 004 §14 A-founder-2026-10-24a items 3 and 11): the two
    // `product.unavailable.*` and three `trust.*` texts, sorted in above, until record-approval-392.py.
    // TASK-522: re-pinned to the committed manifests, where 152 later texts had shipped
    // `reviewed: false` without joining this queue; they wait for the founder's record runs.
    // TASK-291's `destinationsHub.intro` and `home.trending.heading` (PR 665) left this queue
    // under the delegation (copy batch 8, TASK-548).
  ];

  it("reviews the authored English and leaves the machine drafts unreviewed (§13 Q7, Q10)", () => {
    const en = MessageMetaManifestSchema.parse(readJson("en.meta.json"));
    for (const meta of Object.values(en)) {
      expect(meta.source).toBe("human");
    }
    // Authored English is the founder's copy, so `reviewed: true` is his attestation and nobody
    // else's: a string an implementer wrote waits in this queue until he ticks it (`/review 58`
    // required change 2). The queue is pinned key-exact so growing it is a deliberate act.
    expect(
      Object.entries(en)
        .filter(([key]) => !messageApproval("en", key).reviewed)
        .map(([key]) => key)
        .sort(),
    ).toStrictEqual(AWAITING_FOUNDER_REVIEW);
    for (const key of Object.keys(en)) {
      // Unreviewed and *unattributed*: an implementer never signs the founder's name.
      const approval = messageApproval("en", key);
      expect(approval.reviewedBy === undefined, key).toBe(!approval.reviewed);
    }

    for (const locale of ["de", "pl"] as const) {
      const manifest = MessageMetaManifestSchema.parse(
        readJson(`${locale}.meta.json`),
      );
      for (const key of Object.keys(manifest)) {
        expect(messageApproval(locale, key).reviewed, `${locale}/${key}`).toBe(
          false,
        );
      }
      // The plural forms are the one piece of real `de`/`pl` copy this task authors, so they are
      // `human` and still unreviewed: a native reviewer has not seen them (`plan/13` B12).
      expect(manifest["common.floristCount"]?.source).toBe("human");
      expect(manifest["a11y.skipToContent"]?.source).toBe("machine");
    }
  });

  it("keeps `en-gb` a thin override of genuinely British wording only (§13 Q5)", () => {
    const override = flatten(readJson("en-gb.json"));
    const keys = Object.keys(override);

    expect(keys.length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(override)) {
      // A redundant override is an `i18n:check` error (TASK-040); it is also nonsense here.
      expect(value, key).not.toBe(enFlat[key]);
      expect(Object.keys(enFlat), key).toContain(key);
    }
    expect(override["errors.serverError.body"]).toContain("apologise");
    expect(enFlat["errors.serverError.body"]).toContain("apologize");
  });

  it("types `t()` from `en.json`: the new namespaces are in the augmentation", () => {
    // `global.d.ts` augments next-intl's `Messages` with `typeof en`, so the typed-key surface
    // follows the catalogue with no generation step (spec 003 §2 "typed keys"). The annotations
    // below are the assertion: renaming or dropping one of these keys fails `pnpm typecheck`,
    // and `Messages` is the same type next-intl checks `t()` against.
    const namespaces: readonly (keyof Messages)[] = [
      "meta",
      // The language popup's copy (spec 003 §14 A16, spec 004 §14 A23 L1, L3–L6; TASK-119),
      // which replaced `banner`; `chooser` is gone with the `/` page.
      "languagePopup",
      "errors",
      "a11y",
      "common",
      // The consent sheet's copy (spec 004 §7, TASK-051): resolved on the server and handed to
      // the islands as props, so this namespace never reaches the client provider.
      "consent",
      // Spec 004 §7's chrome namespaces, added with the config registries that name their keys
      // (TASK-047); the header and footer that render them are TASK-048/TASK-049.
      "nav",
      "footer",
      "company",
      "destinations",
      // Spec 007 §7's hub namespace (TASK-092).
      "destinationsHub",
      // Spec 044 §7's blog namespace (TASK-322).
      "blog",
      // Spec 049 §7's plan namespaces (TASK-482, TASK-483).
      "plan",
      "planStatus",
      "planCancel",
      // Spec 005 §7's namespace: the dataset's label keys, seeded by TASK-062 and rendered from
      // TASK-067. Typed like the rest, so a tier label is `t()`-checkable rather than a string.
      "catalog",
      // Spec 006 §7's namespace: the AI-provenance label, the per-slot placeholder captions and
      // the demo watermark label, added by TASK-073 and rendered by TASK-077/079. In no
      // `ROUTE_NAMESPACES` entry, so it reaches no client provider (AC-22).
      "media",
      // The locale home's own copy (TASK-052).
      "home",
      "finder",
      // The locale home's lower sections (TASK-053): the occasion tiles and the destination's
      // dated occasions, the trust strip's three claims with the guarantee name in its own key
      // (§13 Q4), and the five FAQ disclosures.
      "occasions",
      "trust",
      "faq",
      // Spec 007 §7's namespaces (TASK-091): the corridor page's section headings, fact labels,
      // calendar caption and the honest "not delivering here yet" line, plus the
      // breadcrumb's hub label. The corridor *content* is not here and never will be — it lives
      // in `content/corridors/` where a machine draft is forbidden (`plan/02` §12).
      "breadcrumb",
      "corridor",
      // Spec 008 §7's namespace (TASK-108): the listing grid, toolbar, pagination and empty
      // state. Every component that reads it is a Server Component, so it reaches no client
      // provider and costs no client bytes (spec 008 §5.4).
      "shop",
      // Spec 045 §7's results page (TASK-402): its H1, states, pager and ranking sentence.
      "search",
      // Spec 008 §7's two hub namespaces (TASK-112): the `h1` patterns, the destination picker's
      // headings and the date table's caption and columns. The "prices depend on where it is
      // going" sentence is **one** key in `shop.hub` rather than one per hub, because both
      // artboards draw the same sentence and one sentence is one thing to review.
      "categoryHub",
      "occasionHub",
      // Spec 008 §7's occasions-index namespace (TASK-113): the `h1`, the intro, the two group
      // headings, the dated table's caption and columns, and the two sentences about a date we
      // cannot compute. No `seoTitle`/`seoDescription` pair — the page's `<head>` is its own
      // heading and its own intro.
      "occasionsIndex",
      // Spec 009 §7's two namespaces (TASK-126/127): the product page's tier, summary, add-on,
      // trust and related headings, and the date picker's legend, three state sentences, cutoff
      // lines and the calendar's reason strings. Server Components only, so no client provider.
      "product",
      "delivery",
      // Spec 010 §7's namespaces (TASK-201): the checkout primitives' copy and the demo
      // confirmation recap, resolved by the page and handed to the components as props.
      "checkout",
      "confirmation",
      // Spec 041 §7's namespace (TASK-182): the trust pages' status, contact and company lines.
      // Server Components only, so no client provider.
      "infoPages",
      // Spec 013 §7's namespace (TASK-255): the pay step's decline messages and labels and the
      // confirmation states' payment lines.
      "payments",
      // Spec 011 §7's namespaces (TASK-212): the florist sign-in pages and the inbox chrome, under
      // `FLORIST_BASE_PATH` only, and the florist sign-in email (`emails.floristSignIn`).
      "floristAuth",
      "floristInbox",
      "emails",
      // Spec 011 §7's public pages (TASK-210): the for-florists landing, application and sent
      // pages. `floristInbox` above also carries the walkthrough's example-screen labels.
      "forFlorists",
      // Spec 018 §7's namespaces (TASK-338): the tracking page and its not-working page, and the
      // lookup form's labels. Server Components only; the share island gets strings as props.
      "tracking",
      "trackLookup",
      // Spec 018 §7's invoice wording (TASK-342): the PDF's labels, read only by the renderer
      // in `src/modules/invoices/pdf/`, so in no `ROUTE_NAMESPACES` entry.
      "invoice",
      // Spec 016 §7's namespace (TASK-332): the florist's WhatsApp message, pasted by the founder;
      // read only by the email templates, so in no `ROUTE_NAMESPACES` entry.
      "whatsapp",
      // Spec 018 §14 C.15's account namespaces (TASK-344): the sign-in page, the order list and
      // the order detail, under `(account)` only.
      "auth",
      "account",
      // Spec 022a §7's namespace (TASK-371, TASK-373): the review form, its opt-out page, the
      // reviews page and the PDP and corridor blocks. Server Components only.
      "reviews",
      // Spec 004 §14 A-founder-2026-10-24a item 3 (TASK-395): the not-live line and the waitlist,
      // on the noindex chooser page only. Server Components only.
      "destination",
      "waitlist",
      // Spec 048 §7 (TASK-479): the business page and its sent page.
      "business",
      // Spec 024 (TASK-498): the florist's "Your days" page, under `FLORIST_BASE_PATH` only.
      "florist",
      // Spec 050 §7 (TASK-486): the share block, and the referral landing and terms.
      "orderConfirmation",
      "referral",
    ];
    const provenanceLabel: Messages["media"]["provenance"]["aiExample"] =
      enSource.media.provenance.aiExample;
    const tierLabel: Messages["catalog"]["tier"]["stems"] =
      enSource.catalog.tier.stems;
    const leadIn: Messages["languagePopup"]["leadIn"] =
      enSource.languagePopup.leadIn;
    const floristCount: Messages["common"]["floristCount"] =
      enSource.common.floristCount;
    const bannerActions: readonly string[] = [enSource.languagePopup.close];

    const destinationName: Messages["destinations"]["pl"]["name"] =
      enSource.destinations.pl.name;
    const categoryLabel: Messages["nav"]["category"]["ourSelection"] =
      enSource.nav.category.ourSelection;
    const heroHeading: Messages["home"]["hero"]["heading"] =
      enSource.home.hero.heading;
    const finderSubmit: Messages["finder"]["submit"] = enSource.finder.submit;
    const guaranteeName: Messages["trust"]["guarantee"]["name"] =
      enSource.trust.guarantee.name;
    const occasionSubtitle: Messages["occasions"]["nameDay"]["subtitle"] =
      enSource.occasions.nameDay.subtitle;
    const faqQuestion: Messages["faq"]["photo"]["question"] =
      enSource.faq.photo.question;

    expect([...namespaces].sort()).toEqual(Object.keys(enSource).sort());
    expect(destinationName).toBe("Poland");
    expect(categoryLabel).toBe("Our selection");
    // TASK-231: the reviewed words, with the one italic phrase marked (the founder's "italic ok").
    expect(heroHeading).toBe("Flowers for someone <em>far away.</em>");
    expect(finderSubmit).toBe("Continue");
    expect(guaranteeName).toBe("Fresh-flower promise");
    expect(occasionSubtitle).toContain("Imieniny");
    expect(faqQuestion).toBe("Will the bouquet look like the photo?");
    expect(leadIn).toBe("Also available in");
    expect(floristCount).toContain("plural");
    expect(tierLabel).toContain("plural");
    expect(provenanceLabel).toContain("our florist");
    for (const action of bannerActions)
      expect(action.length).toBeGreaterThan(0);
  });
});
