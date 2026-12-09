/**
 * The spec 011 fixture surfaces' data (AC-34, T-34; TASK-216): a demo member and the example
 * order at each stage, parsed by the inbox's own schemas.
 *
 * The order is the walkthrough's (`exampleFloristOrderView`, spec 011 §5.2), so the audited
 * screens carry the same catalogue product, add-on, payout and fictional recipient as the public
 * walkthrough. The member is a `demo` shop's owner, as on a demo call, so the demo line and the
 * test-order control are on the page. Every id is a fixed fixture id.
 */
import { type FloristContext, FloristContextSchema } from "@/lib/auth/florist";
import {
  exampleFloristOrderView,
  type FloristAssignmentListItem,
  FloristAssignmentListItemSchema,
  type FloristOrderView,
  FloristOrderViewSchema,
  listItemOf,
} from "@/modules/partners";

export const FIXTURE_FLORIST_CONTEXT: FloristContext =
  FloristContextSchema.parse({
    userId: "3d0c6a1e-8f2b-4e7a-9c51-6b2e0f4d8a17",
    locale: "en",
    memberships: [
      {
        partnerId: "9a4e2c70-1b5d-4f3e-8a26-0c7d5e9f1b38",
        role: "owner",
        partnerStatus: "demo",
        displayName: "Demo florist",
      },
    ],
  });

/** Fixed ids for the list's second and third order. */
const BEING_MADE_ID = "c2e7a913-5d4b-4a0f-b6e8-1f3a9d2c7e45";
const DELIVERED_ID = "e5b18f2d-7c3a-4d96-a0e4-8b6f2c1d9a73";

/** The example order on its way: the accepted view at the next stage. */
export async function outForDeliveryFixture(): Promise<FloristOrderView> {
  return FloristOrderViewSchema.parse({
    ...(await exampleFloristOrderView("en", "accepted")),
    stage: "outForDelivery",
  });
}

/** An open offer, one being made and one delivered with its photo: one item per group. */
export async function inboxItemsFixture(): Promise<
  FloristAssignmentListItem[]
> {
  const offer = await exampleFloristOrderView("en", "offer");
  const accepted = await exampleFloristOrderView("en", "accepted");
  return [
    listItemOf(offer),
    { ...listItemOf(accepted), assignmentId: BEING_MADE_ID },
    FloristAssignmentListItemSchema.parse({
      ...listItemOf(accepted),
      assignmentId: DELIVERED_ID,
      stage: "photoReceived",
    }),
  ];
}
