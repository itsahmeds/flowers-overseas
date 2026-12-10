/**
 * The server-side projection the language bar island renders (spec 003 §14 A-founder-2026-10-19d
 * clause 4; spec 004 §14 A23 clause 6; TASK-636).
 *
 * Every string the island can show is resolved here, on the server, once per document, so the
 * browser receives text and never the catalogue or a formatter (spec 004 §13 Q13 option (b)).
 * Pure: the same translators give the same object, which is what lets
 * `tests/unit/i18n-language-popup.test.tsx` assert the shipped copy without a browser.
 */
import type { LanguagePopupCopy } from "./languagePopupTypes.ts";

export interface LanguagePopupTranslators {
  /** `languagePopup.close` in the page's locale. */
  readonly close: () => string;
  /** `a11y.localeChooser` in the page's locale. */
  readonly label: () => string;
  /** `languagePopup.leadIn` in the named locale's own catalogue. */
  readonly leadIn: (locale: string) => string;
}

export function languagePopupCopy(
  { close, label, leadIn }: LanguagePopupTranslators,
  offer: readonly string[],
): LanguagePopupCopy {
  return {
    label: label(),
    close: close(),
    leadIns: Object.fromEntries(offer.map((code) => [code, leadIn(code)])),
  };
}
