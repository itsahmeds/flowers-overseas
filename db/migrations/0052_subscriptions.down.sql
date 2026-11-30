-- Rollback of 0052_subscriptions (spec 049 §5.1 "Rollback guard"; AC-27; TASK-481).
--
-- Guarded first, changing nothing on a refusal:
--   - `SUBSCRIPTION_ROLLBACK_LIVE` when any plan is `live` or any live payment pays for a plan: a
--     real plan is an accounting record (spec 013 §5.1's rule); after the first live plan the
--     rollback is the `subscriptions.open` flag (spec 049 §12);
--   - `SUBSCRIPTION_ROLLBACK_IN_USE` when a test plan's payment, refund or plan-funded order is
--     still present: dropping the columns would leave a plan delivery looking like an unpaid order.
-- Then everything `0052` added is dropped in reverse order. Roll the code back first.

SET LOCAL ROLE app_owner;

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscription WHERE mode = 'live')
     OR EXISTS (SELECT 1 FROM public.payment WHERE subscription_id IS NOT NULL AND livemode) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_ROLLBACK_LIVE: a live monthly-flowers plan exists; turn subscriptions.open off instead';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment WHERE subscription_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.refund WHERE subscription_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public."order" WHERE funding = 'subscription') THEN
    RAISE EXCEPTION 'SUBSCRIPTION_ROLLBACK_IN_USE: test plan payments, refunds or plan-funded orders exist';
  END IF;
END
$guard$;

DELETE FROM public.feature_flag_scope WHERE flag_key IN ('subscriptions.open', 'subscriptions.materialise');
DELETE FROM public.feature_flag WHERE key IN ('subscriptions.open', 'subscriptions.materialise');
DELETE FROM public.retention_policy WHERE key IN ('subscription_recipient', 'subscription_unpaid');

ALTER TABLE public.product DROP COLUMN IF EXISTS plan_eligible;

ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_subscription_id_fk;
ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_subscription_id_key;
ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_plan_check;
ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_plan_deliveries_check;
ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_kind_check;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS subscription_id;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS plan_deliveries;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS kind;

DROP TRIGGER IF EXISTS payment_for_plan_order ON public.payment;
DROP FUNCTION IF EXISTS public.payment_for_plan_order();
ALTER TABLE public."order" DROP CONSTRAINT IF EXISTS order_funding_check;
ALTER TABLE public."order" DROP COLUMN IF EXISTS funding;

DROP INDEX IF EXISTS public.refund_subscription_id_idx;
ALTER TABLE public.refund DROP CONSTRAINT IF EXISTS refund_payment_subscription_fkey;
ALTER TABLE public.refund DROP CONSTRAINT IF EXISTS refund_subject_check;
ALTER TABLE public.refund DROP COLUMN IF EXISTS subscription_id;
ALTER TABLE public.refund ALTER COLUMN purchase_id SET NOT NULL;
ALTER TABLE public.refund ALTER COLUMN order_id SET NOT NULL;

DROP INDEX IF EXISTS public.payment_one_live_per_subscription_idx;
ALTER TABLE public.payment DROP CONSTRAINT IF EXISTS payment_id_subscription_id_key;
ALTER TABLE public.payment DROP CONSTRAINT IF EXISTS payment_subscription_fkey;
ALTER TABLE public.payment DROP CONSTRAINT IF EXISTS payment_subject_check;
ALTER TABLE public.payment DROP COLUMN IF EXISTS subscription_id;
ALTER TABLE public.payment ALTER COLUMN purchase_id SET NOT NULL;

DROP TABLE IF EXISTS public.subscription_event;
DROP FUNCTION IF EXISTS public.subscription_event_append_only();
DROP TABLE IF EXISTS public.subscription_transition;
DROP TABLE IF EXISTS public.subscription_delivery;
DROP TABLE IF EXISTS public.subscription;
DROP FUNCTION IF EXISTS public.subscription_delivery_sum();
DROP FUNCTION IF EXISTS public.subscription_status_guard();

RESET ROLE;
