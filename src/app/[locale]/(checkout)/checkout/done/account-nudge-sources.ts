/**
 * The account nudge's production reads and its one send (spec 018 §14 C.6, AC-36's "the
 * confirmation's nudge" read path, AC-52; TASK-555): the only file under `(checkout)/checkout/done`
 * that touches the buyer surface. `./account-nudge.ts` decides; this wires it to the database, the
 * buyer session and the sign-in core.
 *
 *  - `ownsOrder`: the buyer session's customer context and an RLS read of the order by its
 *    reference, so another customer's session owns nothing;
 *  - `send`: the address the core is handed is the buyer surface's own (`addressForCore`: a shape
 *    spec 012 refuses, or the global cap reached, sends nothing), then the core's deferred send,
 *    which applies the per-address limit and the address predicate. Logs carry no address.
 */
import type { LocaleCode } from "@/config/locales";
import {
  REFUSED_ADDRESS,
  addressForCore,
  buyerAuth,
  buyerCapReached,
  getBuyerContext,
} from "@/lib/auth/buyer";
import type { SetCookie } from "@/lib/auth/surface";
import { logger } from "@/lib/logger";
import { liveOrderEmail } from "@/modules/orders";
import { ownedOrderIds } from "@/modules/orders/account-orders";

import {
  accountOpen,
  asCustomer,
} from "../../../(account)/account/_parts/account-request";
import type { AccountNudgeDeps, AccountNudgeOfferDeps } from "./account-nudge";

/** Whether the session's customer owns the `live` order `reference` names. */
async function sessionOwnsOrder(reference: string): Promise<boolean> {
  const context = await getBuyerContext();
  if (context === null) return false;
  const owned = await ownedOrderIds(asCustomer(context), ["live"], reference);
  return owned.length > 0;
}

/** Queues T14 to the order's address through the core, or nothing (the file header). */
async function queueAccountLink(
  email: string,
  locale: LocaleCode,
): Promise<void> {
  const address = await addressForCore(email, () => buyerCapReached());
  if (address === null || address === REFUSED_ADDRESS) return;
  logger.info({ outcome: "queued" }, "auth.buyer.link_requested");
  buyerAuth.queueSignInLink(address, locale);
}

export const ACCOUNT_NUDGE_OFFER: AccountNudgeOfferDeps = {
  open: accountOpen,
  ownsOrder: sessionOwnsOrder,
};

export const ACCOUNT_NUDGE_SEND: Omit<AccountNudgeDeps, "confirmation"> = {
  open: accountOpen,
  email: (orderId) => liveOrderEmail(orderId),
  send: queueAccountLink,
};

/** The buyer surface's `callback-url` cookie holding `path` (AC-50), or clearing it. */
export function accountReturnCookie(path: string): SetCookie {
  return buyerAuth.returnPathCookie(path);
}
