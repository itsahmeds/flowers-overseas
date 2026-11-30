/**
 * `DeliveryCountdown` — the delivery countdown's box as served (spec 004 §14
 * A-founder-2026-10-24a item 10, AC-109; TASK-393; `wireframes/product-desktop.dc.html`, the
 * countdown state, and the cards' reserved `.cm-cd` box).
 *
 * It writes the facts and nothing that depends on the clock: `data-fo-slots` holds
 * `nextDeliverySlots()`' slots and zone, the same bytes for every visitor, and the line
 * `delivery.countdown.tomorrow` is in the HTML but `hidden`, its `{duration}` an empty slot. The
 * motion module's `startCountdown()` (`./countdown.ts`, whose attribute constants these are;
 * `tests/unit/delivery-countdown.test.tsx` runs it on this markup) decides after paint whether the line is
 * true for this visitor and fills the slot; without JavaScript it stays hidden.
 *
 * **Nothing shifts when it shows** (AC-110): the box is reserved at two lines and clamps the line
 * to two, so a wrapped line (a narrow card, a longer locale) fills the box and never grows it. Leaf
 * ink, no red, not a live region. Server Component; renders only where there are facts.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { Icon } from "../icons/Icon.tsx";

import type { DeliverySlotsView } from "./viewModel.ts";

/** A character no message holds: where the message is cut around `{duration}`. */
const DURATION_MARK = "\uE000";

export interface DeliveryCountdownProps {
  readonly slots: DeliverySlotsView;
  /** The box's own spacing and type step: the card's or the price block's. */
  readonly className: string;
}

export function DeliveryCountdown({
  slots,
  className,
}: DeliveryCountdownProps): ReactElement {
  const delivery = useTranslations("delivery");
  const [before, after] = delivery("countdown.tomorrow", {
    duration: DURATION_MARK,
  }).split(DURATION_MARK);
  return (
    <p
      className={`text-included m-0 line-clamp-2 min-h-[2lh] font-bold ${className}`}
      data-fo-slots={JSON.stringify(slots)}
    >
      <span data-fo-countdown="" hidden>
        <Icon
          className="me-[6px] inline-block align-[-2px]"
          name="clock"
          size={14}
        />
        {before}
        <span data-fo-countdown-duration="" />
        {after}
      </span>
    </p>
  );
}
