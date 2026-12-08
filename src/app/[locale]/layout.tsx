// First, before any module that reaches `next/font` (TASK-411): the stylesheet the first paint
// waits for is then the document's first `<link rel="stylesheet">`, ahead of the 1.2 KB font-face
// sheet, so it is requested first and takes the document's already-open connection.
import "../globals.css";

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { isLocaleCode } from "@/config/locales";
import { ACCOUNT_LINK_ID } from "@/config/site-links";
import { setLocaleTag } from "@/lib/sentry";
import {
  AnalyticsScripts,
  consentPrompt,
  consentSources,
} from "@/modules/analytics";
import { blogIndexExists, missingInfoPageLinkIds } from "@/modules/content";
import { SavedOfferNote } from "@/modules/referrals/ui/SavedOfferNote";
import { FooterFaceRelease } from "@/modules/ui/deferred/FooterFaceRelease";
import { footerFaceDocumentAttributes } from "@/modules/ui/deferred/footerFace";
import { missingReviewLinkIds } from "@/modules/reviews/display";
import {
  LanguagePopup,
  languageOffer,
  localeGateDocumentAttributes,
  documentFallbackLocale,
  routableLocale,
  routableLocaleCodes,
} from "@/modules/i18n";
import { occasionsIndexHref } from "@/modules/catalog";
import {
  AfterPaint,
  ConsentBanner,
  fontVariables,
  footerView,
  SiteFooter,
  SkipLink,
} from "@/modules/ui";

import { accountLinkShown } from "./account-flag";

/**
 * The document layout for every localised URL (spec 003 §2, §5.3, §5.4, AC-6, AC-8, AC-9;
 * TASK-034; the central `dynamicParams` gate and the metadata default are TASK-035). It renders
 * `<html>`/`<body>` itself, because the app-root layout renders no document
 * — see `src/app/layout.tsx` for why.
 *
 * `<html lang dir>` come from the resolved locale's `bcp47` and `dir` in the registry — the
 * hard-coded English `lang` attribute of spec 001 §7 is gone from the repository (AC-6), and WCAG 3.1.1 Language
 * of Page is satisfied per locale (§8).
 *
 * The locale is read from the URL segment and from nothing else: no `Accept-Language`, no cookie,
 * no geo header, so `/en` is byte-identical for every client and no response carries `Vary`
 * (AC-9, ADR-0006). `setRequestLocale()` is what publishes it to next-intl — deliberately instead
 * of next-intl's middleware, which would redirect `/` and set its own cookie (§2 "No redirects,
 * ever", AC-10), and instead of `headers()`, which would opt every localised page out of static
 * rendering.
 *
 * An unknown, mis-cased or non-launch segment (`/fr`, `/xx`, `/EN`, `/nope`) is **not** resolved
 * to a guessed locale: `dynamicParams = false` **here, on the segment** refuses it at the routing
 * layer and the 404 document of `src/app/not-found.tsx` answers in the x-default locale (AC-8).
 * This layout still resolves such a segment to the x-default locale rather than throwing, so a
 * mis-routed request can never produce a document with no language at all.
 *
 * TASK-035 moved that export up from the page (the carry-forward from `/review 15`): a segment
 * config option set on a layout governs the whole subtree, so the gate is now in **one** place and
 * a page added at `/de/about` by spec 004 cannot forget it and fabricate `/fr/about` as a
 * duplicate of the English URL (§6, recorded in `docs/architecture.md` §2). Making the layout call
 * `notFound()` instead was rejected for the reason TASK-034 measured: a `notFound()` from a
 * matching route renders inside the framework's `<html id="__next_error__">` with no `lang`, which
 * breaks AC-8 and WCAG 3.1.1, whereas the routing-layer refusal reaches `not-found.tsx` as a real
 * x-default document.
 *
 * `robots: noindex,nofollow` stays on every localised document until spec 007 lifts it by rule
 * (§6 "Indexability", ADR-0007).
 */
export const dynamicParams = false;

export function generateStaticParams(): { locale: string }[] {
  // The launch locales, plus the pseudo-locales when `ENABLE_PSEUDO_LOCALES` is on (TASK-042).
  // §5.4's "never a pseudo-locale" is about what this list contains in *production*, where the env
  // schema refuses the flag (§8, AC-29): `routableLocaleCodes()` there is exactly
  // `launchLocaleCodes()`, and on a preview it adds `/en-XA` and `/ar-XB` so the visual and a11y
  // suites have real documents to screenshot. `dynamicParams = false` still refuses every code
  // outside this list, so `/fr`, `/xx` and `/EN` 404 unchanged (AC-8).
  return routableLocaleCodes().map((locale) => ({ locale }));
}

interface LocaleParams {
  params: Promise<{ locale: string }>;
}

