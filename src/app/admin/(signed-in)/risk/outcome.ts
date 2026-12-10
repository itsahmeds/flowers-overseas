/**
 * @purpose The risk desk's decision outcome: the redirect after a decision and the sentence the review page shows (021 AC-20 to AC-22, AC-26; TASK-598)
 * @spec 021
 *
 * A refused decision carries its refusal code (`REVIEW_REFUSAL_CODES`) to the page, which shows
 * one sentence per code (`admin.risk.refusal.*`). A cancel made while no card provider is wired
 * (`adminRefundDeps()` is `null`) reads `cancelled_unsent` or `cancelled_blocked_unsent`: the
 * refund is recorded and goes out once the provider is connected, so the page never says it is on
 * its way. The URL carries the review's uuid and codes only, never personal data.
 */
import { z } from "zod";

import { adminT } from "@/modules/admin";
import {
  REVIEW_REFUSAL_CODES,
  type ReviewDecisionResult,
  type ReviewRefusalCode,
} from "@/modules/risk";

export const RISK_RESULTS = [
  "approved",
  "cancelled",
  "cancelled_unsent",
  "cancelled_blocked",
  "cancelled_blocked_unsent",
  "refunded",
  "already_decided",
  "superseded",
  "refused",
] as const;
export type RiskResult = (typeof RISK_RESULTS)[number];

export const RiskResultSchema = z
  .enum(RISK_RESULTS)
  .optional()
  .catch(undefined);
export const RiskRefusalSchema = z
  .enum(REVIEW_REFUSAL_CODES)
  .optional()
  .catch(undefined);

/** Where the action sends the admin after `decideReview`. */
export function outcomeHref(
  reviewId: string,
  result: ReviewDecisionResult,
  refundsReady: boolean,
): string {
  const page = `/admin/risk/${reviewId}?result=`;
  if (result.kind === "refused") return `${page}refused&code=${result.code}`;
  const unsent =
    !refundsReady &&
    (result.kind === "cancelled" || result.kind === "cancelled_blocked");
  return `${page}${result.kind}${unsent ? "_unsent" : ""}`;
}

export interface OutcomeNotice {
  readonly tone: "toast" | "refusal";
  readonly text: string;
}

/** The sentence for `result` (and its refusal `code`), with `amount` already formatted. */
export function outcomeNotice(
  result: RiskResult | undefined,
  code: ReviewRefusalCode | undefined,
  amount: string,
): OutcomeNotice | null {
  if (result === undefined) return null;
  if (result === "refused") {
    return {
      tone: "refusal",
      text: adminT(
        code === undefined
          ? "admin.risk.result.refused"
          : `admin.risk.refusal.${code}`,
      ),
    };
  }
  if (result === "already_decided" || result === "superseded") {
    return { tone: "refusal", text: adminT(`admin.risk.result.${result}`) };
  }
  return {
    tone: "toast",
    text: adminT(`admin.risk.result.${result}`, { amount }),
  };
}
