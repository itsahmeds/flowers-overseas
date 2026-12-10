/**
 * @purpose The "I cannot deliver this order" reason step's body, shared by the page and its tests
 * @spec 011
 *
 * Artboard `florist-inbox-*`, `d1210` frames 3 to 5 (spec 011 §14 A-orchestrator-2026-12-10h;
 * TASK-629): back to the order by its bouquet's name, the question as the page's one heading, the
 * state's four reasons with none chosen, and the confirm button in the dock. Two of the before
 * reasons reuse the decline step's words (drawn choice 1). Every word is a catalogue key.
 */
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import type { FloristContext } from "@/lib/auth/florist";
import {
  CANNOT_DELIVER_BEFORE_REASONS,
  CANNOT_DELIVER_OUT_REASONS,
  type CannotDeliverBeforeReason,
  type CannotDeliverOutReason,
} from "@/modules/orders/florist-actions";
import {
  DeclineStep,
  type FloristOrderStage,
  type FloristOrderView,
  InboxDock,
} from "@/modules/partners";
import type { FloristTranslator } from "@/modules/partners/auth/copy";
import { Button } from "@/modules/ui";

import { SignedInFrame } from "../../../chrome";

/** Which closed list the page offers: before the bouquet leaves the shop, or out for delivery. */
export type CannotDeliverList = "before" | "out";

/** The list for an order page's stage; `null` where the action is never offered. */
export function cannotDeliverListOf(
  stage: FloristOrderStage,
): CannotDeliverList | null {
  switch (stage) {
    case "accepted":
      return "before";
    case "outForDelivery":
      return "out";
    default:
      return null;
  }
}

const BEFORE_KEYS = {
  no_flowers: "floristInbox.declineReason.productUnavailable",
  closed: "floristInbox.declineReason.closed",
  cannot_reach: "floristInbox.cannotDeliver.reason.cannotReach",
  other: "floristInbox.declineReason.other",
} as const satisfies Readonly<Record<CannotDeliverBeforeReason, string>>;

const OUT_KEYS = {
  nobody_home: "floristInbox.cannotDeliver.reason.nobodyHome",
  address_wrong: "floristInbox.cannotDeliver.reason.addressWrong",
  refused: "floristInbox.cannotDeliver.reason.refused",
  other: "floristInbox.declineReason.other",
} as const satisfies Readonly<Record<CannotDeliverOutReason, string>>;

/** The four options of `list`, in the closed list's order, with their words. */
export function cannotDeliverOptions(
  t: FloristTranslator,
  list: CannotDeliverList,
): { readonly value: string; readonly label: string }[] {
  return list === "before"
    ? CANNOT_DELIVER_BEFORE_REASONS.map((reason) => ({
        value: reason,
        label: t(BEFORE_KEYS[reason]),
      }))
    : CANNOT_DELIVER_OUT_REASONS.map((reason) => ({
        value: reason,
        label: t(OUT_KEYS[reason]),
      }));
}

const ERROR_ID = "cannot-deliver-error";

export function CannotDeliverView({
  t,
  context,
  view,
  list,
  error,
}: {
  readonly t: FloristTranslator;
  readonly context: FloristContext;
  readonly view: FloristOrderView;
  readonly list: CannotDeliverList;
  /** Posted with no reason (`?error=reason`). */
  readonly error: boolean;
}): ReactElement {
  const id = view.assignmentId;
  return (
    <SignedInFrame
      t={t}
      context={context}
      back={FLORIST_PATHS.cannotDeliver(id)}
    >
      <form method="post" action={FLORIST_PATHS.cannotDeliverPost(id)}>
        <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:mx-auto md:w-full md:max-w-[720px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
          <DeclineStep
            backHref={FLORIST_PATHS.order(id)}
            backLabel={view.product.name}
            legend={t("floristInbox.cannotDeliver.why")}
            options={cannotDeliverOptions(t, list)}
            preselect={false}
            {...(error
              ? {
                  error: {
                    id: ERROR_ID,
                    text: t("floristInbox.cannotDeliver.error"),
                  },
                }
              : {})}
          />
        </main>
        <InboxDock>
          <Button type="submit" className="min-h-[56px] px-[16px]">
            {t("floristInbox.cannotDeliver.confirm")}
          </Button>
        </InboxDock>
      </form>
    </SignedInFrame>
  );
}