/**
 * The segment's metadata **default**: the `noindex,nofollow` of §6, plus a title and description
 * so that every document under `[locale]` has a non-empty localised title even when no page
 * metadata resolves —
 * the 500 boundary is the case that matters, since `error.tsx` is a Client Component and cannot
 * export metadata (AC-25, WCAG 2.4.2). Each page overrides both halves with its own pair; the
 * locale home does so in `page.tsx` (§7's per-route `meta.*` title/description).
 */
export async function generateMetadata({
  params,
}: LocaleParams): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = routableLocale(requested) ?? documentFallbackLocale();
  const t = await getTranslations({ locale: locale.code, namespace: "meta" });
  return {
    robots: "noindex,nofollow",
    title: t("error.title"),
    // The pair, not just the title: a document that reaches this default is the 500 boundary, and
    // a `<meta name="description">` is part of the document even when it is `noindex` (a shared
    // link preview renders it). `meta.error.description` had no consumer before TASK-040, which
    // `pnpm i18n:check`'s unused-key rule is what surfaced (`/review 16`).
    description: t("error.description"),
  };
}

export default async function LocaleLayout({
  children,
  header,
  switcher,
  params,
}: LocaleParams & {
  children: ReactNode;
  header?: ReactNode;
  switcher?: ReactNode;
}) {
  const { locale: requested } = await params;
  const locale = routableLocale(requested) ?? documentFallbackLocale();
  setRequestLocale(locale.code);
  // Non-PII: a language code from the path, nothing else (spec 003 §11).
  setLocaleTag(locale.code);

  const t = await getTranslations({ locale: locale.code, namespace: "a11y" });
  // The one decision about consent, read once per document (spec 004 §14 A-founder-2026-10-19d
  // clause 1; TASK-279): the GA4 tag's id and whether the consent banner asks both come from this
  // result, so the tag can never load without the question about it, nor the question appear with
  // nothing to ask about. Today `active` is empty and the id is `undefined`.
  const consent = consentSources(process.env);

  return (
    // `fontVariables`: the two self-hosted families and their preload links (spec 004 AC-4).
    // `localeGateDocumentAttributes()`: the language popup's gate, pending from the first byte, so
    // the consent sheet waits for the popup whichever chunk arrives first (spec 003 §14 A16) —
    // served only where the popup can open at all, i.e. where `languageOffer()` is not empty (spec
    // 003 §14 A-founder-2026-10-19d clause 1; TASK-280). On today's registry no page offers another
    // language, so no document carries it and nothing waits on a popup that cannot open. Decided
    // from the registry: the same value for every visitor, and the document stays one cache entry.
    <html
      lang={locale.bcp47}
      dir={locale.dir}
      className={fontVariables}
      // The footer sign-off's italic waits for hydration (TASK-429; `footerFace.ts`).
      {...footerFaceDocumentAttributes()}
      {...(languageOffer(locale.code).length > 0
        ? localeGateDocumentAttributes()
        : {})}
    >
      <head>
        {/* The only inline script in the application and the first thing in the document: the
            Consent Mode v2 **default-denied** block, plus the GA4 tag when — and only when —
            `consentSources()` reads a GA4 id (spec 004 §2, AC-18, AC-21; TASK-050, TASK-279). Its
            `'sha256-'` hash is in the CSP `script-src` of every environment, computed in
            `next.config.ts` from the same constant, which is why editing the script without the
            policy is not a reachable state (ADR-0016). Nothing here varies by visitor, so the
            document stays one cache entry with no `Vary` and no `Set-Cookie`: the banner that
            *reads* the decision is a client island (TASK-051). */}
        <AnalyticsScripts measurementId={consent.ga4MeasurementId} />
      </head>
      <body className="min-h-dvh">
        {/* No `NextIntlClientProvider`, and that is the point of TASK-085 (spec 004 §13 Q13
            option (b), §14 A1 addendum). The provider plus its `localeDocument` message payload
            measured 10 705 B Brotli in the initial script set of every locale document — 8% of
            the 131 072 B budget — to translate two Client Components: the language island and
            the 500 boundary. Both now take their strings as data (`languagePopupCopy()` and
            `error-copy.data.ts`), so every string in this document is resolved on the server and
            no message catalogue, formatter or provider crosses into the browser. `useTranslations`
            is server-only from here on; `tests/unit/client-message-graph.test.ts` fails the build
            if a `"use client"` module reaches one again.

            The time zone the provider used to carry is unchanged and unneeded: it is set once, in
            `src/modules/i18n/request.ts`, and every rendered time carries its own IANA zone
            (`formatTimeInZone`) — a relay has no single local zone. With no client formatter there
            is no second environment to disagree with the server's. */}
        {/* The skip link is the first focusable element of every document (WCAG 2.4.1). Spec
            003 shipped it as a bare `<a>`; spec 004 gives it the **visible focused state** §2
            asks for through the `SkipLink` primitive — off-screen until focused, then a paper
            card with the focus ring above every other layer. Same target, same message key. */}
        <SkipLink>{t("skipToContent")}</SkipLink>
        {/* `header` is the `@header` parallel-route slot: the commerce header of spec 004 §13's
            resolution note (TASK-048), one Server Component with no client JavaScript, **as the
            route draws it** (spec 043 §5.3 A; TASK-288). On a page in a destination's context its
            shop items link to that destination's own pages; everywhere else they link where they
            always have. The route decides, so the document stays static and no path is read; the
            slot also decides the notice bar's price claim (absent on the locale home, founder
            2026-10-04; TASK-176) and the header's language links (TASK-233), which the `@notice`
            slot and this layout used to hand in. See `./route-header.tsx`. */}
        {/* `switcher` is the `@switcher` slot: the language links to this page in each locale
            that has it, and to the locale home elsewhere (spec 003 §2 L79; TASK-233). The footer
            language row draws it; the header's slot draws its own copy of the same links. */}
        {header}
        {children}
        {/* The colophon of spec 004 §5.3, on every localised document (AC-9): a Server
            Component with zero client JavaScript, whose links, company identity and payment
            line all come from the Phase-0 registries (TASK-049).

            The one fact the registries cannot supply is **whether a published page exists in
            this locale** (spec 008 AC-20; TASK-113): `/en/occasions` is a page and
            `/de/anlaesse` is a 404, because the index exists only where an occasion hub does.
            `src/modules/ui` may not read the catalogue — the dependency runs catalog → ui — so
            this layout, the one place both are already in scope, composes the two and the
            colophon renders that label as text where the page is missing (spec 004 AC-14). Same
            shape as the corridor route's shop entry, for the same reason. */}
        <SiteFooter
          locale={locale.code}
          switcher={switcher}
          view={footerView(locale.code, {
            unavailable: [
              ...((await occasionsIndexHref(locale.code)) === undefined
                ? ["occasions"]
                : []),
              // Spec 041's info pages that do not exist here (TASK-182): no content file in this
              // locale, or the company is not registered yet (imprint, terms, privacy).
              ...missingInfoPageLinkIds(locale.code),
              // Spec 022a §5.3 "Footer" (TASK-373): "Reviews" while a review is published,
              // "Review policy" once `reviews.invite` is on or a review is published. Where there
              // is no database (a laptop, CI's seed, the clean build) both are absent.
              ...(await missingReviewLinkIds()),
              // Spec 044's blog index (TASK-322): no post in this locale, no Blog link.
              ...((await blogIndexExists(locale.code)) ? [] : ["blog"]),
              // Spec 018 AC-34 (TASK-555): "Your account" only while the account is on here.
              ...(isLocaleCode(locale.code) &&
              (await accountLinkShown(locale.code))
                ? []
                : [ACCOUNT_LINK_ID]),
            ],
          })}
        />
        {/* Out of flow and above everything: the consent sheet (AC-17, AC-19, AC-20). It asks
            only while a consent source is active (`prompt`, spec 004 §14 A-founder-2026-10-19d);
            with none, nothing mounts and its chunk is not requested until "Cookie settings" is
            activated, which opens the settings panel (TASK-279). A
            Server Component resolves the copy and projects the cookie register, and a client
            loader imports the island after hydration (`ssr: false`), so this document's HTML is
            identical for every visitor, carries no `Vary` and sets no cookie — the decision is
            read from and written to `document.cookie` in the browser, only on a press. It waits
            for the language popup: the popup is asked first and the two are never on screen
            together (spec 003 §14 A14 as amended by A16; `localeGate.ts`). */}
        <ConsentBanner prompt={consentPrompt(consent)} />
        {/* Releases the footer sign-off's face after hydration (TASK-429): with the attribute on
            `<html>` above, the 17.8 KB italic is no longer fetched before the first paint of a
            page whose only italic is the sign-off. Renders nothing. */}
        <FooterFaceRelease />
        {/* Last in the document: the language popup, the site's only language chooser (spec 003
            §14 A14 as amended by A16). A Server Component projects the registry and the resolved
            copy and hands both to a client loader, which imports the island after hydration
            (`ssr: false`), so this document's HTML is identical for every visitor, carries no
            `Vary` and sets no cookie (AC-9, AC-12). The island opens a modal `<dialog>` only
            while the browser holds no valid `fo_locale`. Its loader waits for the LCP paint (spec
            004 §14 A-founder-2026-10-15b; TASK-244): `AfterPaint` renders it after the paint, on
            idle or at the first interaction, and the consent sheet keeps waiting on the gate. */}
        <AfterPaint island="language-popup" on="paint">
          <LanguagePopup locale={locale.code} pageLang={locale.bcp47} />
        </AfterPaint>
        {/* Spec 050 §5.4 (TASK-486): the saved-offer note, after the paint, the same props for
            every visitor; the island reads `fo_ref_n` in the browser, so the HTML never varies. */}
        <AfterPaint island="saved-offer-note" on="paint">
          <SavedOfferNote />
        </AfterPaint>
      </body>
    </html>
  );
}
