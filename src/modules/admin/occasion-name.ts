/**
 * @purpose An occasion's English name for admin pages, read from the public `catalog` messages (QA-27)
 * @spec 024
 *
 * An occasion's `labelKey` (`catalog.facet.occasion.*`) lives in the public catalogue, not in
 * `messages/admin/en.json`, so `adminT` cannot read it (TASK-530, QA-27: the country calendar
 * showed the raw keys). Admin is English in v0 (`ADMIN_LOCALE`).
 */
import { createTranslator } from "next-intl";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { loadMessages } from "@/modules/i18n";

import { ADMIN_LOCALE } from "./messages";

/** The occasion's English name, or `undefined` for a key that names no occasion. */
export function adminOccasionName(key: string | null): string | undefined {
  const occasion = OCCASIONS.find((candidate) => candidate.key === key);
  if (occasion === undefined) return undefined;
  const catalog = createTranslator({
    locale: ADMIN_LOCALE,
    messages: loadMessages(ADMIN_LOCALE, ["catalog"]),
  }) as unknown as (key: string) => string;
  return catalog(occasion.labelKey);
}
