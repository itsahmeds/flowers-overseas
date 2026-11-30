/**
 * When monthly flowers may be sold (spec 049 §2 "Mode", §7, §12; AC-1, AC-8; TASK-482).
 *
 *  - `planReadiness(...)`: the plan's own conjunction on top of spec 010's `legalReadiness()`:
 *    the `terms` and `cancellation` documents of the buyer's regime list `subscription` in their
 *    `covers[]`, every `checkout.legal.plan.*` key is reviewed in the buyer's locale, and the
 *    flag is on. Each source is injectable so a fixture can make each term false in turn.
 *  - `planCheckoutMode(orderMode, ready)`: a subscription draft is never `demo` (`closed`
 *    instead), and `live` only with `planReadiness()`.
 *
 * Phase 0's sources answer `false` for the two legal terms: no legal document lists `covers[]`
 * yet and no `checkout.legal.plan.*` key exists, so a live plan checkout is unreachable until the
 * lawyer's plan sections land (spec 049 §12).
 */
import type { LocaleCode } from "@/config/locales";
import { planOpen } from "@/lib/plan-open";
import {
  type CheckoutMode,
  type LegalDocumentKind,
  type LegalRegime,
  legalRegimeFor,
} from "@/modules/checkout";

/** Where each `planReadiness()` term is answered. */
export interface PlanReadinessSources {
  /** Spec 041: the document's `covers[]` lists `subscription` in this regime. */
  readonly coversSubscription: (
    kind: LegalDocumentKind,
    regime: LegalRegime,
  ) => boolean;
  /** Every `checkout.legal.plan.*` key is reviewed in this locale. */
  readonly planLegalKeysReviewed: (locale: LocaleCode) => boolean;
  /** The destination's `subscriptions.open` flag. */
  readonly flagOn: (countryIso: string) => Promise<boolean>;
}

export const PHASE_0_PLAN_SOURCES: PlanReadinessSources = Object.freeze({
  coversSubscription: () => false,
  planLegalKeysReviewed: () => false,
  flagOn: (countryIso: string) => planOpen(countryIso),
});

/** The four named terms, in §2's order. */
export const planReadinessTerms = [
  "termsCover",
  "cancellationCovers",
  "planLegalKeysReviewed",
  "flagOn",
] as const;
export type PlanReadinessTerm = (typeof planReadinessTerms)[number];

/** Each term's verdict, by name. */
export async function planReadinessReport(
  locale: LocaleCode,
  buyerCountry: string,
  countryIso: string,
  sources: PlanReadinessSources = PHASE_0_PLAN_SOURCES,
): Promise<Readonly<Record<PlanReadinessTerm, boolean>>> {
  const regime = legalRegimeFor(buyerCountry);
  return {
    termsCover: sources.coversSubscription("terms", regime),
    cancellationCovers: sources.coversSubscription("cancellation", regime),
    planLegalKeysReviewed: sources.planLegalKeysReviewed(locale),
    flagOn: await sources.flagOn(countryIso),
  };
}

/** True only when every term holds (spec 049 §2 "Mode"). */
export async function planReadiness(
  locale: LocaleCode,
  buyerCountry: string,
  countryIso: string,
  sources: PlanReadinessSources = PHASE_0_PLAN_SOURCES,
): Promise<boolean> {
  const report = await planReadinessReport(
    locale,
    buyerCountry,
    countryIso,
    sources,
  );
  return planReadinessTerms.every((term) => report[term]);
}

/** A subscription draft's mode from the order checkout's (AC-8). */
export function planCheckoutMode(
  orderMode: CheckoutMode,
  planReady: boolean,
): CheckoutMode {
  if (orderMode === "demo") return "closed";
  if (orderMode === "live" && !planReady) return "closed";
  return orderMode;
}
