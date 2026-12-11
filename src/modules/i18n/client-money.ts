/**
 * @purpose The client-safe `formatMoney`, re-exported by `client.ts` (TASK-522, TASK-649)
 * @spec 003
 *
 * Moved out of `client.ts` by TASK-649 so a caller of `formatDuration` does not load the money
 * formatter: see the barrel's header. Reaches only import-free files, as before.
 */
import { CURRENCY_EXPONENTS_CLIENT } from "../../config/currencies-client.data.ts";
import { FORMATTING_TAGS_CLIENT } from "../../config/locales-client.data.ts";

import { type FormatMoneyOptions, formatMinorMoney } from "./money-format.ts";

/** Integer minor units and an ISO currency: the barrel's `Money`, restated without zod. */
export interface ClientMoney {
  readonly amountMinor: number | bigint;
  readonly currency: string;
}

/**
 * `money` in `locale`'s format, exactly as the barrel's `formatMoney` renders it. Throws on a
 * non-integer amount, an unknown currency or an unknown locale, as the barrel's does.
 */
export function formatMoney(
  money: ClientMoney,
  locale: string,
  opts: FormatMoneyOptions = {},
): string {
  if (
    typeof money.amountMinor !== "bigint" &&
    !Number.isSafeInteger(money.amountMinor)
  ) {
    throw new Error("formatMoney: amountMinor must be an integer");
  }
  const exponent = CURRENCY_EXPONENTS_CLIENT[money.currency];
  if (exponent === undefined) {
    throw new Error(`formatMoney: unknown currency ${money.currency}`);
  }
  const tag = FORMATTING_TAGS_CLIENT[locale];
  if (tag === undefined) {
    throw new Error(`formatMoney: unknown locale ${locale}`);
  }
  return formatMinorMoney(
    tag,
    money.currency,
    money.amountMinor,
    exponent,
    opts,
  );
}
