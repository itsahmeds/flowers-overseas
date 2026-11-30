-- 0052_subscriptions: monthly flowers, prepaid plans of 3, 6 or 12 deliveries (spec 049 §5.1;
-- AC-9, AC-12, AC-14, AC-27, AC-28; TASK-481).
--
--   A. `subscription`: the plan (what, for whom, how much, in which currency, under which terms).
--      Its status moves only through `subscriptionService.transition`: a BEFORE trigger allows an
--      insert at `pending_payment` only, and an update of `status` only while the transaction-local
--      switch `app.allow_subscription_status_write` is `on` (`SUBSCRIPTION_STATUS_OUTSIDE_SERVICE`).
--   B. `subscription_delivery`: each delivery's date, money share and VAT, fixed at purchase, and
--      the link to its order (`order_id UNIQUE`: one delivery, at most one order). A deferred
--      constraint trigger holds the deliveries of a plan at `deliveries_total` rows summing to
--      `total_minor` (`SUBSCRIPTION_DELIVERY_SUM`).
--   C. `subscription_transition`: legality as data (ADR-0009's pattern), four rows.
--   D. `subscription_event`: append-only history (`SUBSCRIPTION_EVENT_APPEND_ONLY`).
--   E. Spec 013's amendment, against the payment model of `0026`: a payment pays for a purchase
--      **or** a plan (`num_nonnulls(purchase_id, subscription_id) = 1`), one live payment per plan;
--      a refund names a plan instead of a purchase when it draws on a plan's payment (its order is
--      then the plan delivery's, or none for scheduled deliveries refunded together).
--   F. `"order".funding` (`payment` or `subscription`), and `PAYMENT_FOR_PLAN_ORDER`: no payment
--      for a purchase holding a plan-funded order, so a plan delivery is never charged again.
--   G. `checkout_draft.kind`, `plan_deliveries`, `subscription_id` (one draft, at most one plan);
--      `product.plan_eligible`.
--   H. Retention rows `subscription_recipient` and `subscription_unpaid`; flags
--      `subscriptions.open` (per country, off) and `subscriptions.materialise` (global, on).
--   I. RLS: the four new tables are staff only (system and admin).
--
-- Rollback: `0052_subscriptions.down.sql`, guarded by `SUBSCRIPTION_ROLLBACK_LIVE`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. subscription
 * ------------------------------------------------------------------------ */

CREATE TABLE public.subscription (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode                   text        NOT NULL,
  status                 text        NOT NULL,
  locale_code            text        NOT NULL,
  destination_country_id uuid        NOT NULL,
  product_id             uuid        NOT NULL,
  tier_key               text        NOT NULL,
  deliveries_total       smallint    NOT NULL,
  per_delivery_minor     bigint      NOT NULL,
  total_minor            bigint      NOT NULL,
  currency_code          char(3)     NOT NULL,
  discount_bp            integer     NOT NULL DEFAULT 0,
  fx_rate_snapshot       jsonb       NOT NULL,
  supply_model           text        NOT NULL,
  customer_id            uuid        NOT NULL,
  recipient_id           uuid        NOT NULL,
  buyer_snapshot         jsonb       NOT NULL,
  recipient_snapshot     jsonb       NULL,
  card                   jsonb       NULL,
  terms_version          text        NULL,
  public_token           text        NOT NULL DEFAULT translate(rtrim(encode(substring(
      sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())) FROM 1 FOR 16),
      'base64'), '='), '+/', '-_'),
  token_version          smallint    NOT NULL DEFAULT 1,
  created_at             timestamptz NOT NULL DEFAULT now(),
  paid_at                timestamptz NULL,
  cancelled_at           timestamptz NULL,
  completed_at           timestamptz NULL,
  expired_at             timestamptz NULL,
  redacted_at            timestamptz NULL,
  CONSTRAINT subscription_mode_check CHECK (mode IN ('test', 'live')),
  CONSTRAINT subscription_status_check CHECK (status IN (
    'pending_payment', 'active', 'completed', 'cancelled', 'expired')),
  CONSTRAINT subscription_deliveries_total_check CHECK (deliveries_total IN (3, 6, 12)),
  CONSTRAINT subscription_per_delivery_minor_check CHECK (per_delivery_minor > 0),
  CONSTRAINT subscription_total_check CHECK (total_minor = per_delivery_minor * deliveries_total),
  CONSTRAINT subscription_discount_bp_check CHECK (discount_bp BETWEEN 0 AND 5000),
  CONSTRAINT subscription_supply_model_check CHECK (supply_model IN ('principal', 'agent')),
  CONSTRAINT subscription_terms_check CHECK (mode <> 'live' OR terms_version IS NOT NULL),
  CONSTRAINT subscription_public_token_check CHECK (public_token ~ '^[A-Za-z0-9_-]{22}$'),
  CONSTRAINT subscription_public_token_key UNIQUE (public_token),
  CONSTRAINT subscription_token_version_check CHECK (token_version >= 1),
  CONSTRAINT subscription_id_currency_code_key UNIQUE (id, currency_code),
  CONSTRAINT subscription_locale_code_fk FOREIGN KEY (locale_code)
    REFERENCES public.locale (code) ON DELETE RESTRICT,
  CONSTRAINT subscription_destination_country_id_fk FOREIGN KEY (destination_country_id)
    REFERENCES public.country (id) ON DELETE RESTRICT,
  CONSTRAINT subscription_product_id_fk FOREIGN KEY (product_id)
    REFERENCES public.product (id) ON DELETE RESTRICT,
  CONSTRAINT subscription_currency_code_fk FOREIGN KEY (currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT subscription_customer_id_fk FOREIGN KEY (customer_id)
    REFERENCES public.customer (id) ON DELETE RESTRICT,
  CONSTRAINT subscription_recipient_id_fk FOREIGN KEY (recipient_id)
    REFERENCES public.recipient (id) ON DELETE RESTRICT
);

