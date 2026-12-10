/**
 * `ConsentBanner`, server half (spec 004 §5.3, §7, §8, AC-17, AC-19, AC-20; TASK-051).
 *
 * A synchronous Server Component with no JavaScript of its own. Its whole job is to resolve the
 * copy and project the cookie register into the plain data the island renders, so that the browser
 * receives **text and numbers, never the catalogue and never the register** (§13 Q13 option (b),
 * §14 A1). `SiteFooter` narrows next-intl's key union the same way and for the same reason: the
 * register's `purposeKey` is a string at the type level because it comes from a zod-parsed config,
 * and a key that does not resolve fails `pnpm i18n:check`.
 *
 * Rendered once by `src/app/[locale]/layout.tsx`, which is what makes "once per locale document"
 * true. Whether the sheet asks at all is the layout's `prompt`, from the one reader
 * `consentSources()` (spec 004 §14 A-founder-2026-10-19d clause 1; TASK-279): with no consent
 * source active, nothing mounts until "Cookie settings" is activated (`ConsentBannerLoader`). The
 * island waits for the language popup: the popup is asked first and the two are never on screen
 * together (spec 003 §14 A14 as amended by A16; the gate in `ConsentBannerIsland.tsx`).
 *
 * Once the privacy notice exists, the controller sentence gives way to a link to it (spec 041 §2,
 * AC-29; TASK-626). `src/modules/ui` may not read `src/modules/content`, so the banner asks the
 * fact the notice's existence derives from, `isTraderIdentityComplete()`, and composes the URL
 * from the registry's leaf slug with `localePath()`, as the footer does. A locale with no leaf
 * slug has no privacy page and keeps the sentence. `tests/unit/consent-banner-privacy.test.tsx`
 * holds the two answers to `infoPageExists("privacy", locale)` and `infoPagePath()` in every
 * routable locale.
 */
import { useLocale, useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { isTraderIdentityComplete } from "@/config/company";
import { infoPage } from "@/config/info-pages";
import { localePath } from "@/modules/i18n";

import { ConsentBannerLoader } from "./ConsentBannerLoader";
import { type ConsentTranslate, consentView } from "./consentView";

/** The privacy notice's URL in `locale` while it exists, else `undefined` (spec 041 §2). */
function privacyHref(locale: string): string | undefined {
  if (!isTraderIdentityComplete()) return undefined;
  const leaf = infoPage("privacy").leafSlugs?.[locale];
  return leaf === undefined ? undefined : localePath(locale, "legal", leaf);
}

/**
 * One prop: whether a consent source is active (`consentPrompt(consentSources(process.env))`,
 * decided by the layout). The locale is the request's, published by `setRequestLocale()` in the
 * layout, and the register is global. A `locale` prop would be a second source of truth for
 * something the translator already knows — `SiteFooter` takes one only because it builds
 * locale-prefixed hrefs.
 */
export function ConsentBanner({
  prompt,
}: {
  readonly prompt: boolean;
}): ReactElement {
  const translate = useTranslations();
  const locale = useLocale();
  // The one cast, and the same one `SiteFooter` makes: config-supplied keys
  // (`consent.cookies.ga.purpose`) are strings, the translator's parameter is the catalogue's key
  // union, and `pnpm i18n:check` reads the same register to prove every one of them resolves.
  const narrowed: ConsentTranslate = (key, values) =>
    translate(key as Parameters<typeof translate>[0], values);
  return (
    <ConsentBannerLoader
      prompt={prompt}
      view={consentView(narrowed, { privacyHref: privacyHref(locale) })}
    />
  );
}
