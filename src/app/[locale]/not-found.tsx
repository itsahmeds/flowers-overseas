import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import { documentFallbackLocale, routableLocale } from "@/modules/i18n";

import { notFoundLetter } from "../not-found-letter";

/**
 * @purpose Locale 404: the 404 letter in the URL's language
 * @spec 003
 *
 * What a page under `[locale]` answers when it calls `notFound()` (TASK-599, sweep finding
 * CRAWL-1): `/en/kwiaty-dla-firm`, `/de/polen/blumen-abo` and every other prerendered locale 404.
 * Without this boundary those reached the root `not-found.tsx` through the framework's error shell,
 * whose HTML body is empty. Here the root 404's letter renders inside the locale layout, so the
 * document keeps the layout's `lang`, `dir`, header, footer and `robots: noindex,nofollow`, and
 * the status stays 404. Unmatched URLs (`/en/does-not-exist`, `/fr`) still reach the root 404.
 *
 * The locale is the one the layout published with `setRequestLocale`; a value that is not
 * routable answers in the x-default locale rather than throwing inside the 404.
 */
function requestLocaleCode(requested: string): string {
  return (routableLocale(requested) ?? documentFallbackLocale()).code;
}

/**
 * The URL locale's 404 title (AC-25, WCAG 2.4.2). Next resolves a 404's metadata from the deepest
 * `not-found` convention, so this replaces the root 404's x-default title on a locale URL.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = requestLocaleCode((await params).locale);
  const t = await getTranslations({ locale, namespace: "meta" });
  return { title: t("notFound.title"), description: t("notFound.description") };
}

export default async function LocaleNotFound(): Promise<ReactElement> {
  return notFoundLetter(requestLocaleCode(await getLocale()), false);
}
