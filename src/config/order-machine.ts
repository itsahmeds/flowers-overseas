/**
 * The order machine as committed: spec 002 §14 A6's states and transitions, transcribed from the
 * spec (A6.3's 73 rows plus A8.1's two, A10's two and A9.7's three; A6.4's 26 states and A6.6's
 * catalogue), never from the `plan/11` §2 diagram (AC-14 as restated by A6.8 and A8.4; T-14).
 *
 * The set rows of A6.3 (13, 30, 31, 32, 34 and 27) are written here as A6 writes them, as a set in
 * the `from` column, and expanded by `TRANSITIONS`. Migration `0007_orders_payments.sql` seeds the
 * same rows one by one (A8.1's two are seeded by `0021_post_purchase.sql`), and the integration
 * test compares the two in both directions (`tests/fixtures/order-machine.ts` re-exports this
 * file). Changing a row means changing this file and the migration, and a reviewer sees both.
 *
 * It lives in `src/config` because a page reads it at render: spec 004 §14 A-founder-2026-10-24a
 * item 11's `deliveryPhotoRequired()` (`src/config/trust.ts`) is computed from this table, never
 * from a constant, and a cached page has no database to ask. Data only: no database is read here
 * (`pnpm check:no-db`).
 */

export type Actor = "buyer" | "partner" | "admin" | "system";

export type BuyerProjection =
  | "placed"
  | "confirmed"
  | "with_florist"
  | "being_made"
  | "on_its_way"
  | "delivered"
  | "closed"
  | "cancelled";

export interface StateRow {
  readonly key: string;
  readonly isTerminal: boolean;
  readonly buyerProjection: BuyerProjection;
}

export interface TransitionRow {
  readonly from: string;
  readonly event: string;
  readonly to: string;
  readonly allowedActors: readonly Actor[];
}

/** A6.4, in its table order. */
const PROJECTIONS: readonly (readonly [
  BuyerProjection,
  boolean,
  readonly string[],
])[] = [
  ["placed", false, ["placed"]],
  [
    "confirmed",
    false,
    [
      "authorised",
      "paid_unrouted",
      "routed",
      "no_partner_available",
      "manual_reroute",
    ],
  ],
  ["with_florist", false, ["accepted", "paid"]],
  ["being_made", false, ["in_production", "awaiting_buyer"]],
  [
    "on_its_way",
    false,
    ["out_for_delivery", "delivery_failed", "redelivery_scheduled"],
  ],
  ["delivered", false, ["delivered", "photo_uploaded", "disputed"]],
  ["closed", false, ["closed", "resolved", "refunded_full", "chargeback_open"]],
  ["closed", true, ["chargeback_won", "chargeback_lost"]],
  [
    "cancelled",
    true,
    ["payment_failed", "abandoned", "cancelled", "cancelled_refunded"],
  ],
];

/** A6.4's 26 states as `0007` seeds them (`accepted` and `paid` read `with_florist`). */
export const A6_STATES: readonly StateRow[] = PROJECTIONS.flatMap(
  ([buyerProjection, isTerminal, keys]) =>
    keys.map((key) => ({ key, isTerminal, buyerProjection })),
);

/** The two states spec 002 §14 A9.1 moves from `with_florist` to `confirmed` (`0028_set_c_a9`). */
export const A9_CONFIRMED = ["accepted", "paid"] as const;

/** The table after every migration: A6.4's 26 states with A9.1's projection (no `with_florist`). */
export const STATES: readonly StateRow[] = A6_STATES.map((state) =>
  (A9_CONFIRMED as readonly string[]).includes(state.key)
    ? { ...state, buyerProjection: "confirmed" }
    : state,
);

/** A6.3 set E: before acceptance (5). */
export const SET_E = [
  "authorised",
  "paid_unrouted",
  "routed",
  "no_partner_available",
  "manual_reroute",
] as const;

/** A6.3 set F: captured and accepted but not finished (10). */
export const SET_F = [
  "paid",
  "in_production",
  "awaiting_buyer",
  "out_for_delivery",
  "delivery_failed",
  "redelivery_scheduled",
  "delivered",
  "photo_uploaded",
  "disputed",
  "resolved",
] as const;

/** A6.3 set C: a bank can dispute = F plus `paid_unrouted`, `closed`, `refunded_full` (13). */
export const SET_C = [
  ...SET_F,
  "paid_unrouted",
  "closed",
  "refunded_full",
] as const;

/**
 * Set C as spec 002 §14 A9.7 amends it (16): A6.3's 13 plus the three states a charged order
 * waits in for its florist. `0028_set_c_a9` adds their row-34 rows.
 */
export const A9_SET_C_ADDED = [
  "routed",
  "no_partner_available",
  "manual_reroute",
] as const;
export const SET_C_A9 = [...SET_C, ...A9_SET_C_ADDED] as const;

/** `"same"` marks A6.3's "the same state" (a self-loop on each member of the set). */
type Target = string | "same";