CREATE INDEX subscription_status_idx ON public.subscription USING btree (status);
CREATE INDEX subscription_customer_id_idx ON public.subscription USING btree (customer_id);

COMMENT ON TABLE public.subscription IS
  'Spec 049 §5.1: a prepaid monthly-flowers plan; one charge, no renewal. Status moves only through subscriptionService.transition.';

CREATE FUNCTION public.subscription_status_guard() RETURNS trigger
  LANGUAGE plpgsql
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending_payment' THEN
      RAISE EXCEPTION 'SUBSCRIPTION_STATUS_OUTSIDE_SERVICE: a plan is created at pending_payment, not %',
        NEW.status USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF coalesce(current_setting('app.allow_subscription_status_write', true), '') <> 'on' THEN
    RAISE EXCEPTION 'SUBSCRIPTION_STATUS_OUTSIDE_SERVICE: subscription.status changes only through subscriptionService.transition'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER subscription_status_guard
  BEFORE INSERT OR UPDATE OF status ON public.subscription
  FOR EACH ROW EXECUTE FUNCTION public.subscription_status_guard();

/* ---------------------------------------------------------------------------
 * B. subscription_delivery
 * ------------------------------------------------------------------------ */

CREATE TABLE public.subscription_delivery (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid        NOT NULL,
  seq             smallint    NOT NULL,
  scheduled_date  date        NOT NULL,
  original_date   date        NOT NULL,
  status          text        NOT NULL DEFAULT 'scheduled',
  order_id        uuid        NULL,
  amount_minor    bigint      NOT NULL,
  currency_code   char(3)     NOT NULL,
  vat_breakdown   jsonb       NOT NULL,
  refund_id       uuid        NULL,
  cancelled_at    timestamptz NULL,
  CONSTRAINT subscription_delivery_seq_check CHECK (seq BETWEEN 1 AND 12),
  CONSTRAINT subscription_delivery_status_check CHECK (status IN ('scheduled', 'materialised', 'cancelled')),
  CONSTRAINT subscription_delivery_order_check CHECK ((status = 'materialised') = (order_id IS NOT NULL)),
  CONSTRAINT subscription_delivery_cancelled_check CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CONSTRAINT subscription_delivery_amount_minor_check CHECK (amount_minor > 0),
  CONSTRAINT subscription_delivery_vat_breakdown_check CHECK (jsonb_typeof(vat_breakdown) = 'array'),
  CONSTRAINT subscription_delivery_order_id_key UNIQUE (order_id),
  CONSTRAINT subscription_delivery_subscription_id_seq_key UNIQUE (subscription_id, seq),
  CONSTRAINT subscription_delivery_subscription_id_scheduled_date_key UNIQUE (subscription_id, scheduled_date),
  CONSTRAINT subscription_delivery_subscription_fk FOREIGN KEY (subscription_id, currency_code)
    REFERENCES public.subscription (id, currency_code) ON DELETE RESTRICT,
  CONSTRAINT subscription_delivery_order_id_fk FOREIGN KEY (order_id)
    REFERENCES public."order" (id) ON DELETE RESTRICT,
  CONSTRAINT subscription_delivery_refund_id_fk FOREIGN KEY (refund_id)
    REFERENCES public.refund (id) ON DELETE RESTRICT
);

CREATE INDEX subscription_delivery_due_idx ON public.subscription_delivery USING btree (scheduled_date)
  WHERE status = 'scheduled';

COMMENT ON TABLE public.subscription_delivery IS
  'Spec 049 §5.1: one delivery of a plan: its date (and the date first scheduled), its money share and VAT fixed at purchase, and its order once materialised.';

