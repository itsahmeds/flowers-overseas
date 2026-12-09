/**
 * Step 3 in `test` and `live` (spec 013 §5.3 "Step 3, `test`", "Step 3, `live`", "No
 * JavaScript"; §14 A-founder-2026-10-22 item 3; spec 010 AC-77; AC-1, AC-3, AC-5; TASK-262;
 * artboards `docs/design/wireframes/checkout-{desktop,mobile}.dc.html`, the `.s13-*` states).
 *
 *  - `PayArea`: under the review list, the `PaymentPanel` island (the Payment Element on a
 *    deferred intent from the registered step's `prepare`), with the server-rendered
 *    `PreContractBlock` directly above the pay button, and a `<noscript>` notice with the phone
 *    and WhatsApp instead of a dead button. When the step answers `payments_unavailable`, the
 *    panel is replaced by `payments.error.unavailable` and nothing can be paid.
 *  - `UnpaidPayPage`: the basket was placed and not paid (a decline, a refresh, a failed 3DS):
 *    the same step rebuilt from the purchase's orders, "Not paid yet. Nothing was charged.",
 *    nothing to retype and no "Change" link (the orders are placed), and the same panel, whose
 *    "Pay" resumes the same purchase and the same intent.
 *
 * Nothing renders in `demo` or `closed`: spec 010's demo place control stays as it is (AC-3).
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactElement, ReactNode } from "react";

import { COMPANY, whatsappHref } from "@/config/company";
import type { LocaleCode } from "@/config/locales";
import {
  HOSTED_PAY_VARIANT,
  PAY_VARIANT_HEADER,
  PAY_VARIANT_PARAM,
} from "@/lib/checkout-csp";
import { requestCspNonce } from "@/lib/csp";
import {
  chosenAddonNameKeys,
  type Confirmation,
  type ConfirmedDelivery,
  expressResidenceDefault,
  type PaymentPreparation,
  type PaymentPrepareInput,
  paymentStepFor,
  type PrepareOutcome,
  type PlanReview,
  stepPath,
  type StepScreen,
  type UnpaidPurchase,
  walletFlags,
} from "@/modules/checkout";
import { type IntegerMoney } from "@/modules/catalog";
import { infoPageExists, infoPagePath } from "@/modules/content";
import {
  MoneySchema,
  formatDate,
  formatMoney,
  formatNumber,
} from "@/modules/i18n";
import { airwallexLocale } from "@/modules/payments";
import { PAGE_FRAME } from "@/modules/ui";
import {
  type CheckoutAction,
  DemoBanner,
  checkoutButtonClass,
  codeSlot,
  discountAmountText,
  withCodes,
} from "@/modules/ui/checkout";
import {
  CompactPreContractBlock,
  ExpressCheckoutPanel,
  HostedPaymentPanel,
  NEW_SLOT,
  OLD_SLOT,
  PRIVACY_LINK_SLOT,
  PaymentErrorNotice,
  PaymentPanel,
  PreContractBlock,
  type PreContractBlockProps,
  amountAfterShares,
  exactLineItems,
  walletSlotsScript,
} from "@/modules/ui/checkout/payment";

import {
  payDeclinedAction,
  payExpressStepAction,
  payStepAction,
} from "../checkout/pay-actions";
import { ConfirmedDeliveryCard, H1 } from "./ConfirmationView";

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** One delivery as the pre-contract block names it. */
export interface PreContractItem {
  readonly name: string;
  readonly details: readonly string[];
  readonly date: string;
  readonly city: string;
}

/**
 * Step 4's address for a payment variant (spec 014 AC-21): `?pay=hosted` asks the proxy for the
 * hosted payment page's policy. A placed purchase renders as the unpaid step at either address.
 */
export function payVariantPath(locale: LocaleCode, hosted: boolean): string {
  const path = stepPath(locale, "review");
  return hosted ? `${path}&${PAY_VARIANT_PARAM}=${HOSTED_PAY_VARIANT}` : path;
}

