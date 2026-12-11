/**
 * @purpose The client-safe `formatDuration`, re-exported by `client.ts` (spec 004 item 10; TASK-649)
 * @spec 003
 *
 * Its own file so the delivery countdown, which rides in the after-paint chunk of every page,
 * loads the duration formatter and not the money formatter beside it (see `client.ts`).
 */
import { FORMATTING_TAGS_CLIENT } from "../../config/locales-client.data.ts";

import { formatDuration as formatDurationIn } from "./time-format.ts";

/**
 * `minutes` as a short duration in `locale`'s words, exactly as the barrel's `formatDuration`
 * renders it (the delivery countdown, spec 004 §14 A-founder-2026-10-24a item 10). Throws on an
 * unknown locale, as `formatMoney` does.
 */
export function formatDuration(minutes: number, locale: string): string {
  const tag = FORMATTING_TAGS_CLIENT[locale];
  if (tag === undefined) {
    throw new Error(`formatDuration: unknown locale ${locale}`);
  }
  return formatDurationIn(minutes, tag);
}
