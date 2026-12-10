"use client";

/**
 * The language bar (spec 003 §14 A-founder-2026-10-19d clause 4, the slim one-line form that
 * replaces the modal popup; `docs/design/wireframes/language-bar-{desktop,mobile}.dc.html`;
 * TASK-636). The file keeps the popup's name, as its loader and server half do.
 *
 * It opens after hydration only under clause 1: the page can offer another language (the server
 * decided, `offer`), the browser holds no valid `fo_locale`, and `navigator.languages` asks for an
 * offered locale. It then offers that **one** locale: a lead-in in that locale's own language, its
 * native name as a real `<a>` to the same page there, and a close control.
 *
 * ADR-0006 in its positive form:
 *
 *  - **The hint only offers.** `decideLanguagePopup()` reads `navigator.languages` and nothing
 *    else: no IP, no country header, no request. Nothing navigates by itself.
 *  - **Choosing follows a link.** No `location.assign`: the cookie is written in the click handler
 *    and the browser follows the `<a href>` itself.
 *  - **Closing remembers.** The close control and `Esc` write `fo_locale` for the page's locale
 *    (§13 Q4: closing is an explicit act), and the bar never opens again.
 *
 * Not modal: no `<dialog>`, no scrim, no focus trap, and focus is not moved into it. It lies over
 * the top 48 px of the page (`position: fixed`), so showing it moves nothing (CLS 0), and the page
 * under it stays scrollable and operable. No animation (motion 10 is a dialog's). Every inline
 * property is logical, so `/ar-XB` mirrors it.
 */
import {
  type MouseEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  type PopupCandidate,
  type PopupDecision,
  decideLanguagePopup,
  serialiseLocaleCookie,
} from "../hints.ts";

import type { LanguagePopupCopy } from "./languagePopupTypes.ts";
import { syncLocaleGate } from "./localeGate.ts";

export interface LanguagePopupIslandProps {
  /** The locale of the URL being viewed, from the path segment and nothing else. */
  locale: string;
  /** The shown locales in registry order, projected and linked by the Server Component parent. */
  candidates: readonly PopupCandidate[];
  /** `languageOffer(locale)`: the codes this page can offer (spec 003 §14 A-founder-2026-10-19d). */
  offer: readonly string[];
  /** Every string this island renders, resolved on the server. */
  copy: LanguagePopupCopy;
}

/**
 * The one write in the module. `location.protocol` is the browser's own answer to "am I in
 * development": `http://localhost` gets no `Secure` (the browser would drop the cookie), every
 * deployed origin is https and gets it (§13 Q4). A code outside the shown set (a pseudo-locale
 * preview page) is not storable, so closing there remembers nothing.
 */
function writeLocaleCookie(
  locale: string,
  candidates: readonly PopupCandidate[],
): void {
  if (!candidates.some((candidate) => candidate.code === locale)) return;
  document.cookie = serialiseLocaleCookie(locale, {
    secure: window.location.protocol === "https:",
  });
}

/**
 * `LanguageAlternates`' attribute, restated rather than imported: that Server Component reads the
 * locale registry, which would bring the registry and its validator into this chunk.
 * `tests/unit/i18n-language-popup.test.tsx` pins the two equal.
 */
export const ALTERNATES_ATTRIBUTE = "data-fo-language-alternates";

/**
 * Each locale's link: the page's own path in that locale where the page rendered one
 * (`LanguageAlternates`), else the locale home the server built. Read from the DOM, so nothing is
 * fetched or sent. A value that is not a string under that locale's own prefix is ignored.
 */
export function linkedCandidates(
  candidates: readonly PopupCandidate[],
  raw: string | null,
): readonly PopupCandidate[] {
  if (raw === null) return candidates;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return candidates;
  }
  if (typeof parsed !== "object" || parsed === null) return candidates;
  const paths = parsed as Record<string, unknown>;
  return candidates.map((candidate) => {
    const path = paths[candidate.code];
    return typeof path === "string" &&
      (path === `/${candidate.code}` || path.startsWith(`/${candidate.code}/`))
      ? { ...candidate, href: path }
      : candidate;
  });
}

/** What a visitor did on the bar. */
export type BarAction =
  | { readonly kind: "close" }
  | { readonly kind: "choose"; readonly elsewhere: boolean };

/** What the island does about it: which `fo_locale` to write, and whether the bar stays. */
export interface BarOutcome {
  readonly cookie: string;
  readonly open: boolean;
}

/**
 * The bar's two paths, pure (`tests/unit/i18n-language-popup.test.tsx` walks them). Closing (the
 * control or `Esc`) remembers the page's locale and hides the bar. Choosing remembers the offered
 * locale and leaves the navigation to the link; the bar hides only when the browser will not
 * follow the link in this tab (a new tab or window), so it does not stay asking a question the
 * visitor answered.
 */
export function barOutcome(
  action: BarAction,
  pageLocale: string,
  offered: string,
): BarOutcome {
  if (action.kind === "close") return { cookie: pageLocale, open: false };
  return { cookie: offered, open: !action.elsewhere };
}

