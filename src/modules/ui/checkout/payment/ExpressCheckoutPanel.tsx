"use client";

/**
 * `ExpressCheckoutPanel` (spec 013 §14 A-founder-2026-10-25a X.2, X.4, X.9; AC-54, AC-55, AC-60,
 * AC-62; spec 010 AC-106; TASK-422; `.xp` and `.sso-or` on the four-step pass of
 * `docs/design/wireframes/checkout-{desktop,mobile}.dc.html`, `ExpressCheckoutPanel` in
 * `docs/design/system/components.dc.html`): Apple Pay, Google Pay and Link at the top of step 3.
 *
 * Step 3 renders this island only when the server-visible conditions hold (mode, flags, no
 * pending price notice, a total the `lineItems` sum to), so Stripe.js loads nowhere else. In
 * document order: the refusal region, then the panel (heading, the server-rendered compact
 * pre-contract block as `children`, directly followed by the element's slot, then the privacy
 * line), then the text divider. While the element loads its space is reserved, so the form below
 * does not move when the buttons appear (X.9, G5): the space is the buttons' own
 * (`expressSlots`), and an inline script before the panel lowers it, or removes the panel, before
 * the first paint where the browser can show fewer or none (`WALLET_PROBE_SCRIPT`). When Stripe
 * still answers no ready wallet after load, the panel and the divider are removed (G5, the
 * founder's delegated answer of 2026-12-01; the move is measured in
 * `tests/e2e/express-layout-shift.spec.ts`). With JavaScript off
 * (`@media (scripting: none)`) neither shows: the typed form is the way.
 *
 * The logic is `createExpressController` (`./express-controller.ts`); this file holds the state.
 */
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { formatMoney } from "@/modules/i18n/client";

import type { DeclineAnswer } from "./controller.ts";
import { loadStripeGlobal } from "./controller.ts";
import {
  createExpressController,
  type ExpressAnswer,
  type ExpressMessageKeys,
  type ExpressMoney,
  type ExpressNotice,
  type ExpressPayBody,
  type ExpressPreparation,
  type ExpressStripeLike,
  type ExpressStripeLoader,
  expressSlots,
  NEW_SLOT,
  OLD_SLOT,
  walletSlotsHint,
} from "./express-controller.ts";
import { NOTICE_BLOCKING } from "../styles.ts";
import { SubmitButton } from "../SubmitButton.tsx";

/**
 * The reserved slot's height by the buttons the element can render (`expressSlots`): stacked on a
 * phone, one row from `md`. The pre-paint script can lower it to one or remove the panel
 * (`globals.css`, "Express panel"), so the space reserved is the space the buttons take.
 */
const RESERVED = {
  1: "min-h-[54px]",
  2: "min-h-[118px] md:min-h-[54px]",
} as const;
const SKELETON_COLUMNS = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
} as const;

export interface ExpressPriceCopy {
  /** The price notice's sentence, with `{old}` and `{new}` left as slots and its `<b>` kept. */
  readonly message: string;
  /** Its "Continue at" label, with `{new}` left as a slot. */
  readonly confirm: string;
}

export interface ExpressCheckoutPanelProps {
  readonly locale: string;
  readonly view: ExpressPreparation;
  /** The express heading, resolved by the pay step. */
  readonly heading: string;
  /** The divider's "or", resolved by the pay step. */
  readonly dividerLabel: string;
  /** The wallet privacy line with its link, server-rendered. */
  readonly privacy: ReactNode;
  /** Our messages by key for the refusals (the pay step resolves them). */
  readonly messages: Readonly<Record<string, string>>;
  readonly messageKeys: ExpressMessageKeys;
  readonly price: ExpressPriceCopy;
  /**
   * "Continue at {new}": the checkout's own `confirmPrice` post (spec 010 AC-61), its action and
   * its routing fields, server-rendered; the island adds the new total.
   */
  readonly priceConfirm: {
    readonly action: (form: FormData) => Promise<void>;
    readonly fields: ReactNode;
  };
  readonly payExpress: (
    locale: string,
    body: ExpressPayBody,
  ) => Promise<ExpressAnswer>;
  readonly declined: (locale: string) => Promise<DeclineAnswer>;
  /** Tests: a double of the Stripe.js loader. */
  readonly load?: ExpressStripeLoader;
  /** The compact pre-contract block, server-rendered, directly above the buttons. */
  readonly children: ReactNode;
  /**
   * Spec 047's code control, server-rendered, directly above the panel (§13 Q15 Option B;
   * TASK-448). It goes with the panel: when no wallet is ready, the buyer pays on step 4, where
   * the same control sits.
   */
  readonly code?: ReactNode;
}

interface AnalyticsWindow {
  __foAnalytics?: {
    track(name: string, params?: Record<string, unknown>): void;
  };
}

const loadExpressStripe: ExpressStripeLoader = (key, locale) =>
  loadStripeGlobal<ExpressStripeLike>(key, locale);

/** The `<b>` of the price notice as React, the rest as text (no HTML is injected). */
function bolded(text: string): ReactNode[] {
  return text
    .split(/<\/?b>/u)
    .map((part, index) => (index % 2 === 1 ? <b key={part}>{part}</b> : part));
}

