"use client";

/**
 * Step 4's island when the processor is Airwallex (spec 014 §5.3 "Step 3, `test` and `live`,
 * processor `airwallex`"; AC-21, AC-25; TASK-502): "Payment", the message region, the one line
 * saying the payment details are entered on a secure payment page, then the server-rendered
 * pre-contract block (`children`) and spec 013's pay button with the same label and amount as
 * the Stripe variant. No Stripe.js, no Payment Element and no processor line. The logic is
 * `createHostedController` (`./hosted-controller.ts`).
 *
 * States: ready; submitting (the button's pending label); redirecting (the button says it is
 * taking the buyer to the payment page); a message (methods changed, unavailable). The pay button
 * renders only once hydrated, so with JavaScript off the page shows spec 013's `<noscript>`
 * notice instead of a dead button.
 */
import {
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import type { PanelMessageKeys, PayAnswer } from "./controller.ts";
import {
  createHostedController,
  type HostedPanelPreparation,
  type HostedRedirect,
  redirectToHostedPage,
} from "./hosted-controller.ts";
import { PayButton } from "./PayButton.tsx";
import { PaymentErrorNotice } from "./PaymentErrorNotice.tsx";

export interface HostedPaymentPanelProps {
  readonly locale: string;
  /** The hosted page's language (`airwallexLocale(locale)`). */
  readonly hostedLocale: string;
  readonly preparation: HostedPanelPreparation;
  readonly title: string;
  /** "You will enter your payment details on a secure payment page." */
  readonly notice: string;
  readonly payLabel: string;
  readonly pendingLabel: string;
  readonly redirectingLabel: string;
  readonly messages: Readonly<Record<string, string>>;
  readonly messageKeys: PanelMessageKeys;
  /** A message to announce on arrival (spec 014 AC-4: the payment options changed). */
  readonly initialMessageKey?: string;
  readonly seenTotal: {
    readonly amountMinor: number;
    readonly currency: string;
  };
  readonly pay: (locale: string, form: FormData) => Promise<PayAnswer>;
  /** Tests: a double of the hosted page redirect. */
  readonly redirect?: HostedRedirect;
  /** The pre-contract block, server-rendered, directly above the button. */
  readonly children?: ReactNode;
}

/** Hydration needs no store: nothing ever changes after the first client render. */
function noSubscription(): () => void {
  return () => undefined;
}

export function HostedPaymentPanel({
  locale,
  hostedLocale,
  preparation,
  title,
  notice,
  payLabel,
  pendingLabel,
  redirectingLabel,
  messages,
  messageKeys,
  initialMessageKey,
  seenTotal,
  pay,
  redirect = redirectToHostedPage,
  children,
}: HostedPaymentPanelProps): ReactElement {
  // Hydrated: the button needs JavaScript (the server snapshot is `false`, so no dead button).
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [pending, setPending] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [messageKey, setMessageKey] = useState<string | null>(
    initialMessageKey ?? null,
  );
  const unavailableKey = messageKeys.unavailable;
  const controller = useMemo(
    () =>
      createHostedController({
        preparation,
        locale,
        hostedLocale,
        origin: typeof window === "undefined" ? "" : window.location.origin,
        unavailableKey,
        pay: (form) => pay(locale, form),
        redirect,
        onRedirecting: () => {
          setRedirecting(true);
        },
      }),
    [preparation, locale, hostedLocale, unavailableKey, pay, redirect],
  );

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessageKey(null);
    const result = await controller.pay(new FormData(event.currentTarget));
    if (result.kind === "navigate") {
      window.location.assign(result.location);
      return;
    }
    if (result.kind === "left") return;
    if (result.kind === "message") setMessageKey(result.messageKey);
    setRedirecting(false);
    setPending(false);
  }

  return (
    <form
      aria-labelledby="co-pay-title"
      className="border-rule grid gap-[14px] border-t border-solid pt-[22px]"
      data-fo-payment-panel="hosted"
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <h2
        className="display m-0 text-(length:--text-lg) leading-[1.15]"
        id="co-pay-title"
      >
        {title}
      </h2>
      <PaymentErrorNotice
        message={
          messageKey === null
            ? null
            : (messages[messageKey] ?? messages[messageKeys.generic] ?? null)
        }
      />
      <p className="text-ink-2 m-0 text-sm" data-fo-hosted-notice="">
        {notice}
      </p>
      <input
        name="seenTotalMinor"
        type="hidden"
        value={String(seenTotal.amountMinor)}
      />
      <input name="seenCurrency" type="hidden" value={seenTotal.currency} />
      {/* Spec 014 §5.2: the processor this step was rendered for. */}
      <input name="processor" type="hidden" value="airwallex" />
      {children}
      {ready ? (
        <PayButton
          label={payLabel}
          pending={pending}
          pendingLabel={redirecting ? redirectingLabel : pendingLabel}
        />
      ) : null}
    </form>
  );
}