/** A click the browser will not follow in this tab. */
function opensElsewhere(event: MouseEvent): boolean {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

/** The decision, read once on mount, failing closed: a page with no bar beats an error. */
function readDecision(
  locale: string,
  candidates: readonly PopupCandidate[],
  offer: readonly string[],
): PopupDecision {
  try {
    return decideLanguagePopup({
      urlLocale: locale,
      languages: window.navigator.languages,
      cookie: document.cookie,
      candidates,
      offer,
    });
  } catch {
    return { open: false, reason: "error" };
  }
}

/** The page's links per locale, read once on mount from `LanguageAlternates`. */
function readLinks(
  candidates: readonly PopupCandidate[],
): readonly PopupCandidate[] {
  try {
    return linkedCandidates(
      candidates,
      document
        .querySelector(`[${ALTERNATES_ATTRIBUTE}]`)
        ?.getAttribute(ALTERNATES_ATTRIBUTE) ?? null,
    );
  } catch {
    return candidates;
  }
}

export function LanguagePopupIsland({
  locale,
  candidates,
  offer,
  copy,
}: LanguagePopupIslandProps) {
  // The decision is the **initial** state, read on mount: the loader's import runs only in the
  // browser, so there is no server pass to disagree with.
  const [decision] = useState(() => readDecision(locale, candidates, offer));
  const [linked] = useState(() => readLinks(candidates));
  const offered = decision.open
    ? linked.find((candidate) => candidate.code === decision.hint)
    : undefined;
  const [open, setOpen] = useState(offered !== undefined);

  useEffect(() => {
    syncLocaleGate(open);
  }, [open]);

  const act = useCallback(
    (action: BarAction) => {
      if (offered === undefined) return;
      const outcome = barOutcome(action, locale, offered.code);
      writeLocaleCookie(outcome.cookie, candidates);
      setOpen(outcome.open);
    },
    [offered, locale, candidates],
  );

  // `Esc` closes the bar from anywhere on the page: the bar is not modal, so focus is rarely in it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") act({ kind: "close" });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, act]);

  if (!open || offered === undefined) return null;
  return (
    <LanguageBar
      copy={copy}
      offered={offered}
      onChoose={(event) => {
        act({ kind: "choose", elsewhere: opensElsewhere(event) });
      }}
      onClose={() => {
        act({ kind: "close" });
      }}
    />
  );
}

/*
 * The artboards' `.lb` rules as utilities (`language-bar-{desktop,mobile}.dc.html`). Mobile first:
 * 16 px before the lead-in and 2 px after the close, 10 px between the three; from `md` the page
 * gutter, 8 px and 16 px. 48 px tall on card white with the rule and `--shadow-md` under it.
 */
const BAR =
  "layer-banner fixed top-0 start-0 end-0 m-0 box-border flex h-[48px] items-center gap-[10px] border-0 border-b border-solid border-rule bg-card ps-[16px] pe-[2px] text-sm text-ink shadow-md md:gap-[16px] md:ps-(--gutter) md:pe-[8px]";
const LEAD = "min-w-0 truncate";
const LINK =
  "text-link inline-flex min-h-[44px] shrink-0 items-center font-bold underline decoration-[1.5px] underline-offset-[3px]";
const CLOSE =
  "text-ink ms-auto grid size-[44px] shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 focus-visible:-outline-offset-4";

interface LanguageBarProps {
  copy: LanguagePopupCopy;
  /** The one locale the bar offers: the browser's match, linked to the same page there. */
  offered: PopupCandidate;
  onChoose: (event: MouseEvent<HTMLAnchorElement>) => void;
  onClose: () => void;
}

/**
 * The markup, split out so it renders without a browser (`tests/unit/i18n-language-popup.test.tsx`):
 * no effect, no storage, no `document`. Every string arrives as a prop. The lead-in and the name
 * are in the offered locale's language and say so with `lang`; the region name and the close
 * control's name are in the page's (WCAG 3.1.2).
 */
export function LanguageBar({
  copy,
  offered,
  onChoose,
  onClose,
}: LanguageBarProps): ReactElement {
  return (
    <section aria-label={copy.label} className={BAR} data-fo-language-popup="">
      <span className={LEAD} lang={offered.bcp47}>
        {copy.leadIns[offered.code]}
      </span>
      <a
        className={LINK}
        data-fo-language-option={offered.code}
        href={offered.href}
        hrefLang={offered.bcp47}
        lang={offered.bcp47}
        onClick={onChoose}
      >
        {offered.nativeName}
      </a>
      <button
        aria-label={copy.close}
        className={CLOSE}
        data-fo-language-popup-close=""
        onClick={onClose}
        type="button"
      >
        {/* No letters, so no key: the accessible name is `languagePopup.close` above. */}
        <svg
          aria-hidden="true"
          fill="none"
          focusable="false"
          height="16"
          viewBox="0 0 16 16"
          width="16"
        >
          <path
            d="M2.34 2.34 13.66 13.66M13.66 2.34 2.34 13.66"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </button>
    </section>
  );
}

export default LanguagePopupIsland;
