import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { documentFallbackLocale } from "@/modules/i18n";
// Deep import rather than the `@/modules/ui` barrel: the barrel re-exports the module's client
// islands and a route that reaches them downloads them. The 404 renders no island either.
import { fontVariables } from "@/modules/ui/fonts";

import { notFoundLetter } from "./not-found-letter";

import "./globals.css";

/**
 * The 404 document (spec 003 §5.3, AC-8; TASK-034, its `<title>` TASK-035).
 *
 * Every 404 in the application renders here: an unknown first segment (`/fr`, `/xx`, `/EN`,
 * `/nope`), which the `[locale]` segment refuses at the routing layer via `dynamicParams = false`,
 * and any unmatched path below a real locale (`/en/does-not-exist`). Status 404, never a 3xx and
 * never a fabricated locale page (ADR-0006, spec 001 T-16 keeps asserting the code).
 *
 * Its language is the **x-default locale from the registry** (`plan/02` §3: `x-default` → `/en`),
 * which is what AC-8 asks for on an unknown locale and what makes an English `lang` attribute plus
 * English copy true for `/en/does-not-exist`. It renders its own document because the app-root
 * layout renders none (see `layout.tsx`), and it only *is* the effective document because of that:
 * measured on Next 16.3.4, a 404 under two root layouts reaches this file but the framework wraps
 * it in a bare `<html>` with no `lang`, so the outer document would carry no language.
 *
 * A page under a real locale that calls `notFound()` (`/en/kwiaty-dla-firm`) is answered by the
 * locale boundary `[locale]/not-found.tsx` instead (TASK-599): the same letter, in the URL's
 * language, inside the locale layout. Both render `./not-found-letter.tsx`.
 */
/**
 * The 404's own localised `<title>` (AC-25, WCAG 2.4.2; TASK-035). `not-found.tsx` is a Server
 * Component, so it can export metadata like any page, and it must: it renders the document itself,
 * has no page above it to inherit a title from, and `/nope` and `/en/does-not-exist` are two of
 * the URLs axe now audits with no exception list.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = documentFallbackLocale();
  const t = await getTranslations({ locale: locale.code, namespace: "meta" });

  return { title: t("notFound.title"), description: t("notFound.description") };
}

export default async function NotFound() {
  const locale = documentFallbackLocale();

  return (
    <html lang={locale.bcp47} dir={locale.dir} className={fontVariables}>
      <body className="min-h-dvh">
        {await notFoundLetter(locale.code, true)}
      </body>
    </html>
  );
}
