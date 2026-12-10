/**
 * @purpose Which of the member's shops "Your days" shows and saves (`?shop=`, checked against the memberships) and the shop picker's links
 * @spec 024
 *
 * Spec 024 §2 "Florist area" (AC-23, AC-30; TASK-585, ORD-8). A member of two shops (a chain, or
 * one person with two shops) sets each shop's days: the page reads `?shop=`, the save action is
 * bound to the shop the page showed, and both check it against the memberships read on that
 * request, so a shop the member does not belong to is never shown or written. With no `?shop=`
 * the first membership is shown; with one membership there is no picker.
 */
import { FLORIST_PATHS } from "@/config/florists";
import type { FloristContext } from "@/lib/auth/florist";

type Membership = FloristContext["memberships"][number];

/** The membership `requested` names (the first with none), or `null` when it is not the member's. */
export function chosenShop(
  memberships: readonly Membership[],
  requested: string | undefined,
): Membership | null {
  if (requested === undefined) return memberships[0] ?? null;
  return (
    memberships.find((membership) => membership.partnerId === requested) ?? null
  );
}

export interface ShopLink {
  readonly href: string;
  readonly label: string;
  readonly current: boolean;
}

/** The picker: one link per shop, the chosen one current; none for a member of one shop. */
export function shopLinks(
  memberships: readonly Membership[],
  chosen: Membership,
): ShopLink[] {
  if (memberships.length < 2) return [];
  return memberships.map((membership) => ({
    href: `${FLORIST_PATHS.days}?shop=${encodeURIComponent(membership.partnerId)}`,
    label: membership.displayName,
    current: membership.partnerId === chosen.partnerId,
  }));
}
