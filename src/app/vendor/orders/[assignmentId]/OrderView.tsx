/**
 * @purpose One florist order's body at its stage, with its dock, shared by the page and its fixture
 * @spec 011
 *
 * What `GET {base}/orders/{assignmentId}` draws once the view and its allowed actions are read
 * (artboard `florist-inbox-*`): TASK-210's `OrderScreen` with its notices, and the dock of the
 * actions `floristActions()` allows (TASK-215). `./page.tsx` reads the data under the partner
 * context; spec 011's axe, keyboard and visual suites render this same view over fixture views at
 * `/dev/components/spec-011/{surface}` (AC-34, TASK-216), because the preview has no database.
 */
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import { type FloristContext, isPausedMember } from "@/lib/auth/florist";
import type { FloristAction } from "@/modules/orders/florist-actions";
import {
  DeliveredPhoto,
  type FloristOrderView,
  InboxDock,
  InboxNotice,
  listGroupOf,
  OrderAfterStep,
  OrderScreen,
} from "@/modules/partners";
import type { FloristTranslator } from "@/modules/partners/auth/copy";
import { Button } from "@/modules/ui";

import type { OrderNotice } from "../../actions";
import { SignedInFrame } from "../../chrome";

/** The words of each notice (Appendix A). */
const NOTICE_KEYS = {
  answered: "floristInbox.notice.answered",
  changed: "floristInbox.notice.changed",
  expired: "floristInbox.page.expired",
} as const;

const DOCK_BUTTON = "min-h-[56px] px-[16px]";

/** The dock of the actions the order's status allows, or nothing when none is. */
function OrderDock({
  t,
  id,
  actions,
}: {
  readonly t: FloristTranslator;
  readonly id: string;
  readonly actions: readonly FloristAction[];
}): ReactElement | null {
  if (actions.length === 0) return null;
  const steps = actions.filter((action) => action !== "cannotDeliver");
  // Spec 011 §14 A-orchestrator-2026-12-10h (TASK-629): a quiet link under the next step, so it
  // never competes with it; the first tap only opens the reason step.
  const cannotDeliver = actions.includes("cannotDeliver") ? (
    <a
      className="text-ink-2 decoration-rule inline-flex min-h-(--target-min) items-center justify-center px-[8px] text-sm font-bold underline underline-offset-4"
      href={FLORIST_PATHS.cannotDeliver(id)}
      data-fo-cannot-deliver
    >
      {t("floristInbox.cannotDeliver.action")}
    </a>
  ) : undefined;
  if (steps.length === 0) {
    return cannotDeliver === undefined ? null : (
      <InboxDock after={cannotDeliver} />
    );
  }
  return (
    <InboxDock
      wide={actions.includes("accept")}
      {...(cannotDeliver === undefined ? {} : { after: cannotDeliver })}
    >
      {actions.includes("decline") ? (
        <Button
          variant="secondary"
          href={FLORIST_PATHS.decline(id)}
          className={DOCK_BUTTON}
        >
          {t("floristInbox.decline")}
        </Button>
      ) : null}
      {actions.includes("accept") ? (
        <form
          method="post"
          action={FLORIST_PATHS.respond(id)}
          className="contents"
        >
          <Button
            type="submit"
            name="response"
            value="accept"
            className={DOCK_BUTTON}
          >
            {t("floristInbox.accept")}
          </Button>
        </form>
      ) : null}
      {actions.includes("outForDelivery") ? (
        <form
          method="post"
          action={FLORIST_PATHS.dispatch(id)}
          className="contents"
        >
          <Button type="submit" className={DOCK_BUTTON}>
            {t("floristInbox.outForDelivery")}
          </Button>
        </form>
      ) : null}
      {actions.includes("delivered") ? (
        <Button href={FLORIST_PATHS.photo(id)} className={DOCK_BUTTON}>
          {t("floristInbox.deliveredAddPhoto")}
        </Button>
      ) : null}
      {actions.includes("addPhoto") ? (
        <Button href={FLORIST_PATHS.photo(id)} className={DOCK_BUTTON}>
          {t("floristInbox.page.addPhoto")}
        </Button>
      ) : null}
    </InboxDock>
  );
}

