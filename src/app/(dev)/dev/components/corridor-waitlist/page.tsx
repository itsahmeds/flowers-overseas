import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { setRequestLocale } from "next-intl/server";

import { countryConfig } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import { devUiEnabled } from "@/lib/env.schema";
import {
  CorridorPage,
  type CorridorView,
  corridorStateKeyFor,
  corridorView,
} from "@/modules/geo";
import { documentFallbackLocale } from "@/modules/i18n";

import { corridorWaitlist } from "../../../../[locale]/corridor-waitlist";

/**
 * `/dev/components/corridor-waitlist`: a **guide-only** guide with its waiting list, for the e2e,
 * visual and axe suites (spec 051 §2.4, AC-16, T-16; TASK-663).
 *
 * No guide-only guide is published yet: the 21 destinations of spec 051 get their guides from the
 * content batches and go public only after the checking pass. So the page the suites need is built
 * here as a fixture: the real `en` Germany guide's prose (content only) dressed as Austria, a
 * registry destination with no pricing record, with Austria's name, "in" form and state key
 * (`corridorStateKeyFor()`: "Waiting list open"), no shop entry (Austria has no shop root), and the
 * **real** waiting-list slot from `corridorWaitlist()`: `notLiveTarget()` and the privacy page, the
 * composition the corridor route uses. Nothing else is mocked, and nothing here is reachable from a
 * customer page.
 *
 * Same gate as the gallery: a 404 unless `ENABLE_DEV_UI=true`, and `noindex`.
 */
export const metadata: Metadata = {
  title: "Country guide, guide-only fixture",
  robots: { index: false, follow: false },
};

/** The fixture's destination: a registry country outside the shop set. */
const GUIDE_ONLY = "AT";

export default async function CorridorWaitlistFixturePage(): Promise<ReactElement> {
  if (!devUiEnabled(process.env)) notFound();
  const locale = documentFallbackLocale().code;
  if (!isLocaleCode(locale)) throw new Error(`${locale} is not a locale`);
  setRequestLocale(locale);
  const guide = corridorView("DE", locale, { from: "2026-09-15" });
  if (guide === undefined) throw new Error(`no ${locale} Germany guide`);
  const country = countryConfig(GUIDE_ONLY);
  const view: CorridorView = {
    ...guide,
    iso2: GUIDE_ONLY,
    nameKey: country.nameKey,
    inKey: country.inKey,
    stateKey: corridorStateKeyFor(GUIDE_ONLY, "guide"),
    liveSlots: {},
    waitlist: await corridorWaitlist(locale, GUIDE_ONLY),
  };
  return <CorridorPage view={view} />;
}
