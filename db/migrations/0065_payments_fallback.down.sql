-- Rollback of 0065_payments_fallback (spec 014 §5.1 "Rollback"; AC-27; TASK-501).
--
-- Guard first: a live Airwallex payment or inbox row is part of the accounting record (plan/07
-- §10), so the rollback raises FALLBACK_ROLLBACK_LIVE_ROWS and changes nothing. Otherwise, in
-- reverse order: the index; the two flags' scope rows and rows; test-mode Airwallex rows in key
-- order (refund, payment_dispute, payment, webhook_inbox); 0017's Stripe field check; both
-- provider checks as they were before 0065.

SET LOCAL ROLE app_owner;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payment WHERE provider = 'airwallex' AND livemode)
     OR EXISTS (SELECT 1 FROM public.webhook_inbox
                 WHERE provider = 'airwallex' AND livemode IS TRUE) THEN
    RAISE EXCEPTION 'FALLBACK_ROLLBACK_LIVE_ROWS'
      USING HINT = 'a live Airwallex payment or webhook row exists; 0065 stays applied';
  END IF;
END
$$;

DROP INDEX IF EXISTS public.payment_provider_created_at_idx;

DELETE FROM public.feature_flag_scope
 WHERE flag_key IN ('payments.airwallex', 'payments.fallback');
DELETE FROM public.feature_flag
 WHERE key IN ('payments.airwallex', 'payments.fallback');

DELETE FROM public.refund
 WHERE payment_id IN (SELECT id FROM public.payment WHERE provider = 'airwallex');
DELETE FROM public.payment_dispute
 WHERE payment_id IN (SELECT id FROM public.payment WHERE provider = 'airwallex');
DELETE FROM public.payment WHERE provider = 'airwallex';
DELETE FROM public.webhook_inbox WHERE provider = 'airwallex';

ALTER TABLE public.webhook_inbox DROP CONSTRAINT IF EXISTS webhook_inbox_card_provider_fields_check;
ALTER TABLE public.webhook_inbox ADD CONSTRAINT webhook_inbox_stripe_fields_check CHECK (
  provider <> 'stripe' OR (livemode IS NOT NULL AND event_type IS NOT NULL)
);

ALTER TABLE public.webhook_inbox DROP CONSTRAINT webhook_inbox_provider_check;
ALTER TABLE public.webhook_inbox ADD CONSTRAINT webhook_inbox_provider_check CHECK (
  provider IN ('stripe', 'mollie', 'resend')
);

ALTER TABLE public.payment DROP CONSTRAINT payment_provider_check;
ALTER TABLE public.payment ADD CONSTRAINT payment_provider_check CHECK (
  provider IN ('stripe', 'mollie')
);

RESET ROLE;
