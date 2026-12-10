-- Rollback of 0071_florist_cannot_deliver (spec 011 §14 A-orchestrator-2026-12-10h; TASK-629).
--
-- Guard first. If any `order_event` records `order.no_partner_available` from `accepted`, `paid`
-- or `in_production` (row 41), the history would hold a transition the table no longer allows;
-- if any assignment is withdrawn with `florist_cannot_deliver`, the narrowed CHECK would refuse
-- it. Either way this file raises `FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE`; the runner wraps the
-- file in one transaction, so nothing below runs and nothing changes.
--
-- Otherwise: the CHECK back to spec 016's five reasons, then row 41's three rows deleted.

SET LOCAL ROLE app_owner;

DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.order_event
    WHERE type = 'order.no_partner_available'
      AND from_status IN ('accepted', 'paid', 'in_production')
  ) OR EXISTS (
    SELECT 1 FROM public.order_assignment WHERE withdrawn_reason = 'florist_cannot_deliver'
  ) THEN
    RAISE EXCEPTION 'FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE: a florist handed an order back; 0071_florist_cannot_deliver is not rolled back'
      USING ERRCODE = 'restrict_violation';
  END IF;
END
$guard$;

ALTER TABLE public.order_assignment DROP CONSTRAINT order_assignment_withdrawn_reason_check;
ALTER TABLE public.order_assignment ADD CONSTRAINT order_assignment_withdrawn_reason_check CHECK (
  withdrawn_reason IN (
    'order_cancelled', 'payment_failed', 'refunded_full', 'chargeback_open', 'cancelled_refunded'
  )
);

DELETE FROM public.order_transition
WHERE event = 'order.no_partner_available'
  AND from_status IN ('accepted', 'paid', 'in_production');

RESET ROLE;
