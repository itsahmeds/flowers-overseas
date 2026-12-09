import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { devUiEnabled } from "@/lib/env.schema";
import { exampleFloristOrderView } from "@/modules/partners";
import { floristTranslator } from "@/modules/partners/auth/copy";

import { InboxView } from "../../../../../vendor/InboxView";
import { OrderView } from "../../../../../vendor/orders/[assignmentId]/OrderView";
import { PhotoView } from "../../../../../vendor/orders/[assignmentId]/photo/PhotoView";
import {
  FIXTURE_FLORIST_CONTEXT,
  inboxItemsFixture,
  outForDeliveryFixture,
} from "../fixtures";
import { SPEC_011_SURFACES, type Spec011Surface } from "../surfaces";

/**
 * `/dev/components/spec-011/{surface}`: spec 011's signed-in florist pages in the states AC-34
 * names, for the axe, keyboard and visual suites (`tests/a11y/spec-011.spec.ts`,
 * `tests/visual/spec-011.spec.ts`; T-34; TASK-216).
 *
 * The preview the browser suites run against has no database, so no session or assignment exists
 * there and the real `/vendor` routes go to sign-in. Each surface here renders the **real view**
 * the route renders (`InboxView`, `OrderView`, `PhotoView`) over the example order of
 * `../fixtures.ts` and a demo member, inside the florist document's paper body. Nothing is mocked
 * but the read; the forms post to the real florist routes, which find no session here.
 *
 * Same gate as the gallery: a 404 unless `ENABLE_DEV_UI=true`, and `noindex`.
 */
export const metadata: Metadata = {
  title: "Spec 011 fixture",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function isSurface(value: string): value is Spec011Surface {
  return (SPEC_011_SURFACES as readonly string[]).includes(value);
}

async function surfaceOf(surface: Spec011Surface): Promise<ReactElement> {
  const context = FIXTURE_FLORIST_CONTEXT;
  const t = floristTranslator(context.locale);
  switch (surface) {
    case "inbox-empty":
      return InboxView({ t, context, items: [], testOrder: true });
    case "inbox-offers":
      return InboxView({
        t,
        context,
        items: await inboxItemsFixture(),
        testOrder: true,
      });
    case "order-offer":
      return OrderView({
        t,
        context,
        view: await exampleFloristOrderView("en", "offer"),
        actions: ["decline", "accept"],
        notice: undefined,
      });
    case "order-accepted":
      return OrderView({
        t,
        context,
        view: await exampleFloristOrderView("en", "accepted"),
        actions: ["outForDelivery"],
        notice: undefined,
      });
    case "order-out-for-delivery":
      return OrderView({
        t,
        context,
        view: await outForDeliveryFixture(),
        actions: ["delivered"],
        notice: undefined,
      });
    case "photo-step":
      return PhotoView({
        t,
        context,
        view: await outForDeliveryFixture(),
        error: undefined,
      });
  }
}

export default async function Spec011FixturePage({
  params,
}: {
  readonly params: Promise<{ surface: string }>;
}): Promise<ReactElement> {
  if (!devUiEnabled(process.env)) notFound();
  const { surface } = await params;
  if (!isSurface(surface)) notFound();
  setRequestLocale(FIXTURE_FLORIST_CONTEXT.locale);
  return (
    <div className="bg-paper text-ink min-h-dvh">
      {await surfaceOf(surface)}
    </div>
  );
}
