/**
 * The language bar's strings, as they cross into the browser (spec 003 §14 A-founder-2026-10-19d
 * clause 4; `docs/design/wireframes/language-bar-{desktop,mobile}.dc.html`; TASK-636).
 *
 * Types only: no runtime import, no value, nothing to bundle. The island imports no translator,
 * for the reason TASK-085 removed `NextIntlClientProvider` from every locale document (spec 004
 * §13 Q13 option (b)): the Server Component resolves each string and hands the island plain text,
 * exactly as `consentTypes.ts` does for the consent sheet.
 */
export interface LanguagePopupCopy {
  /** `a11y.localeChooser`, in the page's language: the bar's region name. */
  readonly label: string;
  /** `languagePopup.close`, in the page's language: the close control's accessible name. */
  readonly close: string;
  /**
   * `languagePopup.leadIn` for each code the page can offer, **in that locale's own language**:
   * the bar speaks to a visitor whose browser asks for the offered language, so the few words
   * before its native name are in that language too, marked with its `lang` (WCAG 3.1.2).
   */
  readonly leadIns: Readonly<Record<string, string>>;
}
