/**
 * The language bar, server half (spec 003 §14 A-founder-2026-10-19d clauses 1 and 4;
 * `docs/design/wireframes/language-bar-{desktop,mobile}.dc.html`; TASK-636). The file keeps the
 * popup's name: the spec calls this half "the popup's server half", and the deferred set, the
 * client-JS budget and the chunk scans name it.
 *
 * A Server Component with no JavaScript of its own. It projects the locale registry into what the
 * island needs, builds every link with `localePath()` (the only URL builder, AC-13) and resolves
 * every string, so the browser receives text and links, never the registry or the catalogue. A
 * locale added to `src/config/locales.ts` appears with no edit here (AC-5, AC-31).
 *
 * **Links go to the same page in each locale.** The layout that renders the bar does not know the
 * page, and reading the path would make every document per-request, so the links built here are
 * the locale homes. Each route renders `LanguageAlternates` with the per-locale paths its hreflang
 * cluster already uses, and the island swaps them in from the DOM (AC-49).
 */
import { createTranslator, useTranslations } from "next-intl";

import { type PopupCandidate } from "../hints.ts";
import { loadMessages } from "../messages.ts";
import {
  type PageType,
  languageOffer,
  localePath,
  shownLocales,
} from "../routing.ts";

import { LanguagePopupLoader } from "./LanguagePopupLoader.tsx";
import { languagePopupCopy } from "./languagePopupCopy.ts";

export interface LanguagePopupProps {
  /** The locale of the page, from the URL segment and nothing else. */
  locale: string;
  /** The page the links go to, in each locale's own path segments. Defaults to the home. */
  pageType?: PageType;
}

/**
 * The registry projection that crosses into the browser: the shown locales only (spec 003 §14
 * A-founder-2026-10-14c clause 2), so the browser hint can only ever match a locale that is
 * offered, and a `de` or `pl` preference matches nothing while those locales are hidden.
 */
export function popupCandidates(
  pageType: PageType = "home",
): readonly PopupCandidate[] {
  return shownLocales().map((locale) => ({
    code: locale.code,
    bcp47: locale.bcp47,
    hreflangAliases: locale.hreflangAliases,
    nativeName: locale.nativeName,
    href: localePath(locale.code, pageType),
  }));
}

/** `languagePopup.leadIn` in `locale`'s own catalogue (its fallback chain included). */
export function barLeadIn(locale: string): string {
  return createTranslator({
    locale,
    messages: loadMessages(locale, ["languagePopup"]),
    namespace: "languagePopup",
  })("leadIn");
}

export function LanguagePopup({
  locale,
  pageType = "home",
}: LanguagePopupProps) {
  // Spec 003 §14 A-founder-2026-10-19d clause 1 (i): where no other language can be offered, the
  // server half renders nothing (no loader, so the island's chunk is never requested) and the
  // layout serves no `data-fo-locale-gate` (`src/app/[locale]/layout.tsx`).
  const offer = languageOffer(locale);
  if (offer.length === 0) return null;
  return <BarServerHalf locale={locale} offer={offer} pageType={pageType} />;
}

function BarServerHalf({
  locale,
  pageType,
  offer,
}: Required<LanguagePopupProps> & { offer: readonly string[] }) {
  const popup = useTranslations("languagePopup");
  const a11y = useTranslations("a11y");
  return (
    <LanguagePopupLoader
      candidates={popupCandidates(pageType)}
      copy={languagePopupCopy(
        {
          close: () => popup("close"),
          label: () => a11y("localeChooser"),
          leadIn: barLeadIn,
        },
        offer,
      )}
      locale={locale}
      offer={offer}
    />
  );
}