/** The messages the island may show, by key: our words only (AC-5). */
const MESSAGE_KEYS = [
  "payments.error.cardDeclined",
  "payments.error.insufficientFunds",
  "payments.error.authenticationFailed",
  "payments.error.expiredCard",
  "payments.error.incorrectCvc",
  "payments.error.processingError",
  "payments.error.tryAnotherMethod",
  "payments.error.generic",
  "payments.error.unavailable",
  // Spec 014 AC-4: the processor changed between step 4's render and the press.
  "payments.error.methodsChanged",
  "checkout.error.unable",
] as const;

/** Spec 014 AC-4 (TASK-502): the message step 4 announces after a processor change. */
export const METHODS_CHANGED_KEY = "payments.error.methodsChanged";

/** The panel's fallbacks, both in `MESSAGE_KEYS` (TASK-521: the shared panel names no key). */
const PANEL_MESSAGE_KEYS = {
  generic: "payments.error.generic",
  unavailable: "payments.error.unavailable",
} as const;

function day(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

/** A delivery's product with its size, add-ons and card ("{name}, {details}"). */
function itemText(all: Translate, entry: PreContractItem): string {
  return entry.details.length === 0
    ? entry.name
    : all("payments.step.item", {
        name: entry.name,
        details: entry.details.join(", "),
      });
}

/** The compact block's one line per delivery: product and size, then date and city (X.2). */
export function compactDeliveries(
  all: Translate,
  items: readonly PreContractItem[],
  locale: LocaleCode,
): string[] {
  return items.map(
    (entry) =>
      `${itemText(all, entry)} · ${all("payments.step.deliveryWhen", {
        date:
          entry.date === ""
            ? ""
            : formatDate(day(entry.date), locale, "weekdayDayMonth", "UTC"),
        city: entry.city,
      })}`,
  );
}

/** The block's rows (AC-3, AC-77): what you buy, the total, the date, cancelling, the seller. */
export function preContractRows(
  all: Translate,
  items: readonly PreContractItem[],
  total: IntegerMoney,
  locale: LocaleCode,
): PreContractBlockProps["rows"] {
  const item = (entry: PreContractItem): string => itemText(all, entry);
  const when = (entry: PreContractItem): string =>
    formatDate(day(entry.date), locale, "weekdayDayMonth", "UTC");
  const [only] = items;
  const many = items.length > 1;
  return [
    {
      term: all("payments.step.whatYouBuy"),
      details: many
        ? items.map((entry, index) =>
            all("payments.step.deliveryItem", {
              n: formatNumber(index + 1, locale),
              total: formatNumber(items.length, locale),
              item: item(entry),
              date: when(entry),
              city: entry.city,
            }),
          )
        : only === undefined
          ? []
          : [item(only)],
    },
    {
      term: all("payments.step.total"),
      details: [
        all("payments.step.totalIncluded", {
          amount: formatMoney(total, locale),
        }),
      ],
    },
    ...(many || only === undefined
      ? []
      : [
          {
            term: all("payments.step.delivery"),
            details: [
              all("payments.step.deliveryWhen", {
                date: when(only),
                city: only.city,
              }),
            ],
          },
        ]),
    {
      term: all("payments.step.cancelling"),
      details: [all("checkout.legal.cancellation")],
    },
    {
      term: all("payments.step.seller"),
      details: [
        COMPANY.tradingName,
        ...(COMPANY.legalName === undefined ? [] : [COMPANY.legalName]),
      ],
    },
  ];
}

/** What a monthly-flowers plan's pre-contract block states (spec 049 §8, AC-7). */
export interface PlanPreContract {
  readonly review: PlanReview;
  readonly size: string;
  readonly city: string;
}

/**
 * The plan's block (spec 049 §8 "Consumer information"): what is bought on which dates, the total
 * and the per-delivery price with VAT and delivery included, how long it lasts and that it does
 * not renew, how to cancel and what is refunded, and the seller.
 */
export function planPreContractRows(
  all: Translate,
  plan: PlanPreContract,
  locale: LocaleCode,
): PreContractBlockProps["rows"] {
  const { price, deliveries } = plan.review;
  const money = (amountMinor: number): string =>
    formatMoney(
      MoneySchema.parse({ amountMinor, currency: price.currency }),
      locale,
    );
  return [
    {
      term: all("payments.step.whatYouBuy"),
      details: [
        all("checkout.legal.plan.whatYouBuy", {
          city: plan.city,
          size: plan.size,
          n: deliveries,
        }),
      ],
    },
    {
      term: all("payments.step.total"),
      details: [
        all("checkout.legal.plan.total", {
          total: money(price.totalMinor),
          perDelivery: money(price.perDeliveryMinor),
        }),
      ],
    },
    {
      term: all("checkout.legal.plan.durationTerm"),
      details: [all("checkout.legal.plan.duration", { n: deliveries })],
    },
    {
      term: all("payments.step.cancelling"),
      details: [all("checkout.legal.plan.cancelling")],
    },
    {
      term: all("payments.step.seller"),
      details: [
        COMPANY.tradingName,
        ...(COMPANY.legalName === undefined ? [] : [COMPANY.legalName]),
      ],
    },
  ];
}

/** The terms and withdrawal links, where the page exists in the locale. */
function legalLinks(
  all: Translate,
  locale: LocaleCode,
): PreContractBlockProps["links"] {
  return (
    [
      ["terms", "footer.link.terms"],
      ["cancellation", "footer.link.withdrawal"],
    ] as const
  ).flatMap(([page, label]) =>
    infoPageExists(page, locale)
      ? [{ label: all(label), href: infoPagePath(page, locale) }]
      : [],
  );
}

/** The panel with the block, or the unavailable notice (the file header). */
async function Panel({
  locale,
  mode,
  total,
  buyerCountry,
  destinations,
  items,
  plan,
  billing,
  notice,
}: {
  readonly locale: LocaleCode;
  readonly mode: "test" | "live";
  readonly total: IntegerMoney;
  readonly buyerCountry: string;
  /** Spec 014 §5.2: the basket's destinations, which choose the processor. */
  readonly destinations: readonly string[];
  readonly items: readonly PreContractItem[];
  /** Spec 049 (AC-7): a monthly-flowers plan's block and button instead of an order's. */
  readonly plan?: PlanPreContract;
  /** Spec 013 X.5 (AC-58): the buyer's email and name, so Link recognises a Link buyer. */
  readonly billing: { readonly email: string; readonly name: string } | null;
  /** Spec 014 AC-4: a message to announce on arrival (the payment options changed). */
  readonly notice?: string;
}): Promise<ReactElement> {
  const all = (await getTranslations({ locale })) as unknown as Translate;
  const step = paymentStepFor(mode);
  const prepared =
    step?.prepare === undefined
      ? ({ kind: "payments_unavailable" } as const)
      : await step.prepare({
          amountMinor: total.amountMinor,
          currency: total.currency,
          buyerCountryDeclared: buyerCountry,
          locale,
          destinationCountries: destinations,
        });
  // Spec 014 AC-21 (TASK-502): the address chose step 4's policy; when the processor this render
  // prepared needs the other one, go to the address that asks for it (no loop: the address
  // decides what the proxy reports, and the redirect sets it).
  const hostedAsked =
    (await headers()).get(PAY_VARIANT_HEADER) === HOSTED_PAY_VARIANT;
  const hostedPrepared =
    prepared.kind === "ready" && prepared.preparation.processor === "airwallex";
  if (hostedAsked !== hostedPrepared) {
    redirect(payVariantPath(locale, hostedPrepared));
  }
  if (prepared.kind !== "ready") {
    return (
      <p
        className="bg-blush rounded-field text-ink m-0 px-[14px] py-[12px] text-sm"
        data-fo-payment-unavailable=""
        role="alert"
      >
        {all("payments.error.unavailable")}
      </p>
    );
  }
  const preparation = prepared.preparation;
  return ReadyPanel({
    locale,
    mode,
    total,
    items,
    billing,
    preparation,
    wallets:
      preparation.processor === "airwallex"
        ? { applePay: false, googlePay: false }
        : await walletFlags(),
    ...(plan === undefined ? {} : { plan }),
    ...(notice === undefined ? {} : { notice }),
  });
}

/**
 * The panel once the step is prepared: the pre-contract block, the processor's panel (Stripe's
 * island or the hosted page's), the review notice and the no-script line. Exported for
 * `/dev/components/payments/{locale}/{state}`, which renders it over a fixture preparation for
 * spec 013 AC-34's axe and visual runs (TASK-265); the page reaches it only through `Panel`.
 */
export async function ReadyPanel({
  locale,
  mode,
  total,
  items,
  plan,
  billing,
  notice,
  preparation,
  wallets,
}: {
  readonly locale: LocaleCode;
  readonly mode: "test" | "live";
  readonly total: IntegerMoney;
  readonly items: readonly PreContractItem[];
  readonly plan?: PlanPreContract;
  readonly billing: { readonly email: string; readonly name: string } | null;
  readonly notice?: string;
  readonly preparation: PaymentPreparation;
  /** The wallets the Payment Element may offer (spec 013 X.2); `walletFlags()` on the page. */
  readonly wallets: { readonly applePay: boolean; readonly googlePay: boolean };
}): Promise<ReactElement> {
  const all = (await getTranslations({ locale })) as unknown as Translate;
  const messages = Object.fromEntries(
    MESSAGE_KEYS.map((key) => [key, all(key)]),
  );
  const payLabel = all(
    plan === undefined
      ? "checkout.legal.payButton"
      : "checkout.legal.plan.payButton",
    { amount: formatMoney(total, locale) },
  );
  const seenTotal = {
    amountMinor: total.amountMinor,
    currency: total.currency,
  };
  const preContract = (
    <PreContractBlock
      links={[
        ...legalLinks(all, locale),
        ...(plan === undefined
          ? []
          : [
              {
                label: all("checkout.legal.plan.cancelLink"),
                href: `/${locale}/plan/cancel`,
              },
            ]),
      ]}
      rows={
        plan === undefined
          ? preContractRows(all, items, total, locale)
          : planPreContractRows(all, plan, locale)
      }
      title={all("payments.step.preContractTitle")}
      {...(mode === "test"
        ? { draftLabel: all("payments.step.draftLabel") }
        : {})}
    />
  );
  // Spec 014 §5.3 (TASK-502): the hosted payment page variant. The same pre-contract block, the
  // same button label and amount; no Stripe.js and no processor line.
  const panel =
    preparation.processor === "airwallex" ? (
      <HostedPaymentPanel
        hostedLocale={airwallexLocale(locale)}
        locale={locale}
        messageKeys={PANEL_MESSAGE_KEYS}
        messages={messages}
        notice={all("payments.step.hostedNotice")}
        pay={payStepAction}
        payLabel={payLabel}
        pendingLabel={all("payments.step.submitting")}
        preparation={{
          mode: preparation.mode,
          currency: preparation.currency,
          methodTypes: preparation.methodTypes,
        }}
        redirectingLabel={all("payments.step.redirecting")}
        seenTotal={seenTotal}
        title={all("payments.step.payTitle")}
        {...(notice === undefined ? {} : { initialMessageKey: notice })}
      >
        {preContract}
      </HostedPaymentPanel>
    ) : (
      <PaymentPanel
        declined={payDeclinedAction}
        locale={locale}
        messageKeys={PANEL_MESSAGE_KEYS}
        messages={messages}
        pay={payStepAction}
        paymentElement={{ billing, wallets }}
        payLabel={payLabel}
        pendingLabel={all("payments.step.submitting")}
        preparation={preparation}
        processedBy={all("payments.step.processedBy")}
        seenTotal={seenTotal}
        title={all("payments.step.payTitle")}
        {...(notice === undefined ? {} : { initialMessageKey: notice })}
      >
        {preContract}
      </PaymentPanel>
    );
  return (
    <>
      {panel}
      {/* Spec 022a §8 "Checkout notice", §13 Q3 (AC-32; TASK-373): the one line that tells the
          buyer about the review email before they pay. Information, not a choice: no tick box. */}
      <p className="text-ink-2 m-0 text-sm" data-fo-review-notice="">
        {all("checkout.reviewNotice")}
      </p>
      <noscript>
        <div
          className="bg-card rounded-field text-ui grid gap-[10px] px-[18px] py-[16px] shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
          data-fo-payment-noscript=""
        >
          <p className="m-0">{all("payments.step.noScript")}</p>
          <p className="m-0 flex flex-wrap gap-x-[22px] gap-y-[8px]">
            <a
              className="text-link font-bold underline"
              href={`tel:${COMPANY.contact.phoneE164}`}
            >
              {COMPANY.contact.phoneDisplay}
            </a>
            <a
              className="text-link font-bold underline"
              href={whatsappHref(COMPANY.contact)}
            >
              {all("tracking.help.whatsapp", {
                phone: COMPANY.contact.phoneDisplay,
              })}
            </a>
          </p>
        </div>
      </noscript>
    </>
  );
}

/** Each line of the basket as the pre-contract blocks name it. */
function screenItems(screen: StepScreen, all: Translate): PreContractItem[] {
  return screen.lines.map((line) => ({
    name: line.productName,
    details: [
      ...(line.tier === null
        ? []
        : [
            line.tier.stems === null
              ? all(line.tier.labelKey)
              : all(line.tier.labelKey, { count: line.tier.stems }),
          ]),
      ...chosenAddonNameKeys(new Set(line.addonKeys)).map((key) => all(key)),
      ...(line.card !== null && line.card.cardMessage !== ""
        ? [all("payments.step.printedCard")]
        : []),
    ],
    date: line.deliveryDate ?? "",
    city: line.recipient?.address["city"] ?? "",
  }));
}

/** Step 4's pay area in `test` and `live`, under the review list. */
export async function PayArea({
  screen,
}: {
  readonly screen: StepScreen;
}): Promise<ReactElement | null> {
  if (screen.mode !== "test" && screen.mode !== "live") return null;
  const total = screen.total;
  const buyerCountry = screen.buyer?.residenceCountry;
  if (total === null || buyerCountry === undefined) return null;
  const all = (await getTranslations({
    locale: screen.locale,
  })) as unknown as Translate;
  const items = screenItems(screen, all);
  const [line] = screen.lines;
  return Panel({
    locale: screen.locale,
    mode: screen.mode,
    total,
    buyerCountry,
    destinations: screen.lines.map((entry) => entry.countryIso),
    items,
    billing:
      screen.buyer === null
        ? null
        : { email: screen.buyer.email, name: screen.buyer.buyerName },
    ...(screen.plan == null || line === undefined
      ? {}
      : {
          plan: {
            review: screen.plan,
            size: items[0]?.details[0] ?? "",
            city: line.recipient?.address["city"] ?? "",
          },
        }),
  });
}

/** What a fixture gives `ExpressArea` in place of the registered step and the express post. */
export interface ExpressSources {
  readonly prepare: (input: PaymentPrepareInput) => Promise<PrepareOutcome>;
  readonly payExpress: typeof payExpressStepAction;
}

/** The messages the express panel may show after a refusal, by key (X.4: existing notices). */
const EXPRESS_MESSAGE_KEYS = {
  generic: "payments.error.generic",
  unavailable: "payments.error.unavailable",
  emailInvalid: "checkout.error.emailInvalid",
} as const;

/**
 * Step 3's express panel (spec 013 §14 A-founder-2026-10-25a X.2, X.7, X.8; AC-54, AC-55,
 * AC-60; TASK-422): `ExpressCheckoutPanel` with the compact pre-contract block directly above
 * the buttons and the privacy line under them, or nothing. Nothing when any condition the server
 * can see fails (`screen.express` is `null`), when the step has no prepared Element, or when the
 * deliveries, less an applied code's shares, do not sum exactly to the total (a reduction the
 * sheet cannot itemise, such as a friend's offer or store credit: the wallet's total must be the
 * charged one, X.7). `confirmPrice` is the checkout's own "Continue at" post, for a price that
 * moved while the sheet was open. `codeControl` is spec 047's code control, directly above the
 * panel (§13 Q15 Option B, TASK-448); with a code applied, the block lists its line and the
 * reduced total, and each delivery's sheet line carries its share of the discount.
 *
 * `sources` replaces the registered step's `prepare` and the express post; only the
 * `/dev/components/checkout-steps` fixture passes it (TASK-424), the checkout never does.
 */
export async function ExpressArea({
  screen,
  codeControl,
  confirmPrice,
  sources,
}: {
  readonly screen: StepScreen;
  readonly codeControl?: ReactNode;
  readonly confirmPrice: {
    readonly action: CheckoutAction;
    readonly fields: ReactNode;
  };
  readonly sources?: ExpressSources;
}): Promise<ReactElement | null> {
  const methods = screen.express ?? null;
  const total = screen.total;
  if (methods === null || total === null || screen.step !== "details") {
    return null;
  }
  if (screen.mode !== "test" && screen.mode !== "live") return null;
  const step = sources ?? paymentStepFor(screen.mode);
  if (step?.prepare === undefined) return null;
  const locale = screen.locale;
  const prepared = await step.prepare({
    amountMinor: total.amountMinor,
    currency: total.currency,
    buyerCountryDeclared:
      screen.buyer?.residenceCountry ?? expressResidenceDefault(locale),
    locale,
    destinationCountries: screen.lines.map((entry) => entry.countryIso),
  });
  // Spec 014: the wallet sheet is Stripe's; a destination on the fallback shows no express area.
  if (
    prepared.kind !== "ready" ||
    prepared.preparation.processor === "airwallex"
  ) {
    return null;
  }
  const all = (await getTranslations({ locale })) as unknown as Translate;
  const t = await getTranslations({ locale, namespace: "checkout" });
  const when = (date: string): string =>
    formatDate(day(date), locale, "weekdayDayMonth", "UTC");
  const applied = screen.discount ?? null;
  const lineItems = exactLineItems(
    screen.lines.map((line) => ({
      name: all("checkout.express.lineLabel", {
        product: line.productName,
        date: line.deliveryDate === null ? "" : when(line.deliveryDate),
      }),
      amountMinor:
        line.amount?.currency === total.currency
          ? amountAfterShares(
              line.position,
              line.amount.amountMinor,
              applied?.allocation ?? [],
            )
          : Number.NaN,
    })),
    prepared.preparation.elementOptions.amountMinor,
  );
  if (lineItems === null) return null;
  const items = screenItems(screen, all);
  const [privacyBefore = "", privacyAfter = ""] = all(
    "checkout.express.walletPrivacy",
    { privacyLink: PRIVACY_LINK_SLOT },
  ).split(PRIVACY_LINK_SLOT);
  const messages = Object.fromEntries(
    [...MESSAGE_KEYS, EXPRESS_MESSAGE_KEYS.emailInvalid].map((key) => [
      key,
      all(key),
    ]),
  );
  // Before the panel, so it runs before the panel paints (`walletSlotsScript`, X.9, G5).
  const nonce = requestCspNonce(await headers());
  return (
    <>
      <script
        dangerouslySetInnerHTML={{ __html: walletSlotsScript(methods) }}
        data-fo-wallet-probe=""
        nonce={nonce ?? undefined}
        suppressHydrationWarning
      />
      <ExpressCheckoutPanel
        code={codeControl}
        declined={payDeclinedAction}
        // A new amount is a new element (Stripe's Elements are created with it): remount.
        key={`${String(total.amountMinor)}:${total.currency}`}
        dividerLabel={all("checkout.express.or")}
        heading={all("checkout.express.heading")}
        locale={locale}
        messageKeys={EXPRESS_MESSAGE_KEYS}
        messages={messages}
        payExpress={sources?.payExpress ?? payExpressStepAction}
        price={{
          message: t.markup("price.changed", {
            old: OLD_SLOT,
            new: NEW_SLOT,
            b: (chunks) => `<b>${chunks}</b>`,
          }),
          confirm: t("price.confirm", { new: NEW_SLOT }),
        }}
        priceConfirm={confirmPrice}
        privacy={
          <p
            className="text-ink-2 m-0 text-sm leading-[1.45]"
            data-fo-express-privacy=""
          >
            {privacyBefore}
            {infoPageExists("privacy", locale) ? (
              <a
                className="text-link underline underline-offset-[4px]"
                href={infoPagePath("privacy", locale)}
              >
                {all("footer.link.privacy")}
              </a>
            ) : null}
            {privacyAfter}
          </p>
        }
        view={{
          preparation: prepared.preparation,
          methods,
          lineItems,
          expected: {
            amountMinor: total.amountMinor,
            currency: total.currency,
          },
          businessName: COMPANY.tradingName,
        }}
      >
        <CompactPreContractBlock
          cancellation={all("checkout.legal.cancellation")}
          deliveries={compactDeliveries(all, items, locale)}
          included={all("catalog.price.inclusive")}
          links={legalLinks(all, locale)}
          reductions={
            applied === null
              ? []
              : [
                  {
                    label: withCodes(
                      all("checkout.discount.line", { code: codeSlot("code") }),
                      { code: applied.code },
                    ),
                    amount: discountAmountText(applied.amount, locale),
                  },
                ]
          }
          title={all("payments.step.preContractTitle")}
          total={formatMoney(total, locale)}
          trader={[
            COMPANY.tradingName,
            ...(COMPANY.legalName === undefined ? [] : [COMPANY.legalName]),
          ].join(" · ")}
          {...(screen.mode === "test"
            ? { draftLabel: all("payments.step.draftLabel") }
            : {})}
        />
      </ExpressCheckoutPanel>
    </>
  );
}

/** The pay step rebuilt for a placed, unpaid purchase (the file header; AC-5). */
export async function UnpaidPayPage({
  locale,
  mode,
  confirmation,
  unpaid,
  notice,
}: {
  readonly locale: LocaleCode;
  readonly mode: "test" | "live";
  readonly confirmation: Extract<Confirmation, { kind: "placed" }>;
  readonly unpaid: UnpaidPurchase;
  /** Spec 014 AC-4: the message to announce on arrival (the payment options changed). */
  readonly notice?: string;
}): Promise<ReactElement> {
  const all = (await getTranslations({ locale })) as unknown as Translate;
  const c = await getTranslations({ locale, namespace: "confirmation" });
  const t = await getTranslations({ locale, namespace: "checkout" });
  const details = (delivery: ConfirmedDelivery): string[] => [
    ...(delivery.tier === null
      ? []
      : [
          delivery.tier.stems === null
            ? all(delivery.tier.labelKey)
            : all(delivery.tier.labelKey, { count: delivery.tier.stems }),
        ]),
    ...delivery.addonNameKeys.map((key) => all(key)),
    ...(delivery.card !== null && delivery.card.message !== ""
      ? [all("payments.step.printedCard")]
      : []),
  ];
  const total = confirmation.total;
  const count = confirmation.deliveries.length;
  return (
    <>
      {mode === "test" ? (
        <>
          <DemoBanner
            body={t("demo.bannerBody")}
            innerClassName={PAGE_FRAME}
            title={t("demo.bannerTitle")}
          />
          <p
            className={`${PAGE_FRAME} text-ink-2 m-0 pt-[10px] text-sm`}
            role="note"
          >
            {all("payments.step.testLabel")}
          </p>
        </>
      ) : null}
      <div
        className={`${PAGE_FRAME} pt-[32px] pb-[64px] md:pt-[40px]`}
        data-fo-pay-step="unpaid"
      >
        <div className="grid max-w-[720px] gap-[18px]">
          <h1 className={H1}>
            {t.rich("step.review", { em: (chunks) => <em>{chunks}</em> })}
          </h1>
          <p
            className="bg-paper-2 rounded-field text-ink-2 m-0 flex flex-wrap items-baseline gap-x-[12px] gap-y-[6px] px-[14px] py-[10px] text-sm"
            data-fo-unpaid=""
          >
            {confirmation.deliveries.map((delivery) => (
              <b
                className="text-ink num tracking-[0.02em]"
                key={delivery.reference}
              >
                {delivery.reference}
              </b>
            ))}
            <span>{all("payments.step.notPaidYet")}</span>
          </p>
          <div className="grid gap-[12px]">
            {confirmation.deliveries.map((delivery, index) => (
              <ConfirmedDeliveryCard
                all={all}
                delivery={delivery}
                eyebrow={
                  count > 1
                    ? `${t("step.deliveryOf", {
                        n: formatNumber(index + 1, locale),
                        total: formatNumber(count, locale),
                      })} · `
                    : ""
                }
                index={index}
                key={delivery.reference}
                labels={{
                  recipient: c("recap.recipient"),
                  date: c("recap.date"),
                  card: c("recap.card"),
                }}
                locale={locale}
                of={count}
                reference={all("tracking.eyebrow", {
                  reference: delivery.reference,
                })}
              />
            ))}
          </div>
          {await Panel({
            locale,
            mode,
            total,
            buyerCountry: unpaid.buyerCountry,
            destinations: unpaid.destinationCountries,
            billing: unpaid.buyer,
            ...(notice === undefined ? {} : { notice }),
            items: confirmation.deliveries.map((delivery) => ({
              name: delivery.productName,
              details: details(delivery),
              date: delivery.deliveryDate,
              city: delivery.city,
            })),
          })}
        </div>
      </div>
    </>
  );
}

/**
 * Step 4 after the 5th declined attempt (spec 021 §5.2 "Attempt cap", §5.3, §7; AC-4, AC-30;
 * TASK-493; the "tries used up" state on `docs/design/wireframes/checkout-*.dc.html`): the
 * purchase is closed unpaid, so there is no card form, no Pay and no "Change" link. Spec 013's
 * notice takes focus with `checkout.risk.attemptsExhausted`, then "Start again" (the first
 * bouquet's product page, orchestrator ruling 2026-11-08; the checkout start when none resolves)
 * and the support phone and WhatsApp link, as `payments.step.noScript` has them.
 */
export async function AttemptsEndedPage({
  locale,
  mode,
  productPath,
}: {
  readonly locale: LocaleCode;
  readonly mode: "test" | "live";
  readonly productPath: string | null;
}): Promise<ReactElement> {
  const all = (await getTranslations({ locale })) as unknown as Translate;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return (
    <>
      {mode === "test" ? (
        <>
          <DemoBanner
            body={t("demo.bannerBody")}
            innerClassName={PAGE_FRAME}
            title={t("demo.bannerTitle")}
          />
          <p
            className={`${PAGE_FRAME} text-ink-2 m-0 pt-[10px] text-sm`}
            role="note"
          >
            {all("payments.step.testLabel")}
          </p>
        </>
      ) : null}
      <div
        className={`${PAGE_FRAME} pt-[32px] pb-[64px] md:pt-[40px]`}
        data-fo-pay-step="ended"
      >
        <div className="grid max-w-[720px] gap-[18px]">
          <h1 className={H1}>
            {t.rich("step.review", { em: (chunks) => <em>{chunks}</em> })}
          </h1>
          <section
            aria-labelledby="co-pay-title"
            className="border-rule grid gap-[14px] border-t border-solid pt-[22px]"
          >
            <h2
              className="display m-0 text-(length:--text-lg) leading-[1.15]"
              id="co-pay-title"
            >
              {all("payments.step.payTitle")}
            </h2>
            <PaymentErrorNotice
              message={all("checkout.risk.attemptsExhausted")}
            >
              <a
                className={checkoutButtonClass(
                  "primary",
                  "sm",
                  "justify-self-start",
                )}
                data-fo-start-again=""
                href={productPath ?? `/${locale}`}
              >
                {all("checkout.risk.startAgain")}
              </a>
              <p className="m-0 flex flex-wrap gap-x-[22px] gap-y-[8px]">
                <a
                  className="text-link font-bold underline"
                  href={`tel:${COMPANY.contact.phoneE164}`}
                >
                  {COMPANY.contact.phoneDisplay}
                </a>
                <a
                  className="text-link font-bold underline"
                  href={whatsappHref(COMPANY.contact)}
                >
                  {all("tracking.help.whatsapp", {
                    phone: COMPANY.contact.phoneDisplay,
                  })}
                </a>
              </p>
            </PaymentErrorNotice>
          </section>
        </div>
      </div>
    </>
  );
}
