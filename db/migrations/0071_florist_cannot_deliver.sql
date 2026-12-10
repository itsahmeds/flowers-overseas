-- 0071_florist_cannot_deliver: a florist who accepted an order can hand it back before it leaves
-- the shop (spec 011 §14 A-orchestrator-2026-12-10h; spec 002 §14 A-orchestrator-2026-12-10i;
-- AC-38 to AC-40 of spec 011; TASK-629).
--
--   1. Row 41 of the machine: `order.no_partner_available` from `accepted`, `paid` and
--      `in_production`, for `partner` and `admin`. Three rows; no new event and no new state, so
--      the distinct transition events stay 28 and the table holds 83 rows (spec 002 AC-14).
--   2. `order_assignment.withdrawn_reason` accepts `florist_cannot_deliver`: the command withdraws
--      the florist's own assignment in the same transaction as row 41, so spec 016's inbox stage
--      and spec 030a's payouts read it as withdrawn.
--
-- No personal data: a status, an event name, actor classes and a reason code.
--
-- Rollback: `0071_florist_cannot_deliver.down.sql`, guarded by
-- `FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE`.

SET LOCAL ROLE app_owner;

INSERT INTO public.order_transition (from_status, event, to_status, allowed_actors) VALUES
  ('accepted', 'order.no_partner_available', 'no_partner_available', ARRAY['partner', 'admin']),
  ('paid', 'order.no_partner_available', 'no_partner_available', ARRAY['partner', 'admin']),
  ('in_production', 'order.no_partner_available', 'no_partner_available', ARRAY['partner', 'admin']);

ALTER TABLE public.order_assignment DROP CONSTRAINT order_assignment_withdrawn_reason_check;
ALTER TABLE public.order_assignment ADD CONSTRAINT order_assignment_withdrawn_reason_check CHECK (
  withdrawn_reason IN (
    'order_cancelled', 'payment_failed', 'refunded_full', 'chargeback_open', 'cancelled_refunded',
    'florist_cannot_deliver'
  )
);

RESET ROLE;
