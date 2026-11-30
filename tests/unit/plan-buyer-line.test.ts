/**
 * Spec 049 AC-23 / T-23, the B2 to B4 half (TASK-483): a plan delivery's buyer emails carry
 * "Delivery {k} of {n} of your monthly flowers."; an order bought on its own carries no such line.
 */
import { describe, expect, it } from "vitest";

import {
  type BuyerOrderFacts,
  renderBeingMade,
  renderDeliveredPhoto,
  renderOutForDelivery,
} from "../../src/modules/notifications/emails";

const PHOTO =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

const ORDER: BuyerOrderFacts = {
  orderId: "0b9d6c3e-1f2a-4b5c-8d7e-9f0a1b2c3d4e",
  reference: "FO-7K2M-9QXA",
  deliveryDate: "2027-02-06",
  timeZone: "Europe/Warsaw",
  city: "Gdańsk",
  recipientName: "Anna Kowalska",
  products: [
    {
      name: "Season's Hand",
      tierLabelKey: "catalog.tier.stems",
      tierStems: 15,
    },
  ],
  amount: { amountMinor: 4690, currency: "GBP" },
  trackingUrl:
    "https://flowersoverseas.com/en-gb/track/Tok3nOne_aaaaaaaaaaaaaa",
};

const PLAN_ORDER: BuyerOrderFacts = { ...ORDER, plan: { seq: 4, of: 6 } };

const LINE = "Delivery 4 of 6 of your monthly flowers.";

function rendered(order: BuyerOrderFacts): readonly string[] {
  return [
    renderBeingMade(order, "en-gb").text,
    renderOutForDelivery(order, "en-gb").text,
    renderDeliveredPhoto(
      {
        order,
        deliveredAt: new Date("2027-02-06T11:20:00.000Z"),
        photo: { content: PHOTO, width: 1, height: 1 },
      },
      "en-gb",
    ).text,
  ];
}

describe("the plan delivery line in B2, B3 and B4 (AC-23)", () => {
  it("prints the delivery's place in its plan", () => {
    for (const text of rendered(PLAN_ORDER)) expect(text).toContain(LINE);
  });

  it("prints nothing for an order bought on its own", () => {
    for (const text of rendered(ORDER)) {
      expect(text).not.toContain("of your monthly flowers");
    }
  });
});
