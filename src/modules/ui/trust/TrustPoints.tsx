/**
 * The trust points, option 2 (spec 004 §14 A-founder-2026-10-24a item 11, founder "2"; AC-111,
 * AC-114 to AC-116; `docs/design/wireframes/product-*.dc.html` `.tb2` and `home-*.dc.html`
 * `.tbrow.in-card`; TASK-394).
 *
 * Two skins of one list, each one `<ul>` with no heading:
 *
 *  - `TrustPoints`, on the product page directly after the primary action (in the not-open state,
 *    after the state line): per item the icon, the bold name and one sentence;
 *  - `TrustRow`, inside the home's hero card under the picker's submit and remember line: the
 *    names only, one short row.
 *
 * The caller hands in the claims whose predicate is true today (`trueTrustClaims()`), so a false
 * one is simply absent and the rest close up; with none, nothing renders. The fresh-flower promise's
 * name is a link to the guarantee page only where `guaranteeHref` exists, and plain text with no
 * link styling where it does not. Icons are inline SVG, `aria-hidden`; no script, no image
 * request, no review place. Every string is a message key from `TRUST_CLAIMS`.
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import type { TrustClaim, TrustClaimId } from "@/config/trust";

import { Icon, type IconName } from "../icons/Icon.tsx";
import { messageFor } from "../product/labels.ts";

export interface TrustListProps {
  /** The claims to show, in item 11's order: `trueTrustClaims()` of today's facts. */
  readonly claims: readonly TrustClaim[];
  /** The guarantee page's path where it exists in this locale (`infoPageExists`), or absent. */
  readonly guaranteeHref?: string | undefined;
}

const ICON: Readonly<Record<TrustClaimId, IconName>> = {
  promise: "leaf",
  photo: "camera",
  payment: "lock",
};

/** The promise's mark is the stem green; the others the sky mark (`.tb-lead svg`). */
function iconTone(id: TrustClaimId): string {
  return id === "promise" ? "text-included" : "text-mark";
}

/** The name, a link to the guarantee page for the promise where that page exists. */
function claimName(
  claim: TrustClaim,
  text: string,
  guaranteeHref: string | undefined,
  linkClassName: string,
): ReactNode {
  return claim.id === "promise" && guaranteeHref !== undefined ? (
    <a className={linkClassName} href={guaranteeHref} data-fo-trust-link="">
      {text}
    </a>
  ) : (
    text
  );
}

/** The product page's points: icon, bold name, one sentence (`.tb2`). */
export function TrustPoints({
  claims,
  guaranteeHref,
}: TrustListProps): ReactElement | null {
  const t = useTranslations();
  if (claims.length === 0) return null;
  return (
    <ul
      aria-label={t("product.trust.label")}
      className="m-0 grid list-none gap-[14px] p-0 pt-[8px]"
      data-fo-trust-points=""
    >
      {claims.map((claim) => (
        <li
          key={claim.id}
          className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-[12px] gap-y-[2px]"
          data-fo-trust={claim.id}
        >
          <Icon
            name={ICON[claim.id]}
            size={22}
            strokeWidth={1.8}
            className={`row-span-2 mt-[1px] ${iconTone(claim.id)}`}
          />
          <p className="text-ui text-ink m-0 leading-[1.3] font-bold">
            {claimName(
              claim,
              messageFor(t, claim.nameKey),
              guaranteeHref,
              "text-inherit decoration-rule underline decoration-[1.5px] underline-offset-4",
            )}
          </p>
          <p className="text-ink-muted m-0 text-sm leading-[1.4]">
            {messageFor(t, claim.sentenceKey)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The home's row inside the hero card: names only (`.tbrow.in-card`). */
export function TrustRow({
  claims,
  guaranteeHref,
}: TrustListProps): ReactElement | null {
  const t = useTranslations();
  if (claims.length === 0) return null;
  return (
    <ul
      aria-label={t("product.trust.label")}
      className="border-rule text-ink-muted m-0 mt-[8px] grid list-none grid-cols-3 gap-[8px] border-t p-0 pt-[6px] text-xs leading-[1.2] md:mt-[10px] md:flex md:flex-wrap md:items-center md:gap-x-[20px] md:gap-y-[4px] md:pt-[8px] md:text-sm"
      data-fo-trust-row=""
    >
      {claims.map((claim) => {
        const icon = (
          <Icon
            name={ICON[claim.id]}
            size={16}
            strokeWidth={1.8}
            className={`flex-none md:size-[17px] ${iconTone(claim.id)}`}
          />
        );
        const name = messageFor(t, claim.shortKey);
        return (
          <li
            key={claim.id}
            className="flex min-h-[28px] items-center gap-[6px] md:min-h-[32px] md:gap-[7px]"
            data-fo-trust={claim.id}
          >
            {claim.id === "promise" && guaranteeHref !== undefined ? (
              <a
                // A 44 px target over the row's 28 px line (32 from `md`): 8 px (6) given back
                // above and below (spec 043 §14 A-orchestrator-2026-12-10n; TASK-628).
                className="text-ink decoration-rule -my-[8px] flex min-h-(--target-min) items-center gap-[6px] no-underline underline-offset-4 md:-my-[6px] md:gap-[7px] md:underline"
                href={guaranteeHref}
                data-fo-trust-link=""
              >
                {icon}
                <span>{name}</span>
              </a>
            ) : (
              <>
                {icon}
                <span>{name}</span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
