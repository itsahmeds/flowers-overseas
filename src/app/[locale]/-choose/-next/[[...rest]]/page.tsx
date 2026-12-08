/**
 * `/{locale}/{chooseSegment}/{next}`: the country chooser page (spec 004 §14 A-founder-2026-10-24a
 * item 3, AC-77, AC-78; TASK-385). Served here through `src/proxy.ts`'s rewrite
 * (`src/lib/chooser-routes.ts`); its form posts (GET) to the choice route, which answers the `303`
 * and sends a no match, a country not live yet or a product not sold there back here in `to`.
 *
 * Rendered per request, never cached: it reads the form's `to` (to show a no match) and the
 * remembered `fo_dest` (to lead with "Continue to {country}"), and it never forwards on its own.
 * For `next=search` it also reads the search words `q` (the header's country-less search form
 * sends them here; spec 045 §2.1, §2.4 item 3; TASK-404) and carries them in its form as a hidden
 * field, so the choice lands on the results page with them; never in a link, never logged.
 * `noindex, nofollow` in its metadata and in its `X-Robots-Tag`, disallowed in `robots.txt`, in no
 * sitemap, no canonical and no hreflang. It sets no cookie and reads no IP, geo or language header.
 * A product the chosen country does not sell renders the not-available state (200, `noindex`;
 * TASK-392) with the closest core products there and, with the carried `from`, the back link.
 *
 * A registry country outside the shop set renders the not-live page (AC-85) with the waitlist
 * (AC-86; TASK-395): the form posts to `/api/waitlist/{locale}/join/{next}`, drawn only while the
 * privacy notice is published, and the form's or a link's outcome comes back as `waitlist={state}`.
 *
 * @purpose The country chooser page (noindex, uncached)
 * @spec 004
 */
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { PICKER_CHIPS } from "@/config/commerce";
import { DEST_COOKIE_NAME } from "@/config/cookies";
import { isLocaleCode } from "@/config/locales";
import { SEARCH_PARAM } from "@/config/search";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  CHOOSER_FROM_KEY,
  ChooserPage,
  ChooserQuerySchema,
  ChooserSearchParamsSchema,
  chooserPageState,
  chooserPageView,
  chooserFrom,
  decideChooser,
  WaitlistStateSchema,
} from "@/modules/catalog";
import { infoPageExists, infoPagePath } from "@/modules/content";
import { routableLocale } from "@/modules/i18n";

/** Per request: the page reads `to` and `fo_dest`, so no response of it is ever stored. */
export const dynamic = "force-dynamic";

/**
 * `next` is any path (item 3's shapes, and anything else, which falls back to the shop root), so no
 * list of it is prebuilt: the `[locale]` layout's `dynamicParams = false` would answer every one
 * 404. The locale keeps its gate here, in `chooserLocale()` (the `boom` route's check).
 */
export const dynamicParams = true;

interface ChooserParams {
  params: Promise<{ locale: string; rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The locale, or a 404 for a code outside the routable set (the `boom` route's check). */
function chooserLocale(requested: string) {
  const locale = routableLocale(requested);
  if (locale === undefined || !isLocaleCode(locale.code)) notFound();
  return locale.code;
}

export async function generateMetadata({
  params,
}: ChooserParams): Promise<Metadata> {
  const locale = chooserLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    title: t("picker.label"),
    description: null,
    robots: { index: false, follow: false },
  };
}

export default async function ChooserRoute({
  params,
  searchParams,
}: ChooserParams): Promise<ReactElement> {
  const { locale: requested, rest = [] } = await params;
  const locale = chooserLocale(requested);
  setRequestLocale(locale);
  const query = SearchParamsSchema.parse(await searchParams);
  const to = ChooserSearchParamsSchema.parse(query);
  const decision = await decideChooser(locale, rest, to);
  // The search words, for `next=search` only, cleaned as the choice route cleans them.
  const typed = query[SEARCH_PARAM.q];
  const words =
    decision.next.kind === "search"
      ? ChooserQuerySchema.parse(
          new URLSearchParams(
            typeof typed === "string"
              ? { [SEARCH_PARAM.q]: typed }
              : Array.isArray(typed) && typed[0] !== undefined
                ? { [SEARCH_PARAM.q]: typed[0] }
                : {},
          ),
        )
      : undefined;
  // The choice route sends a choice it cannot land back here with `to`; the page shows that
  // state and never answers a choice itself (no redirect, no cookie from here).
  // The country the visitor came from (the product page's "change destination"), carried in the
  // form and read by the not-available state's back link and matches (TASK-392).
  const from = chooserFrom(query[CHOOSER_FROM_KEY]);
  const state = chooserPageState(decision);
  const view = await chooserPageView(
    locale,
    decision.next,
    state.kind === "notLive"
      ? { ...state, waitlist: WaitlistStateSchema.parse(query) }
      : state,
    {
      remembered: (await cookies()).get(DEST_COOKIE_NAME)?.value,
      chips: PICKER_CHIPS,
      from,
    },
  );
  return (
    <ChooserPage
      carry={[
        ...(words === undefined
          ? []
          : [{ name: SEARCH_PARAM.q, value: words }]),
        ...(from === undefined
          ? []
          : [{ name: CHOOSER_FROM_KEY, value: from.toLowerCase() }]),
      ]}
      view={view}
      privacyHref={
        infoPageExists("privacy", locale)
          ? infoPagePath("privacy", locale)
          : undefined
      }
    />
  );
}
