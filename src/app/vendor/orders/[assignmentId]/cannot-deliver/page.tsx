/**
 * @purpose GET {base}/orders/{assignmentId}/cannot-deliver: why the florist cannot deliver (AC-38)
 * @spec 011
 *
 * The reason step of "I cannot deliver this order" (spec 011 §14 A-orchestrator-2026-12-10h;
 * artboard `florist-inbox-*`, `d1210` frames 3 to 5; TASK-629): the state's four reasons as the
 * decline step's radio cards, none chosen, one required, and "Yes, I cannot deliver it", posted
 * with no JavaScript to `reportCannotDeliver`. The first tap only opens this page; nothing is
 * written until the button, and the back link is the cancel. Before delivery the reasons are
 * `no_flowers`, `closed`, `cannot_reach`, `other`; out for delivery `nobody_home`,
 * `address_wrong`, `refused`, `other`. `?error=reason` (a post with no reason) draws the error
 * first in the fieldset. Offered only while the machine lets the florist write row 21 or row 41;
 * otherwise back to the order. Another florist's assignment is a 404.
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

import {
  CANNOT_DELIVER_ERROR,
  commandContextOf,
  oneOf,
} from "../../../actions";
import { currentFloristContext } from "../../../request";
import { CannotDeliverView, cannotDeliverListOf } from "./CannotDeliverView";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("floristInbox.cannotDeliver.why") };
}

export default async function FloristCannotDeliverPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const { assignmentId } = await params;
  const error = oneOf(
    [CANNOT_DELIVER_ERROR],
    SearchParamsSchema.parse(await searchParams)["error"],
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
  const list = cannotDeliverListOf(view.stage);
  if (!actions.includes("cannotDeliver") || list === null) {
    redirect(FLORIST_PATHS.order(view.assignmentId));
  }
  return (
    <CannotDeliverView
      t={floristTranslator(context.locale)}
      context={context}
      view={view}
      list={list}
      error={error !== undefined}
    />
  );
}