function money(value: ExpressMoney, locale: string): string {
  return formatMoney(value, locale);
}

function PriceNotice({
  notice,
  locale,
  price,
  priceConfirm,
}: {
  readonly notice: Extract<ExpressNotice, { kind: "price" }>;
  readonly locale: string;
  readonly price: ExpressPriceCopy;
  readonly priceConfirm: ExpressCheckoutPanelProps["priceConfirm"];
}): ReactElement {
  const next = money(notice.new, locale);
  return (
    <form action={priceConfirm.action} className="grid gap-[10px]">
      {priceConfirm.fields}
      <input name="seenCurrency" type="hidden" value={notice.new.currency} />
      <p className="m-0">
        {bolded(
          price.message
            .replace(OLD_SLOT, money(notice.old, locale))
            .replace(NEW_SLOT, next),
        )}
      </p>
      <SubmitButton
        className="max-md:w-full md:justify-self-start"
        name="confirmedTotalMinor"
        size="sm"
        value={String(notice.new.amountMinor)}
      >
        {price.confirm.replace(NEW_SLOT, next)}
      </SubmitButton>
    </form>
  );
}

export function ExpressCheckoutPanel({
  locale,
  view,
  heading,
  dividerLabel,
  privacy,
  messages,
  messageKeys,
  price,
  priceConfirm,
  payExpress,
  declined,
  load = loadExpressStripe,
  children,
  code,
}: ExpressCheckoutPanelProps): ReactElement {
  const [phase, setPhase] = useState<"loading" | "ready" | "none">("loading");
  const [notice, setNotice] = useState<ExpressNotice | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const controller = useMemo(
    () =>
      createExpressController({
        view,
        locale,
        origin: typeof window === "undefined" ? "" : window.location.origin,
        messageKeys,
        load,
        payExpress: (body) => payExpress(locale, body),
        declined: () => declined(locale),
        onState: (state) => {
          if (state.kind === "notice") setNotice(state.notice);
          else setPhase(state.kind);
        },
        navigate: (location) => {
          window.location.assign(location);
        },
        track: (name, params) => {
          (window as AnalyticsWindow).__foAnalytics?.track(name, params);
        },
      }),
    [view, locale, messageKeys, load, payExpress, declined],
  );
  useEffect(() => {
    const target = slot.current;
    if (target === null) return;
    // The pre-paint script found no wallet this browser could show: the stylesheet already keeps
    // the panel out of the layout, and Stripe.js is not loaded for nothing.
    if (walletSlotsHint(area.current?.previousElementSibling ?? null) === 0) {
      setPhase("none");
      return;
    }
    void controller.mount(target);
  }, [controller]);
  useEffect(() => {
    if (notice !== null) alert.current?.focus();
  }, [notice]);

  // A price change takes the panel aside until the buyer confirms the new total (the board).
  const absent = phase === "none" || notice?.kind === "price";
  const count = expressSlots(view.methods);

  return (
    // `contents`: the panel's parts sit in the letter's own grid, as the board draws them.
    <div
      className="contents noscript:hidden"
      data-fo-express-area=""
      ref={area}
    >
      {code === undefined ? null : (
        <div data-fo-express-code="" hidden={phase === "none"}>
          {code}
        </div>
      )}
      <div
        aria-live="polite"
        className="empty:hidden"
        data-fo-express-notice-region=""
      >
        {notice === null ? null : (
          <div
            className={`${NOTICE_BLOCKING} focus-visible:outline-focus focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-solid`}
            data-fo-express-notice={notice.kind}
            ref={alert}
            role="alert"
            tabIndex={-1}
          >
            {notice.kind === "price" ? (
              <PriceNotice
                locale={locale}
                notice={notice}
                price={price}
                priceConfirm={priceConfirm}
              />
            ) : (
              <p className="m-0">
                {messages[notice.messageKey] ??
                  messages[messageKeys.generic] ??
                  ""}
              </p>
            )}
          </div>
        )}
      </div>
      <section
        aria-labelledby="co-express-title"
        className="grid gap-[14px]"
        data-fo-express={phase}
        hidden={absent}
      >
        <h2
          className="display text-h3 max-md:text-h3-s m-0 leading-[1.2]"
          id="co-express-title"
        >
          {heading}
        </h2>
        {children}
        <div className={`grid ${RESERVED[count]}`} data-fo-express-slot="">
          <div
            aria-hidden="true"
            className={`col-start-1 row-start-1 grid gap-[10px] ${SKELETON_COLUMNS[count]}`}
            data-fo-express-skeleton=""
            hidden={phase !== "loading"}
          >
            {Array.from({ length: count }, (_, index) => (
              <i
                className="bg-paper-3 block h-[54px] rounded-full"
                key={index}
              />
            ))}
          </div>
          <div
            className="col-start-1 row-start-1"
            data-fo-express-element=""
            ref={slot}
          />
        </div>
        {privacy}
      </section>
      <p
        className="text-ink-2 before:bg-rule after:bg-rule m-0 flex items-center gap-[14px] text-sm before:h-px before:flex-1 before:content-[''] after:h-px after:flex-1 after:content-['']"
        data-fo-express-or=""
        hidden={absent}
      >
        {dividerLabel}
      </p>
    </div>
  );
}
