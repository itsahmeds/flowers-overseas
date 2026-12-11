"use client";

/**
 * `CardMessageField` — the product page's **one** client island (spec 004 §14 A21 clause 5; spec
 * 009 AC-14's slot; `docs/design/wireframes/product-{desktop,mobile}.dc.html` "What should the
 * card say?"; TASK-179, TASK-228, TASK-229).
 *
 * It does three small things, all on text the server already printed:
 *
 *  1. **The card message.** It renders the card-message `<textarea>` and its counter, and mirrors
 *     what is typed into the card preview: the words go into the `<bdi>` of the
 *     `[data-fo-card-text]` line `PrintedCardPreview` drew, and the sample sentence before it is
 *     marked `aria-hidden="true"` while there are words, which is also what `globals.css` swaps the
 *     two lines on (spec 042 §5.3.2, AC-10). The limit is **graphemes**, the one constant checkout uses
 *     (`CARD_MESSAGE_MAX`, spec 004 AC-51): the counter shows the grapheme count against it, and a
 *     grapheme past it is refused (a paste is cut to the limit). It sets no `maxLength`: that
 *     attribute counts UTF-16 units, so it would refuse a 200-grapheme message with an emoji in
 *     it. Without JavaScript the field still types, goes nowhere, and the preview keeps its
 *     labelled sample sentence.
 *  2. **The size and the date follow the buyer** (spec 009 §14 A12, AC-31, AC-13; TASK-228,
 *     TASK-129): it runs `useDateAndTierEnhancer()` (`./DateAndTierEnhancer.ts`), which copies the
 *     server's strings for the chosen size on the chosen date into every `[data-fo-tier-slot]`.
 *     No money is computed here.
 *  3. **Caveat waits for the buyer** (TASK-650, finding LH-4): it runs `useHandFaceWait()`
 *     (`./HandFaceWait.ts`), which lets Caveat into the card once the card nears the viewport, and
 *     lets it in when the field takes focus, so a phone's first paint fetches no Caveat file.
 *
 * **The message goes only where the buy form posts it** (spec 009 §14 A-orchestrator-2026-12-10d,
 * AC-39; spec 004 §14 A-orchestrator-2026-12-10f; TASK-627). The `<textarea>` carries the `name`
 * it is given, so the buy controls send it in the POST body to the start route, which keeps it for
 * checkout step 2; the line under it (`note`, `product.card.carried`) says so. The island itself
 * stores nothing (no cookie, no storage, no URL) and makes no network access of any kind — no
 * `fetch`, no XHR, no socket, no dynamic import (spec 009 AC-14; `tests/unit/product-card-
 * preview.test.tsx` reads this file and its import graph for each). It adds no inline script.
 *
 * **Strings arrive as props or as the server's own text** (spec 004 §13 Q13 option (b)): no
 * `next-intl`, no `Intl`, no zod in the browser. Graphemes are counted by checkout's own
 * in-browser count, `approximateGraphemes()` (`../checkout/graphemes.ts`, dependency-free and
 * pinned equal to the server's `countGraphemes()` on checkout's fixture set), so the card counts
 * the same way on the product page and at checkout.
 */
import { useEffect, useState } from "react";
import type { ReactElement } from "react";

import { approximateGraphemes } from "../checkout/graphemes.ts";

import { useDateAndTierEnhancer } from "./DateAndTierEnhancer.ts";
import { useHandFaceWait } from "./HandFaceWait.ts";

export interface CardMessageFieldProps {
  readonly id: string;
  /** The field's form name (`cardMessage`): the buy controls post it (spec 009 AC-39). */
  readonly name?: string;
  /**
   * The line under the field, at the start of the counter's row (`product.card.carried`, the
   * server's string); it describes the field with the counter.
   */
  readonly note?: string;
  readonly noteClassName?: string;
  /** The id of the visible text that names the field (the step's legend). */
  readonly labelledBy: string;
  /** The limit in graphemes (`CARD_MESSAGE_MAX`). */
  readonly max: number;
  /** The limit, formatted on the server (`formatNumber`), e.g. "200". */
  readonly limit: string;
  readonly className?: string;
  readonly counterClassName?: string;
}

/** The words line of the preview the server drew (and the build check's island marker). */
export const CARD_TEXT_SELECTOR = "[data-fo-card-text]";

/**
 * The longest start of `text` that is at most `max` graphemes: whole code points are added while
 * the count stays within the limit, so a cluster's extending marks stay with it and the next
 * cluster is where it stops.
 */
function cut(text: string, max: number): string {
  let kept = "";
  for (const char of text) {
    if (approximateGraphemes(kept + char) > max) break;
    kept += char;
  }
  return kept;
}

export function CardMessageField({
  id,
  name,
  note,
  noteClassName,
  labelledBy,
  max,
  limit,
  className,
  counterClassName,
}: CardMessageFieldProps): ReactElement {
  const [text, setText] = useState("");

  useEffect(() => {
    for (const line of document.querySelectorAll(CARD_TEXT_SELECTOR)) {
      // The words replace the line's `<bdi>` text at once, keystroke by keystroke; the sample
      // sentence stays the server's node, so clearing the field shows it again with no second
      // copy of the string in this bundle.
      const words = line.firstElementChild;
      if (words !== null) words.textContent = text;
      line.previousElementSibling?.setAttribute(
        "aria-hidden",
        String(text !== ""),
      );
    }
  }, [text]);

  useHandFaceWait();
  useDateAndTierEnhancer();

  const counter = (
    <p className={counterClassName} id={`${id}-count`}>
      {approximateGraphemes(text)}
      {" / "}
      {limit}
    </p>
  );
  return (
    <>
      <textarea
        aria-describedby={
          note === undefined ? `${id}-count` : `${id}-note ${id}-count`
        }
        aria-labelledby={labelledBy}
        className={className}
        dir="auto"
        id={id}
        name={name}
        onChange={(event) => {
          const value = event.target.value;
          if (approximateGraphemes(value) <= max) {
            setText(value);
          } else if (approximateGraphemes(text) < max) {
            // A paste past the limit keeps what fits; a grapheme typed at the limit is refused.
            setText(cut(value, max));
          }
        }}
        // Four 38 px lines, as the buy column draws them (`d1210`).
        rows={4}
        value={text}
      />
      {note === undefined ? (
        counter
      ) : (
        <div className="mt-[6px] flex items-baseline justify-between gap-[12px]">
          <p className={noteClassName} id={`${id}-note`}>
            {note}
          </p>
          {counter}
        </div>
      )}
    </>
  );
}