/** A6.3, rows 1–36, and A8.1, rows 37–38, as written. */
const ROWS: readonly (readonly [
  number,
  readonly string[],
  string,
  Target,
  readonly Actor[],
])[] = [
  [1, ["placed"], "order.authorised", "authorised", ["system"]],
  [2, ["placed"], "order.captured", "paid_unrouted", ["system"]],
  [3, ["placed"], "order.payment_failed", "payment_failed", ["system"]],
  [4, ["placed"], "order.abandoned", "abandoned", ["system"]],
  [5, ["authorised"], "order.routed", "routed", ["system"]],
  [6, ["paid_unrouted"], "order.routed", "routed", ["system"]],
  [7, ["routed"], "assignment.accepted", "accepted", ["partner", "admin"]],
  [8, ["routed"], "assignment.declined", "routed", ["partner", "admin"]],
  [9, ["routed"], "assignment.timed_out", "routed", ["system"]],
  [
    10,
    ["routed"],
    "order.no_partner_available",
    "no_partner_available",
    ["system"],
  ],
  [
    11,
    ["no_partner_available"],
    "order.manual_reroute",
    "manual_reroute",
    ["admin"],
  ],
  [12, ["manual_reroute"], "order.routed", "routed", ["admin", "system"]],
  [13, SET_E, "order.cancelled", "cancelled", ["buyer", "admin", "system"]],
  [14, ["accepted"], "order.captured", "paid", ["system"]],
  [15, ["accepted"], "order.payment_failed", "payment_failed", ["system"]],
  [16, ["paid"], "order.in_production", "in_production", ["system"]],
  [
    17,
    ["in_production"],
    "order.substitution_proposed",
    "awaiting_buyer",
    ["partner", "admin"],
  ],
  [
    18,
    ["awaiting_buyer"],
    "order.substitution_resolved",
    "in_production",
    ["buyer", "admin", "system"],
  ],
  [
    19,
    ["in_production"],
    "order.out_for_delivery",
    "out_for_delivery",
    ["partner", "admin"],
  ],
  [
    20,
    ["out_for_delivery"],
    "order.delivered",
    "delivered",
    ["partner", "admin"],
  ],
  [
    21,
    ["out_for_delivery"],
    "order.delivery_failed",
    "delivery_failed",
    ["partner", "admin"],
  ],
  [
    22,
    ["delivery_failed"],
    "order.redelivery_scheduled",
    "redelivery_scheduled",
    ["admin"],
  ],
  [
    23,
    ["redelivery_scheduled"],
    "order.out_for_delivery",
    "out_for_delivery",
    ["partner", "admin"],
  ],
  [
    24,
    ["redelivery_scheduled"],
    "order.cancelled_refunded",
    "cancelled_refunded",
    ["admin"],
  ],
  [
    25,
    ["delivered"],
    "order.photo_uploaded",
    "photo_uploaded",
    ["partner", "admin"],
  ],
  [26, ["photo_uploaded"], "order.closed", "closed", ["system"]],
  [
    27,
    ["delivered", "photo_uploaded", "closed"],
    "order.disputed",
    "disputed",
    ["buyer", "admin"],
  ],
  [28, ["disputed"], "order.resolved", "resolved", ["admin"]],
  [29, ["resolved"], "order.closed", "closed", ["admin", "system"]],
  [30, SET_F, "order.refunded_partial", "same", ["system"]],
  [31, SET_F, "order.refunded_full", "refunded_full", ["system"]],
  [
    32,
    ["cancelled", "cancelled_refunded"],
    "order.refunded_full",
    "same",
    ["system"],
  ],
  [33, ["refunded_full"], "order.closed", "closed", ["system"]],
  [34, SET_C, "order.chargeback_opened", "chargeback_open", ["system"]],
  [
    35,
    ["chargeback_open"],
    "order.chargeback_won",
    "chargeback_won",
    ["system"],
  ],
  [
    36,
    ["chargeback_open"],
    "order.chargeback_lost",
    "chargeback_lost",
    ["system"],
  ],
];

/**
 * Spec 002 §14 A8.1 (spec 016 §13 Q9; shipped by `0021_post_purchase`, TASK-337): no candidate at
 * the first attempt sends the order to `no_partner_available` without passing `routed`.
 */
const ROWS_A8: typeof ROWS = [
  [
    37,
    ["authorised"],
    "order.no_partner_available",
    "no_partner_available",
    ["system"],
  ],
  [
    38,
    ["paid_unrouted"],
    "order.no_partner_available",
    "no_partner_available",
    ["system"],
  ],
];

/**
 * Spec 002 §14 A10.2, rows 39 and 40 (`0027_cancel_window_a10`, TASK-258): the buyer's free cancel
 * after a florist accepted, until production starts. Set P is set E plus these two states.
 */
