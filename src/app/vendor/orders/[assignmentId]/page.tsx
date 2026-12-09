/**
 * @purpose GET {base}/orders/{assignmentId}: one florist order, at its stage
 * @spec 011
 *
 * `./OrderView.tsx` (TASK-210's `OrderScreen` and its dock) fed by `floristOrderView()` under
 * the member's partner context (AC-23, AC-25): another florist's assignment, a declined one, or an id that is not one is a
 * 404 (`notFound()`, the florist tree's own not-found page). The recipient's name, phone and
 * address are in the view, and so in the HTML, only from acceptance until the photo.
 *
 * TASK-215 docks the actions `floristActions()` allows (the events `order_transition` lets a
 * partner write from the order's status, AC-29): Decline beside Accept on an open offer, "Out for
 * delivery" while it is being made, "Delivered, add the photo" on its way, "Add the photo" once
 * delivered without one. Each is a no-JS form post or a link to its step. A refused post comes
 * back with `?notice=` (already answered, changed, expired); a delivered order with its photo
 * shows the photo from the same-origin photo route.
 *
 * Spec 026a AC-6 (TASK-354): Accept is docked only when `canAcceptFor` holds for the order's mode
 * and the shop's status read on this request; a paused shop's open offer docks Decline alone and
 * shows the paused notice under the head (artboard "a paused shop, an open offer").
 */
import { randomUUID } from "node:crypto";

import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import { toDbContext } from "@/lib/auth/florist";
import { SearchParamsSchema } from "@/lib/boundary";
import { floristOrderView } from "@/modules/orders";
import { floristActions } from "@/modules/orders/florist-actions";
import { floristTranslator } from "@/modules/partners/auth/copy";

import { commandContextOf, oneOf, ORDER_NOTICES } from "../../actions";
import { currentFloristContext } from "../../request";
import { OrderView } from "./OrderView";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("floristInbox.orders") };
}

export default async function FloristOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const { assignmentId } = await params;
  const notice = oneOf(
    ORDER_NOTICES,
    SearchParamsSchema.parse(await searchParams)["notice"],
  );
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  setRequestLocale(context.locale);
  const view = await floristOrderView(
    { ...toDbContext(context, randomUUID()), role: "partner" },
    assignmentId,
    { locale: context.locale },
  );
  if (view === null) notFound();
  const actions = await floristActions(
    commandContextOf(context),
    view.assignmentId,
  );
  return (
    <OrderView
      t={floristTranslator(context.locale)}
      context={context}
      view={view}
      actions={actions}
      notice={notice}
    />
  );
}
