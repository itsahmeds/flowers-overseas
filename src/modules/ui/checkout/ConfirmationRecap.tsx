/**
 * `ConfirmationRecap` — "Your order" on the demo confirmation (spec 010 §5.3 "Confirmation";
 * `docs/design/wireframes/confirmation-{desktop,mobile}.dc.html` demo state, `.recap.plain`,
 * `.s10-rcpt`; TASK-201; the done page itself is TASK-206).
 *
 * What was placed, in the order the board draws it: the bouquet and tier, the recipient (name and
 * address, each in `<bdi>`), the date, the card (message and signature in `<bdi>`), then the total
 * through `formatMoney` and the note that nothing was charged. No phone, no email: the recap shows
 * what the buyer needs to recognise the order and nothing a shoulder-surfer should read.
 */
import type { ReactElement, ReactNode } from "react";

import type { LocaleCode } from "@/config/locales";
import { type Money, formatMoney } from "@/modules/i18n";

import { discountAmountText } from "./DiscountCodeField.tsx";
import { TOTAL_FIGURE, TOTAL_ROW } from "./styles.ts";

export interface ConfirmationRecapProps {
  readonly locale: LocaleCode;
  readonly id?: string;
  readonly title: string;
  readonly totalLabel: string;
  readonly labels: {
    readonly recipient: string;
    readonly date: string;
    readonly card: string;
  };
  readonly item: {
    readonly name: string;
    readonly details: readonly string[];
    readonly image?: ReactNode;
  };
  readonly recipient: { readonly name: string; readonly address: string };
  /** "Thursday 8 October", through `formatDate`. */
  readonly date: string;
  readonly card?: { readonly message: string; readonly signature?: string };
  /**
   * Spec 047 (AC-26, TASK-447): "Discount ({code})" (the code in `<bdi dir="ltr">`) and the amount
   * taken off, drawn negative above the total; no editing control (spec 010 A-founder-2026-10-14b).
   */
  readonly discountLine?: { readonly label: ReactNode; readonly amount: Money };
  /**
   * Spec 050 §5.2 item 5 (TASK-582): the friend's offer and the store credit, each named and drawn
   * negative under the discount line, as the basket's summary draws them.
   */
  readonly reductionLines?: readonly {
    readonly id: string;
    readonly label: string;
    readonly amount: Money;
  }[];
  /**
   * Spec 024 AC-8 (TASK-540): the date's fee as its own line ("Peak day delivery", the amount
   * charged for it), drawn above the discount; part of the total, never added to it.
   */
  readonly surchargeLine?: { readonly label: string; readonly amount: Money };
  readonly total: Money;
  /** "Nothing was charged." in demo. */
  readonly note?: string;
}

export function ConfirmationRecap({
  locale,
  id = "confirmation-recap",
  title,
  totalLabel,
  labels,
  item,
  recipient,
  date,
  card,
  discountLine,
  reductionLines = [],
  surchargeLine,
  total,
  note,
}: ConfirmationRecapProps): ReactElement {
  const titleId = `${id}-title`;
  // AC-37: the terms share one column as wide as the widest term, so every value starts on one
  // line and no term breaks inside its word (the checkout's `<main>` sets `overflow-wrap:
  // anywhere`, which split the pl "ODBIORCA" in the old fixed 70 px column; TASK-620). Each row
  // is a subgrid of the list. On a screen under 20 rem (a 390 px phone at 200 % zoom) the list
  // is one column and each value sits under its term; a long word in a value breaks, never the
  // page.
  const row = "text-ui col-span-full grid grid-cols-subgrid gap-y-[2px]";
  const term =
    "text-ink-3 pt-[3px] text-xs font-bold tracking-[0.1em] uppercase [overflow-wrap:normal]";
  const value = "m-0 min-w-0 [overflow-wrap:anywhere]";
  return (
    <aside
      aria-labelledby={titleId}
      className="bg-card rounded-field bg-[repeating-linear-gradient(to_bottom,transparent_0_39px,var(--color-paper-2)_39px_40px)] px-[26px] pt-[34px] pb-[26px] shadow-md"
      data-fo-confirmation-recap=""
      id={id}
    >
      <h2 className="display text-ink m-0 text-xl" id={titleId}>
        {title}
      </h2>
      <div className="mt-[18px] flex flex-wrap items-start gap-[16px]">
        <div className="bg-photo aspect-[4/5] w-[84px] flex-none overflow-hidden rounded-[12px]">
          {item.image}
        </div>
        {/* AC-37: beside the picture while it keeps 8 rem, under it below that. */}
        <div className="min-w-[min(8rem,100%)] flex-1 [overflow-wrap:anywhere]">
          <b className="font-display text-md block font-(--font-weight-display)">
            <bdi>{item.name}</bdi>
          </b>
          {item.details.map((detail) => (
            <span className="text-ink-2 block text-sm" key={detail}>
              {detail}
            </span>
          ))}
        </div>
      </div>
      <dl className="mt-[16px] mb-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[12px] gap-y-[8px] max-[20rem]:grid-cols-1">
        <div className={row}>
          <dt className={term}>{labels.recipient}</dt>
          <dd className={value}>
            <bdi>{recipient.name}</bdi>
            <br />
            <bdi>{recipient.address}</bdi>
          </dd>
        </div>
        <div className={row}>
          <dt className={term}>{labels.date}</dt>
          <dd className={value}>{date}</dd>
        </div>
        {card === undefined || card.message === "" ? null : (
          <div className={row}>
            <dt className={term}>{labels.card}</dt>
            <dd className={value}>
              <bdi>{card.message}</bdi>
              {card.signature === undefined || card.signature === "" ? null : (
                <>
                  {" "}
                  <bdi>{card.signature}</bdi>
                </>
              )}
            </dd>
          </div>
        )}
      </dl>
      {surchargeLine === undefined ? null : (
        <p
          className="text-ui mt-[12px] mb-0 flex justify-between gap-[16px]"
          data-fo-surcharge-line=""
        >
          <span className="text-ink-2">{surchargeLine.label}</span>
          <span className="font-bold [font-variant-numeric:tabular-nums]">
            <bdi>{formatMoney(surchargeLine.amount, locale)}</bdi>
          </span>
        </p>
      )}
      {discountLine === undefined ? null : (
        <p
          className="text-ui mt-[12px] mb-0 flex justify-between gap-[16px]"
          data-fo-discount-line=""
        >
          <span className="text-ink-2">{discountLine.label}</span>
          <span className="text-included font-bold [font-variant-numeric:tabular-nums]">
            {discountAmountText(discountLine.amount, locale)}
          </span>
        </p>
      )}
      {reductionLines.map((line) => (
        <p
          className="text-ui mt-[12px] mb-0 flex justify-between gap-[16px]"
          data-fo-reduction-line={line.id}
          key={line.id}
        >
          <span className="text-ink-2">{line.label}</span>
          <span className="text-included font-bold [font-variant-numeric:tabular-nums]">
            {discountAmountText(line.amount, locale)}
          </span>
        </p>
      ))}
      <div
        className={`${TOTAL_ROW} border-rule mt-[16px] border-t border-solid pt-[14px]`}
      >
        <span className="font-bold">{totalLabel}</span>
        <strong className={TOTAL_FIGURE}>{formatMoney(total, locale)}</strong>
      </div>
      {note === undefined ? null : (
        <p className="text-ink-2 mt-[6px] mb-0 text-sm">{note}</p>
      )}
    </aside>
  );
}