CREATE FUNCTION public.subscription_delivery_sum() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $fn$
DECLARE
  plan_id uuid;
  expected_count smallint;
  expected_total bigint;
  found_count bigint;
  found_total bigint;
BEGIN
  IF TG_TABLE_NAME = 'subscription' THEN
    plan_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    plan_id := OLD.subscription_id;
  ELSE
    plan_id := NEW.subscription_id;
  END IF;
  SELECT s.deliveries_total, s.total_minor INTO expected_count, expected_total
  FROM public.subscription s WHERE s.id = plan_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT count(*), coalesce(sum(d.amount_minor), 0) INTO found_count, found_total
  FROM public.subscription_delivery d WHERE d.subscription_id = plan_id;
  IF found_count <> expected_count OR found_total <> expected_total THEN
    RAISE EXCEPTION 'SUBSCRIPTION_DELIVERY_SUM: % deliveries summing to % for a plan of % deliveries and %',
      found_count, found_total, expected_count, expected_total
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.subscription_delivery_sum() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER subscription_delivery_sum
  AFTER INSERT OR UPDATE OF amount_minor, subscription_id OR DELETE ON public.subscription_delivery
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.subscription_delivery_sum();

CREATE CONSTRAINT TRIGGER subscription_delivery_sum
  AFTER INSERT ON public.subscription
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.subscription_delivery_sum();

/* ---------------------------------------------------------------------------
 * C. subscription_transition
 * ------------------------------------------------------------------------ */

CREATE TABLE public.subscription_transition (
  from_status    text   NOT NULL,
  event          text   NOT NULL,
  to_status      text   NOT NULL,
  allowed_actors text[] NOT NULL,
  CONSTRAINT subscription_transition_pkey PRIMARY KEY (from_status, event),
  CONSTRAINT subscription_transition_allowed_actors_check CHECK (cardinality(allowed_actors) > 0)
);

INSERT INTO public.subscription_transition (from_status, event, to_status, allowed_actors) VALUES
  ('pending_payment', 'subscription.paid', 'active', ARRAY['system']),
  ('pending_payment', 'subscription.expired', 'expired', ARRAY['system']),
  ('active', 'subscription.completed', 'completed', ARRAY['system']),
  ('active', 'subscription.cancelled', 'cancelled', ARRAY['buyer', 'admin']);

/* ---------------------------------------------------------------------------
 * D. subscription_event
 * ------------------------------------------------------------------------ */

CREATE TABLE public.subscription_event (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid        NOT NULL,
  seq             integer     NOT NULL,
  type            text        NOT NULL,
  from_status     text        NULL,
  to_status       text        NULL,
  actor           text        NOT NULL,
  payload         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscription_event_subscription_id_seq_key UNIQUE (subscription_id, seq),
  CONSTRAINT subscription_event_type_check CHECK (type IN (
    'subscription.paid', 'subscription.expired', 'subscription.completed', 'subscription.cancelled',
    'delivery.materialised', 'delivery.rescheduled', 'delivery.cancelled', 'delivery.refunded')),
  CONSTRAINT subscription_event_subscription_id_fk FOREIGN KEY (subscription_id)
    REFERENCES public.subscription (id) ON DELETE RESTRICT
);

CREATE FUNCTION public.subscription_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'SUBSCRIPTION_EVENT_APPEND_ONLY: subscription_event is append-only; % is refused', TG_OP
    USING ERRCODE = 'check_violation';
END
$fn$;

CREATE TRIGGER subscription_event_append_only
  BEFORE UPDATE OR DELETE ON public.subscription_event
  FOR EACH ROW EXECUTE FUNCTION public.subscription_event_append_only();

/* ---------------------------------------------------------------------------
 * E. payment and refund: a plan's one charge
 * ------------------------------------------------------------------------ */

ALTER TABLE public.payment ALTER COLUMN purchase_id DROP NOT NULL;
ALTER TABLE public.payment ADD COLUMN subscription_id uuid NULL;
ALTER TABLE public.payment
  ADD CONSTRAINT payment_subject_check CHECK (num_nonnulls(purchase_id, subscription_id) = 1);
ALTER TABLE public.payment
  ADD CONSTRAINT payment_subscription_fkey FOREIGN KEY (subscription_id, currency_code)
    REFERENCES public.subscription (id, currency_code) ON DELETE RESTRICT;
ALTER TABLE public.payment
  ADD CONSTRAINT payment_id_subscription_id_key UNIQUE (id, subscription_id);
CREATE UNIQUE INDEX payment_one_live_per_subscription_idx
  ON public.payment USING btree (subscription_id)
  WHERE subscription_id IS NOT NULL AND status NOT IN ('cancelled', 'failed');

COMMENT ON COLUMN public.payment.subscription_id IS
  'Spec 049 §5.1: the prepaid plan this payment pays for, in its currency; a payment pays for a purchase or a plan, never both.';

