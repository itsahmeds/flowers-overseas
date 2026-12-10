/**
 * @purpose The florist inbox list's body over its read model, shared by the page and its fixture
 * @spec 011
 *
 * What `GET {base}` draws once the member's assignments are read (artboard `florist-inbox-*`):
 * the signed-in frame, the three groups with each item's lead, the empty state, the paused notice,
 * the test-order control and the refresh island. `./page.tsx` reads the data under the partner
 * context; spec 011's axe, keyboard and visual suites render this same view over fixture items at
 * `/dev/components/spec-011/{surface}` (AC-34, TASK-216), because the preview has no database.
 */
import type { ReactElement } from "react";

import { FLORIST_PATHS, floristsConfig } from "@/config/florists";
import { type FloristContext, isPausedMember } from "@/lib/auth/florist";
import {
  FLORIST_LIST_GROUPS,
  type FloristAssignmentListItem,
  InboxList,
  type InboxListEntry,
  InboxNotice,
  listGroupOf,
} from "@/modules/partners";
import type { FloristTranslator } from "@/modules/partners/auth/copy";
// By path, not through the index: see the note where the index leaves it out (TASK-429).
import { InboxRefresh } from "@/modules/partners/ui/inbox/InboxRefresh";
import { Button } from "@/modules/ui";

import { SignedInFrame } from "./chrome";

/** What an item says in its lead for any stage but an open offer (§5.3 "Inbox list"). */
function leadOf(
  item: FloristAssignmentListItem,
  t: FloristTranslator,
): Pick<InboxListEntry, "lead" | "muted" | "href"> {
  const href = FLORIST_PATHS.order(item.assignmentId);
  const chip = (text: string) => (
    <span className="bg-paper-2 text-ink-2 inline-flex rounded-full px-[10px] py-[3px] text-sm font-bold">
      {text}
    </span>
  );
  switch (item.stage) {
    case "offer":
      return { href };
    case "expired":
      return {
        lead: (
          <span className="text-ui text-ink-2">
            {t("floristInbox.page.expired")}
          </span>
        ),
        muted: true,
      };
    case "accepted":
      return { href, lead: chip(t("floristInbox.page.beingMade")) };
    case "outForDelivery":
      return { href, lead: chip(t("floristInbox.outForDelivery")) };
    case "deliveryFailed":
      // Spec 011 §14 A-orchestrator-2026-12-10h: the thank-you line in place of "on its way".
      return {
        href,
        lead: (
          <span className="text-ui text-ink-2">
            {t("floristInbox.cannotDeliver.thanks")}
          </span>
        ),
      };
    case "delivered":
      return { href, lead: chip(t("floristInbox.page.addPhoto")) };
    case "photoReceived":
      return { href, lead: chip(t("floristInbox.page.groupDelivered")) };
    case "withdrawn":
      // Spec 016 §5.3 (TASK-330): the stage's first sentence is the lead, as the expired line is.
      return {
        href,
        lead: (
          <span className="text-accent-strong text-sm font-bold">
            {t("floristInbox.withdrawn.title")}
          </span>
        ),
        muted: true,
      };
  }
}

export function InboxView({
  t,
  context,
  items,
  testOrder,
}: {
  readonly t: FloristTranslator;
  readonly context: FloristContext;
  readonly items: readonly FloristAssignmentListItem[];
  /** The demo member's "Send a test order" control (AC-33), outside production only. */
  readonly testOrder: boolean;
}): ReactElement {
  const headings = {
    waiting: t("floristInbox.stage.waiting"),
    inProgress: t("floristInbox.stage.inProgress"),
    delivered: t("floristInbox.page.groupDelivered"),
  } as const;
  const groups = FLORIST_LIST_GROUPS.map((id) => ({
    id,
    heading: headings[id],
    items: items
      .filter((item) => listGroupOf(item.stage) === id)
      .map((item) => ({ item, ...leadOf(item, t) })),
  }));
  return (
    <SignedInFrame
      t={t}
      context={context}
      back={FLORIST_PATHS.base}
      section="orders"
    >
      <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
        <InboxList
          locale={context.locale}
          title={t("floristInbox.orders")}
          titleAction={
            testOrder ? (
              <form method="post" action={FLORIST_PATHS.testOrder}>
                <Button type="submit" variant="secondary" size="sm">
                  {t("floristInbox.page.testOrder")}
                </Button>
              </form>
            ) : undefined
          }
          notice={
            isPausedMember(context) ? (
              <InboxNotice tone="note">
                {t("floristInbox.paused.notice")}
              </InboxNotice>
            ) : undefined
          }
          groups={groups}
          empty={
            <p className="text-body text-ink-2 m-0" data-fo-inbox-empty>
              {t("floristInbox.page.empty")}
            </p>
          }
        />
        <InboxRefresh
          intervalMs={floristsConfig.inboxRefresh.intervalMs}
          idleStopMs={floristsConfig.inboxRefresh.idleStopMs}
          href={FLORIST_PATHS.base}
          refreshLabel={t("floristInbox.page.refresh")}
          stoppedLine={t("floristInbox.page.refreshStopped")}
        />
      </main>
    </SignedInFrame>
  );
}