/**
 * The after-step of "I cannot deliver this order" (artboard `d1210` frames 6 and 7), or `null`:
 * an order the florist handed back is withdrawn, a failed delivery thanks them. A withdrawal of
 * ours (a cancellation, a refund) keeps spec 016's withdrawn stage below.
 */
function afterStepOf(
  t: FloristTranslator,
  view: FloristOrderView,
): { readonly title: string; readonly body?: string } | null {
  if (view.stage === "deliveryFailed") {
    return { title: t("floristInbox.cannotDeliver.thanks") };
  }
  if (view.stage === "withdrawn" && view.handedBack === true) {
    return {
      title: t("floristInbox.withdrawn.title"),
      body: t("floristInbox.withdrawn.body"),
    };
  }
  return null;
}

export function OrderView({
  t,
  context,
  view,
  actions,
  notice,
}: {
  readonly t: FloristTranslator;
  readonly context: FloristContext;
  readonly view: FloristOrderView;
  readonly actions: readonly FloristAction[];
  /** A refused post's `?notice=`. */
  readonly notice: OrderNotice | undefined;
}): ReactElement {
  const eyebrows = {
    waiting: t("floristInbox.stage.waiting"),
    inProgress: t("floristInbox.stage.inProgress"),
    delivered: t("floristInbox.page.groupDelivered"),
  } as const;
  const stageNotice =
    view.stage === "expired" && notice !== "expired"
      ? t("floristInbox.page.expired")
      : null;
  const pausedOffer =
    view.stage === "offer" &&
    actions.includes("decline") &&
    !actions.includes("accept") &&
    isPausedMember(context);
  const id = view.assignmentId;
  const after = afterStepOf(t, view);
  if (after !== null) {
    return (
      <SignedInFrame t={t} context={context} back={FLORIST_PATHS.order(id)}>
        <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:mx-auto md:w-full md:max-w-[720px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
          <OrderAfterStep
            view={view}
            locale={context.locale}
            back={{ label: t("floristInbox.orders"), href: FLORIST_PATHS.base }}
            {...after}
          />
        </main>
      </SignedInFrame>
    );
  }
  return (
    <SignedInFrame t={t} context={context} back={FLORIST_PATHS.order(id)}>
      <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:mx-auto md:w-full md:max-w-[720px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
        <OrderScreen
          view={view}
          locale={context.locale}
          eyebrow={eyebrows[listGroupOf(view.stage)]}
          back={{ label: t("floristInbox.orders"), href: FLORIST_PATHS.base }}
          notice={
            <>
              {notice === undefined ? null : (
                <InboxNotice tone="warn">{t(NOTICE_KEYS[notice])}</InboxNotice>
              )}
              {pausedOffer ? (
                <InboxNotice tone="note">
                  {t("floristInbox.paused.notice")}
                </InboxNotice>
              ) : null}
              {stageNotice === null ? null : (
                <p
                  className="bg-paper-2 text-body text-ink-2 m-0 rounded-(--radius-field) px-[16px] py-[12px]"
                  data-fo-order-notice={view.stage}
                >
                  {stageNotice}
                </p>
              )}
              {view.stage === "photoReceived" ? (
                <InboxNotice tone="ok">
                  {t("floristInbox.page.photoReceived")}
                </InboxNotice>
              ) : null}
              {view.stage === "withdrawn" ? (
                <InboxNotice tone="warn">
                  <b>{t("floristInbox.withdrawn.title")}</b>{" "}
                  {t("floristInbox.withdrawn.body")}
                </InboxNotice>
              ) : null}
            </>
          }
        >
          {view.stage === "photoReceived" ? (
            <DeliveredPhoto
              src={FLORIST_PATHS.photoFile(id)}
              alt={t("floristInbox.photo.alt")}
            />
          ) : null}
        </OrderScreen>
      </main>
      <OrderDock t={t} id={id} actions={actions} />
    </SignedInFrame>
  );
}