const ROWS_A10: typeof ROWS = [
  [39, ["accepted"], "order.cancelled", "cancelled", ["buyer", "admin"]],
  [40, ["paid"], "order.cancelled", "cancelled", ["buyer", "admin"]],
];

/** Spec 002 §14 A9.7: row 34 from the three routing states (`0028_set_c_a9`, TASK-261). */
const ROWS_A9: typeof ROWS = [
  [
    34,
    A9_SET_C_ADDED,
    "order.chargeback_opened",
    "chargeback_open",
    ["system"],
  ],
];

/**
 * Spec 002 §14 A-orchestrator-2026-12-10i, row 41 (`0071_florist_cannot_deliver`, TASK-629): a
 * florist who accepted hands the order back before it leaves the shop, so ops can reroute it.
 */
const ROWS_41: typeof ROWS = [
  [
    41,
    ["accepted", "paid", "in_production"],
    "order.no_partner_available",
    "no_partner_available",
    ["partner", "admin"],
  ],
];

const expand = (rows: typeof ROWS): readonly TransitionRow[] =>
  rows.flatMap(([, froms, event, to, allowedActors]) =>
    froms.map((from) => ({
      from,
      event,
      to: to === "same" ? from : to,
      allowedActors,
    })),
  );

/** A6.3 with its sets expanded, as `0007` seeds it: one row per `(from_status, event)`, 73. */
export const A6_TRANSITIONS: readonly TransitionRow[] = expand(ROWS);

/** A8.1's two rows, as `0021_post_purchase` inserts them. */
export const A8_TRANSITIONS: readonly TransitionRow[] = expand(ROWS_A8);

/** A10's two rows, as `0027_cancel_window_a10` inserts them. */
export const A10_TRANSITIONS: readonly TransitionRow[] = expand(ROWS_A10);

/** A9.7's three rows, as `0028_set_c_a9` inserts them. */
export const A9_TRANSITIONS: readonly TransitionRow[] = expand(ROWS_A9);

/** Row 41's three rows, as `0071_florist_cannot_deliver` inserts them. */
export const ROW_41_TRANSITIONS: readonly TransitionRow[] = expand(ROWS_41);

/**
 * The table after every migration: A6.3's 73 rows, A8.1's 2, A10's 2, A9.7's 3 and row 41's 3,
 * 83 in all (spec 002 AC-14 as A-orchestrator-2026-12-10i amends it).
 */
export const TRANSITIONS: readonly TransitionRow[] = [
  ...A6_TRANSITIONS,
  ...A8_TRANSITIONS,
  ...A10_TRANSITIONS,
  ...A9_TRANSITIONS,
  ...ROW_41_TRANSITIONS,
];

/** Spec 002 §14 A10.2, set P: the states a buyer may cancel from (set E, `accepted`, `paid`). */
export const SET_P = [...SET_E, "accepted", "paid"] as const;

/** A6.6: the 28 transition events, which have rows. */
export const TRANSITION_EVENTS = [
  "order.authorised",
  "order.captured",
  "order.payment_failed",
  "order.abandoned",
  "order.routed",
  "assignment.accepted",
  "assignment.declined",
  "assignment.timed_out",
  "order.no_partner_available",
  "order.manual_reroute",
  "order.cancelled",
  "order.in_production",
  "order.substitution_proposed",
  "order.substitution_resolved",
  "order.out_for_delivery",
  "order.delivered",
  "order.delivery_failed",
  "order.redelivery_scheduled",
  "order.cancelled_refunded",
  "order.photo_uploaded",
  "order.closed",
  "order.disputed",
  "order.resolved",
  "order.refunded_partial",
  "order.refunded_full",
  "order.chargeback_opened",
  "order.chargeback_won",
  "order.chargeback_lost",
] as const;

/** A6.6 as amended by A7.2 and A11 (a): the 11 status-preserving events, which have no row. */
export const STATUS_PRESERVING_EVENTS = [
  "order.placed",
  "assignment.offered",
  "order.refund_requested",
  "customer.created",
  "recipient.created",
  "review.created",
  "partner.status_changed",
  "country.status_changed",
  // Spec 002 §14 A7.2 (spec 013, TASK-254): a declined payment attempt never changes a status.
  "order.payment_attempt_failed",
  // Spec 002 §14 A11 (a) (spec 021, TASK-494): the risk gate's hold and release.
  "order.risk_held",
  "order.risk_released",
] as const;

/** The one state an order is inserted in (spec 010 §5.1 A, `ORDER_INITIAL_STATUS`). */
export const INITIAL_STATUS = "placed";

/** A6.1: terminal = no row leads to a *different* state. Derived, for the test to compare. */
export function derivedTerminal(
  states: readonly StateRow[],
  transitions: readonly TransitionRow[],
): Map<string, boolean> {
  const leaves = new Set(
    transitions.filter((row) => row.to !== row.from).map((row) => row.from),
  );
  return new Map(states.map((state) => [state.key, !leaves.has(state.key)]));
}
