-- 0065_payments_fallback: Airwallex as the fallback card processor (spec 014 §5.1 items 1 to 5,
-- §12 "Migration order"; AC-27; TASK-501).
--
-- After `0017_payments_a7` and spec 013's lifecycle task, as §12 asks. No new table, no change to
-- `order_status`, `order_transition` or any order column.
--
--   1. `payment.provider` may be `airwallex`; `UNIQUE (provider_ref)` stays.
--   2. `webhook_inbox.provider` is main's set (`stripe`, `mollie`, `resend` from `0030`) plus
--      `airwallex`.
--   3. `webhook_inbox_stripe_fields_check` (0017) becomes `webhook_inbox_card_provider_fields_check`:
--      a Stripe or Airwallex event always has its mode and type; Resend's rows stay free of both.
--   4. Two flags, both off: `payments.airwallex` (global kill switch) and `payments.fallback`
--      (country scope rows, by destination; written in admin, never here).
--   5. `payment_provider_created_at_idx` for the ledger check and the silence monitor.
--
-- `payment_balance_txn.provider` keeps its own set: spec 030b's balance facts are Stripe's.
--
-- Rollback: `0065_payments_fallback.down.sql` refuses while a live Airwallex row exists.

SET LOCAL ROLE app_owner;

ALTER TABLE public.payment DROP CONSTRAINT payment_provider_check;
ALTER TABLE public.payment ADD CONSTRAINT payment_provider_check CHECK (
  provider IN ('stripe', 'mollie', 'airwallex')
);

ALTER TABLE public.webhook_inbox DROP CONSTRAINT webhook_inbox_provider_check;
ALTER TABLE public.webhook_inbox ADD CONSTRAINT webhook_inbox_provider_check CHECK (
  provider IN ('stripe', 'mollie', 'airwallex', 'resend')
);

ALTER TABLE public.webhook_inbox DROP CONSTRAINT webhook_inbox_stripe_fields_check;
ALTER TABLE public.webhook_inbox ADD CONSTRAINT webhook_inbox_card_provider_fields_check CHECK (
  provider NOT IN ('stripe', 'airwallex') OR (livemode IS NOT NULL AND event_type IS NOT NULL)
);

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('payments.airwallex', 'Airwallex may take new payments (spec 014). Off stops new Airwallex payments only; Airwallex payments already taken keep reconciling and refunding.', false),
  ('payments.fallback', 'New checkouts to this destination pay through Airwallex instead of Stripe (spec 014). Country scope by destination; only with payments.airwallex on.', false)
ON CONFLICT (key) DO NOTHING;

CREATE INDEX payment_provider_created_at_idx ON public.payment (provider, created_at);

RESET ROLE;