ALTER TABLE public.refund ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE public.refund ALTER COLUMN purchase_id DROP NOT NULL;
ALTER TABLE public.refund ADD COLUMN subscription_id uuid NULL;
ALTER TABLE public.refund
  ADD CONSTRAINT refund_subject_check CHECK (
    (subscription_id IS NULL AND order_id IS NOT NULL AND purchase_id IS NOT NULL)
    OR (subscription_id IS NOT NULL AND purchase_id IS NULL));
ALTER TABLE public.refund
  ADD CONSTRAINT refund_payment_subscription_fkey FOREIGN KEY (payment_id, subscription_id)
    REFERENCES public.payment (id, subscription_id) ON DELETE RESTRICT;
CREATE INDEX refund_subscription_id_idx ON public.refund USING btree (subscription_id)
  WHERE subscription_id IS NOT NULL;

COMMENT ON COLUMN public.refund.subscription_id IS
  'Spec 049 §5.1: the plan whose payment this refund draws on; order_id is then the refunded delivery''s order, or null for scheduled deliveries refunded together.';

/* ---------------------------------------------------------------------------
 * F. "order".funding and PAYMENT_FOR_PLAN_ORDER
 * ------------------------------------------------------------------------ */

ALTER TABLE public."order" ADD COLUMN funding text NOT NULL DEFAULT 'payment';
ALTER TABLE public."order"
  ADD CONSTRAINT order_funding_check CHECK (funding IN ('payment', 'subscription'));

COMMENT ON COLUMN public."order".funding IS
  'Spec 049 §5.1: payment for an order its buyer paid for; subscription for a monthly-flowers delivery paid with its plan.';

CREATE FUNCTION public.payment_for_plan_order() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $fn$
BEGIN
  IF NEW.purchase_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public."order" o
    WHERE o.purchase_id = NEW.purchase_id AND o.funding = 'subscription'
  ) THEN
    RAISE EXCEPTION 'PAYMENT_FOR_PLAN_ORDER: a monthly-flowers delivery is paid with its plan'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.payment_for_plan_order() FROM PUBLIC;

CREATE TRIGGER payment_for_plan_order
  BEFORE INSERT ON public.payment
  FOR EACH ROW EXECUTE FUNCTION public.payment_for_plan_order();

/* ---------------------------------------------------------------------------
 * G. checkout_draft and product
 * ------------------------------------------------------------------------ */

ALTER TABLE public.checkout_draft ADD COLUMN kind text NOT NULL DEFAULT 'order';
ALTER TABLE public.checkout_draft ADD COLUMN plan_deliveries smallint NULL;
ALTER TABLE public.checkout_draft ADD COLUMN subscription_id uuid NULL;
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_kind_check CHECK (kind IN ('order', 'subscription'));
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_plan_deliveries_check CHECK (plan_deliveries IN (3, 6, 12));
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_plan_check CHECK ((kind = 'subscription') = (plan_deliveries IS NOT NULL));
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_subscription_id_key UNIQUE (subscription_id);
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_subscription_id_fk FOREIGN KEY (subscription_id)
    REFERENCES public.subscription (id) ON DELETE RESTRICT;

ALTER TABLE public.product ADD COLUMN plan_eligible boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.product.plan_eligible IS
  'Spec 049 §2: the product a destination''s monthly-flowers plan sells.';

/* ---------------------------------------------------------------------------
 * H. Retention and flags
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('subscription_recipient', 'subscription', 'Art. 6(1)(f) legitimate interest (recipient)', 90, 'pseudonymise',
   'Spec 049 §5.1, plan/07 §1.3: the recipient snapshot and card of a plan are pseudonymised 90 days after the later of its last delivery date and its cancellation; the buyer snapshot follows the 3-year buyer rule.'),
  ('subscription_unpaid', 'subscription', 'Art. 6(1)(b) (no contract formed)', 7, 'pseudonymise',
   'Spec 049 §5.1: an unpaid plan''s recipient snapshot, card and buyer snapshot are pseudonymised 7 days after it expired.');

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('subscriptions.open', 'Monthly flowers are sold for a destination country (spec 049): the plan page and the plan checkout. Off: the page answers 404; paid plans keep delivering.', false),
  ('subscriptions.materialise', 'Monthly-flowers deliveries become orders 7 days ahead (spec 049). Off delays paid deliveries: only with the founder''s say.', true);

/* ---------------------------------------------------------------------------
 * I. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_transition ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_event ENABLE ROW LEVEL SECURITY;

CREATE POLICY subscription_staff ON public.subscription FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY subscription_delivery_staff ON public.subscription_delivery FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY subscription_transition_staff ON public.subscription_transition FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY subscription_event_staff ON public.subscription_event FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());

RESET ROLE;
