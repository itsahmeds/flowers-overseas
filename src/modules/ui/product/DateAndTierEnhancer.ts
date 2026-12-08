/**
 * `DateAndTierEnhancer` — the size and date half of the product page's **one** client island
 * (spec 009 §2 "Server-rendered grid + one small island", §5.4, §13 Q5, AC-13, AC-14; spec 009
 * §14 A12, AC-31; TASK-228, TASK-129). `CardMessageField`, the island's boundary, runs it through
 * `useDateAndTierEnhancer()`, so the page still adds exactly one island and one chunk.
 *
 * When the buyer picks a size (`name="tier"`) or a date (`name="date"`), every
 * `[data-fo-tier-slot]` on the page takes the text the server printed for that size on that date,
 * and the summary shows the surcharge line of the chosen date only. **No money is computed here:**
 * the chosen size's carrier (its radio, or the single size's text) holds each slot's string as
 * `data-fo-say-<slot>`, and the total of each selectable date as `data-fo-say-total-<date>`, each
 * the server's `formatMoney` of the view model's totals table. So the total the island shows
 * equals, byte for byte, the total the server renders for the same `?tier=&date=` (AC-13). The
 * total sits in an `aria-live="polite"` region, and a slot is written only when its text changes,
 * so the region speaks only when the figure moved.
 *
 * It reads the form's own DOM and nothing else: no `fetch`, no XHR, no socket, no dynamic import,
 * no timer, no storage, no URL change (AC-14; `tests/unit/product-card-preview.test.tsx` checks the
 * island's whole import graph). Without JavaScript the form submits and the server re-renders.
 */
import { useEffect } from "react";

/** Every node that shows a figure of the chosen size (and, for the total, of the chosen date). */
export const TIER_SLOT_SELECTOR = "[data-fo-tier-slot]";

/** The carrier of the size on display: the checked size radio, or a single size's own text. */
export const CHOSEN_SIZE_SELECTOR =
  'input[name="tier"]:checked,[data-fo-tier-selector="single"] [data-fo-tier]';

/** The checked date radio. */
export const CHOSEN_DATE_SELECTOR = 'input[name="date"]:checked';

/** The summary's surcharge lines, one per selectable date with a fee (`data-fo-fee-date`). */
export const FEE_ROW_SELECTOR = "[data-fo-fee-date]";

/** Anything with attributes: a radio in the browser, a parsed tag in a test. */
export interface SayCarrier {
  getAttribute(name: string): string | null;
}

/** The attribute that carries `slot`'s text, on `date` when one is given. */
export function sayAttribute(slot: string, date?: string): string {
  return date === undefined
    ? `data-fo-say-${slot}`
    : `data-fo-say-${slot}-${date}`;
}

/** What `slot` shows for the size `size` carries on `date`: the dated string, else the undated. */
export function sayFor(
  size: SayCarrier,
  slot: string,
  date: string | undefined,
): string | null {
  return (
    (date === undefined ? null : size.getAttribute(sayAttribute(slot, date))) ??
    size.getAttribute(sayAttribute(slot))
  );
}

/** Show the chosen size on the chosen date in every slot, and the chosen date's surcharge line. */
export function showSelection(root: ParentNode): void {
  const size = root.querySelector(CHOSEN_SIZE_SELECTOR);
  const date =
    root.querySelector<HTMLInputElement>(CHOSEN_DATE_SELECTOR)?.value;
  if (size !== null) {
    for (const node of root.querySelectorAll<HTMLElement>(TIER_SLOT_SELECTOR)) {
      const text = sayFor(size, node.dataset.foTierSlot ?? "", date);
      if (text !== null && node.textContent !== text) node.textContent = text;
    }
  }
  for (const row of root.querySelectorAll<HTMLElement>(FEE_ROW_SELECTOR)) {
    row.hidden = row.dataset.foFeeDate !== date;
  }
}

/** Whether a change event came from a size or a date radio. */
export function isSelectionChange(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement &&
    (target.name === "tier" || target.name === "date")
  );
}

/**
 * Follow the buyer's size and date. On mount it also reads the checked radios, because a browser
 * may restore another size or date than the server rendered.
 */
export function useDateAndTierEnhancer(): void {
  useEffect(() => {
    const onChange = (event: Event): void => {
      if (isSelectionChange(event.target)) showSelection(document);
    };
    showSelection(document);
    document.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("change", onChange);
    };
  }, []);
}
