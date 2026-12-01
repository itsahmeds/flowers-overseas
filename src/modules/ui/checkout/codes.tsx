/**
 * The code slots of a translated sentence: `codeSlot(name)` marks where a code goes, `withCodes`
 * draws each marked code inside `<bdi dir="ltr">` (spec 047 §7, TASK-447). Pure and server-safe
 * (React only), so the `ui` barrel can export them to other modules (spec 050's share block)
 * without pulling the discount field's money formatting along (TASK-528).
 */
import { Fragment, type ReactNode } from "react";

/** The marker a translated sentence carries where a code goes (no translation contains it). */
export function codeSlot(name: string): string {
  return `\u0000${name}\u0000`;
}

/**
 * A translated sentence with each `codeSlot(name)` replaced by that code inside
 * `<bdi dir="ltr">` (§7: the code text is locale-neutral and reads left to right in `/ar-XB`).
 */
export function withCodes(
  text: string,
  codes: Readonly<Record<string, string>>,
): ReactNode {
  const parts = text.split("\u0000");
  return parts.map((part, index) =>
    index % 2 === 1 && part in codes ? (
      <bdi data-fo-discount-code="" dir="ltr" key={`${part}-${String(index)}`}>
        {codes[part]}
      </bdi>
    ) : (
      <Fragment key={`t-${String(index)}`}>{part}</Fragment>
    ),
  );
}
