-- 0056_referrals: the referral programme and store credit (spec 050 §5.1; AC-1, AC-21, AC-36,
-- AC-46; TASK-484, TASK-485).
--
-- Numbered 0056 by the orchestrator (work order 2026-12-01 03:50): main ends at 0052; 0053 to 0055
-- are held by open branches.
--
--   A. `referral_programme` (one row) and `referral_setting` (one row per currency): the programme
--      as data, seeded with spec 050 §2.1's defaults. The three sold currencies are inserted into
--      `currency` first when absent (a fresh database has no seeded currency yet), so the seed rows
--      always land; an existing currency row is left as it is.
--   B. `referral_code`: one opaque 8-character Crockford base32 code per customer.
--   C. `referral`: one per friend purchase, amounts snapshotted at placement; the partial unique
--      index `referral_friend_once` gives a friend at most one live referral (AC-21).
--   D. `store_credit_grant` and `store_credit_movement`: the credit ledger, append-only
--      (`STORE_CREDIT_IMMUTABLE` outside the retention sweep), a grant's remaining amount always
--      between 0 and its amount at commit (`STORE_CREDIT_BALANCE_OUT_OF_RANGE`, AC-36), and the
--      view `store_credit_balance`.
--   E. `order_reduction`: the two reduction kinds this spec adds beside spec 047's
--      `order_discount` (spec 047 built one code per order as `order_discount`, so the generic
--      table of spec 050 §5.2 item 1 starts here with the two referral kinds). Each order line's
--      `discount_minor` carries its share of every reduction of the order; a deferred constraint
--      trigger holds `Σ discount_minor = order_discount + Σ order_reduction` per order
--      (`ORDER_REDUCTION_MISMATCH`).
--   F. `email_match_key(text)` and `customer.email_match_key`: case, `+tag` and Gmail dots folded.
--   G. `payment.card_fingerprint_hmac`: the HMAC-SHA256 of the provider's card fingerprint.
--   H. `checkout_draft`: the offer's code, "Remove offer" and "Keep my credit for later".
--   I. Flag `referrals.enabled` (global, off) and the retention rows.
--   J. RLS: every new table staff only (system and admin); audit on the admin-edited tables.
--
-- Money: every `*_minor` is `bigint` beside its currency; no float, no conversion.
-- Rollback: `0056_referrals.down.sql`, guarded by `REFERRALS_ROLLBACK_LIVE_ROWS`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. The programme and its amounts
 * ------------------------------------------------------------------------ */

CREATE TABLE public.referral_programme (
  id                           boolean     PRIMARY KEY DEFAULT true,
  credit_valid_months          smallint    NOT NULL DEFAULT 6,
  max_rewards_per_referrer     smallint    NOT NULL DEFAULT 10,
  max_credit_share_bp          integer     NOT NULL DEFAULT 5000,
  cookie_days                  smallint    NOT NULL DEFAULT 30,
  max_friend_uses_per_code_day smallint    NOT NULL DEFAULT 20,
  updated_by                   uuid        NULL,
  updated_at                   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_programme_id_check CHECK (id),
  CONSTRAINT referral_programme_updated_by_users_id_fk FOREIGN KEY (updated_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT referral_programme_credit_valid_months_check CHECK (credit_valid_months BETWEEN 1 AND 24),
  CONSTRAINT referral_programme_max_rewards_per_referrer_check CHECK (max_rewards_per_referrer BETWEEN 0 AND 100),
  CONSTRAINT referral_programme_max_credit_share_bp_check CHECK (max_credit_share_bp BETWEEN 1 AND 10000),
  CONSTRAINT referral_programme_cookie_days_check CHECK (cookie_days BETWEEN 1 AND 90),
  CONSTRAINT referral_programme_max_friend_uses_per_code_day_check CHECK (max_friend_uses_per_code_day BETWEEN 1 AND 1000)
);

COMMENT ON TABLE public.referral_programme IS
  'Spec 050 §5.1: the referral programme settings, one row, editable in admin.';

INSERT INTO public.referral_programme (id) VALUES (true);

CREATE TABLE public.referral_setting (
  currency_code   text        PRIMARY KEY,
  reward_minor    bigint      NOT NULL,
  min_order_minor bigint      NOT NULL,
  updated_by      uuid        NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_setting_currency_code_fk FOREIGN KEY (currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT referral_setting_updated_by_users_id_fk FOREIGN KEY (updated_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT referral_setting_currency_code_check CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT referral_setting_reward_minor_check CHECK (reward_minor > 0),
  CONSTRAINT referral_setting_min_order_check CHECK (min_order_minor > reward_minor)
);

COMMENT ON TABLE public.referral_setting IS
  'Spec 050 §5.1: the reward (the friend''s reduction and the referrer''s credit) and the minimum order per currency, integer minor units. Never per country (ADR-0006).';

INSERT INTO public.currency (code, minor_unit_exponent) VALUES
  ('GBP', 2), ('EUR', 2), ('PLN', 2)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.referral_setting (currency_code, reward_minor, min_order_minor) VALUES
  ('GBP', 500, 3000),
  ('EUR', 600, 3500),
  ('PLN', 2500, 15000);

/* ---------------------------------------------------------------------------
 * B. referral_code
 * ------------------------------------------------------------------------ */

CREATE TABLE public.referral_code (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id     uuid        NOT NULL,
  code            text        NOT NULL,
  currency_code   text        NOT NULL,
  status          text        NOT NULL DEFAULT 'active',
  disabled_reason text        NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_code_customer_id_key UNIQUE (customer_id),
  CONSTRAINT referral_code_code_key UNIQUE (code),
  CONSTRAINT referral_code_customer_id_fk FOREIGN KEY (customer_id)
    REFERENCES public.customer (id) ON DELETE RESTRICT,
  CONSTRAINT referral_code_currency_code_fk FOREIGN KEY (currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT referral_code_code_check CHECK (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  CONSTRAINT referral_code_status_check CHECK (status IN ('active', 'disabled')),
  CONSTRAINT referral_code_disabled_reason_check
    CHECK (disabled_reason IN ('erasure', 'admin_abuse', 'admin_other')),
  CONSTRAINT referral_code_disabled_check CHECK ((status = 'disabled') = (disabled_reason IS NOT NULL))
);

COMMENT ON TABLE public.referral_code IS
  'Spec 050 §5.1: one opaque code per customer (CSPRNG, Crockford base32), in the currency of their first paid purchase.';

CREATE TRIGGER referral_code_updated_at
  BEFORE UPDATE ON public.referral_code
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

/* ---------------------------------------------------------------------------
 * C. referral
 * ------------------------------------------------------------------------ */

CREATE TABLE public.referral (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_code_id       uuid        NOT NULL,
  referrer_customer_id   uuid        NOT NULL,
  friend_customer_id     uuid        NOT NULL,
  purchase_id            uuid        NOT NULL,
  mode                   text        NOT NULL,
  currency_code          text        NOT NULL,
  friend_reduction_minor bigint      NOT NULL,
  min_order_minor        bigint      NOT NULL,
  reward_minor           bigint      NOT NULL,
  reward_currency_code   text        NOT NULL,
  status                 text        NOT NULL DEFAULT 'pending',
  end_reason             text        NULL,
  signals                text[]      NOT NULL DEFAULT '{}',
  rewarded_at            timestamptz NULL,
  ended_at               timestamptz NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_purchase_id_key UNIQUE (purchase_id),
  CONSTRAINT referral_referral_code_id_fk FOREIGN KEY (referral_code_id)
    REFERENCES public.referral_code (id) ON DELETE RESTRICT,
  CONSTRAINT referral_referrer_customer_id_fk FOREIGN KEY (referrer_customer_id)
    REFERENCES public.customer (id) ON DELETE RESTRICT,
  CONSTRAINT referral_friend_customer_id_fk FOREIGN KEY (friend_customer_id)
    REFERENCES public.customer (id) ON DELETE RESTRICT,
  CONSTRAINT referral_purchase_fkey FOREIGN KEY (purchase_id, currency_code, mode)
    REFERENCES public.purchase (id, buyer_currency_code, mode) ON DELETE RESTRICT,
  CONSTRAINT referral_reward_currency_code_fk FOREIGN KEY (reward_currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT referral_mode_check CHECK (mode IN ('test', 'live')),
  CONSTRAINT referral_currency_code_check CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT referral_reward_currency_code_check CHECK (reward_currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT referral_friend_reduction_minor_check CHECK (friend_reduction_minor > 0),
  CONSTRAINT referral_min_order_minor_check CHECK (min_order_minor > 0),
  CONSTRAINT referral_reward_minor_check CHECK (reward_minor > 0),
  CONSTRAINT referral_status_check CHECK (status IN ('pending', 'rewarded', 'void', 'revoked')),
  CONSTRAINT referral_end_reason_check CHECK (end_reason IN (
    'purchase_not_paid', 'purchase_cancelled', 'below_minimum', 'chargeback',
    'self_referral_payment', 'repeat_card', 'referrer_cap', 'referrer_erased', 'admin')),
  CONSTRAINT referral_ended_check CHECK ((status IN ('void', 'revoked')) = (end_reason IS NOT NULL)),
  CONSTRAINT referral_signals_check CHECK (signals <@ ARRAY['same_recipient']::text[]),
  CONSTRAINT referral_not_self_check CHECK (referrer_customer_id <> friend_customer_id)
);

COMMENT ON TABLE public.referral IS
  'Spec 050 §5.1: one referral per friend purchase. Amounts are snapshotted at placement, so an admin edit never changes a promise.';

CREATE UNIQUE INDEX referral_friend_once
  ON public.referral USING btree (friend_customer_id)
  WHERE status IN ('pending', 'rewarded', 'revoked');
CREATE INDEX referral_referrer_customer_id_idx
  ON public.referral USING btree (referrer_customer_id);
CREATE INDEX referral_code_created_idx
  ON public.referral USING btree (referral_code_id, created_at);

CREATE TRIGGER referral_updated_at
  BEFORE UPDATE ON public.referral
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

/* ---------------------------------------------------------------------------
 * D. The credit ledger
 * ------------------------------------------------------------------------ */

CREATE TABLE public.store_credit_grant (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id            uuid        NOT NULL,
  mode                   text        NOT NULL,
  currency_code          text        NOT NULL,
  amount_minor           bigint      NOT NULL,
  source                 text        NOT NULL,
  referral_id            uuid        NULL,
  restored_from_order_id uuid        NULL,
  granted_at             timestamptz NOT NULL,
  expires_at             timestamptz NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_credit_grant_id_currency_code_key UNIQUE (id, currency_code),
  CONSTRAINT store_credit_grant_referral_id_key UNIQUE (referral_id),
  CONSTRAINT store_credit_grant_restored_from_order_id_key UNIQUE (restored_from_order_id),
  CONSTRAINT store_credit_grant_customer_id_fk FOREIGN KEY (customer_id)
    REFERENCES public.customer (id) ON DELETE RESTRICT,
  CONSTRAINT store_credit_grant_currency_code_fk FOREIGN KEY (currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT store_credit_grant_referral_id_fk FOREIGN KEY (referral_id)
    REFERENCES public.referral (id) ON DELETE RESTRICT,
  CONSTRAINT store_credit_grant_restored_from_order_id_fk FOREIGN KEY (restored_from_order_id)
    REFERENCES public."order" (id) ON DELETE RESTRICT,
  CONSTRAINT store_credit_grant_mode_check CHECK (mode IN ('test', 'live')),
  CONSTRAINT store_credit_grant_currency_code_check CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT store_credit_grant_amount_minor_check CHECK (amount_minor > 0),
  CONSTRAINT store_credit_grant_source_check CHECK (source IN ('referral', 'restore')),
  CONSTRAINT store_credit_grant_expiry_check CHECK (expires_at > granted_at),
  CONSTRAINT store_credit_grant_referral_check CHECK ((source = 'referral') = (referral_id IS NOT NULL)),
  CONSTRAINT store_credit_grant_restore_check CHECK ((source = 'restore') = (restored_from_order_id IS NOT NULL))
);

COMMENT ON TABLE public.store_credit_grant IS
  'Spec 050 §5.1: a lot of store credit with its own expiry. Append-only; never cash, never transferable.';

CREATE INDEX store_credit_grant_customer_idx
  ON public.store_credit_grant USING btree (customer_id, mode, currency_code, expires_at);

CREATE TABLE public.store_credit_movement (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id        uuid        NOT NULL,
  currency_code   text        NOT NULL,
  kind            text        NOT NULL,
  amount_minor    bigint      NOT NULL,
  order_id        uuid        NULL,
  purchase_id     uuid        NULL,
  actor           text        NOT NULL,
  idempotency_key text        NOT NULL,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_credit_movement_idempotency_key_key UNIQUE (idempotency_key),
  CONSTRAINT store_credit_movement_grant_fkey FOREIGN KEY (grant_id, currency_code)
    REFERENCES public.store_credit_grant (id, currency_code) ON DELETE RESTRICT,
  CONSTRAINT store_credit_movement_order_fkey FOREIGN KEY (order_id, currency_code)
    REFERENCES public."order" (id, buyer_currency_code) ON DELETE RESTRICT,
  CONSTRAINT store_credit_movement_purchase_id_fk FOREIGN KEY (purchase_id)
    REFERENCES public.purchase (id) ON DELETE RESTRICT,
  CONSTRAINT store_credit_movement_currency_code_check CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT store_credit_movement_kind_check CHECK (kind IN ('redeem', 'release', 'expire', 'revoke')),
  CONSTRAINT store_credit_movement_amount_minor_check CHECK (amount_minor <> 0),
  CONSTRAINT store_credit_movement_sign_check CHECK ((kind = 'release') = (amount_minor > 0)),
  CONSTRAINT store_credit_movement_order_check
    CHECK (kind NOT IN ('redeem', 'release') OR (order_id IS NOT NULL AND purchase_id IS NOT NULL)),
  CONSTRAINT store_credit_movement_actor_check CHECK (actor ~ '^[a-z][a-z_]*(:[a-z0-9_.-]+)?$'),
  CONSTRAINT store_credit_movement_idempotency_key_check CHECK (char_length(idempotency_key) BETWEEN 1 AND 200)
);

COMMENT ON TABLE public.store_credit_movement IS
  'Spec 050 §5.1: every change to a grant''s balance, append-only. Negative: redeem, expire, revoke; positive: release.';

CREATE INDEX store_credit_movement_grant_id_idx
  ON public.store_credit_movement USING btree (grant_id);
CREATE INDEX store_credit_movement_order_id_idx
  ON public.store_credit_movement USING btree (order_id) WHERE order_id IS NOT NULL;

CREATE FUNCTION public.store_credit_balance_check() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
AS $fn$
DECLARE
  v_amount    bigint;
  v_remaining bigint;
BEGIN
  SELECT g.amount_minor, g.amount_minor + coalesce(sum(m.amount_minor), 0)
    INTO v_amount, v_remaining
    FROM public.store_credit_grant g
    LEFT JOIN public.store_credit_movement m ON m.grant_id = g.id
   WHERE g.id = NEW.grant_id
   GROUP BY g.id;
  IF v_remaining < 0 OR v_remaining > v_amount THEN
    RAISE EXCEPTION 'STORE_CREDIT_BALANCE_OUT_OF_RANGE: grant % would hold %', NEW.grant_id, v_remaining
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$fn$;

COMMENT ON FUNCTION public.store_credit_balance_check() IS
  'Spec 050 §5.1: at commit, a grant''s remaining amount is between 0 and its amount (STORE_CREDIT_BALANCE_OUT_OF_RANGE).';

REVOKE EXECUTE ON FUNCTION public.store_credit_balance_check() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER store_credit_balance_check
  AFTER INSERT ON public.store_credit_movement
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.store_credit_balance_check();

CREATE FUNCTION public.store_credit_immutable() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
AS $fn$
BEGIN
  IF coalesce(current_setting('app.role', true), '') = 'system'
     AND coalesce(current_setting('app.audit_action', true), '') = 'retention.sweep' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION 'STORE_CREDIT_IMMUTABLE: % is append-only', TG_TABLE_NAME
    USING ERRCODE = 'check_violation';
END
$fn$;

COMMENT ON FUNCTION public.store_credit_immutable() IS
  'Spec 050 §5.1: the credit ledger is evidence; only the retention sweep deletes (STORE_CREDIT_IMMUTABLE).';

REVOKE EXECUTE ON FUNCTION public.store_credit_immutable() FROM PUBLIC;

CREATE TRIGGER store_credit_immutable
  BEFORE UPDATE OR DELETE ON public.store_credit_grant
  FOR EACH ROW EXECUTE FUNCTION public.store_credit_immutable();
CREATE TRIGGER store_credit_immutable
  BEFORE UPDATE OR DELETE ON public.store_credit_movement
  FOR EACH ROW EXECUTE FUNCTION public.store_credit_immutable();

CREATE VIEW public.store_credit_balance WITH (security_invoker = true) AS
  SELECT g.id AS grant_id,
         g.customer_id,
         g.mode,
         g.currency_code,
         g.source,
         g.amount_minor,
         g.amount_minor + coalesce(m.moved_minor, 0) AS remaining_minor,
         g.granted_at,
         g.expires_at
    FROM public.store_credit_grant g
    LEFT JOIN (
      SELECT grant_id, sum(amount_minor) AS moved_minor
        FROM public.store_credit_movement GROUP BY grant_id
    ) m ON m.grant_id = g.id;

REVOKE ALL ON public.store_credit_balance FROM app_web;
GRANT SELECT ON public.store_credit_balance TO app_web;

COMMENT ON VIEW public.store_credit_balance IS
  'Spec 050 §5.1: each grant''s remaining amount; available = Σ remaining of grants with expires_at > now() per (customer, mode, currency).';

/* ---------------------------------------------------------------------------
 * E. order_reduction
 * ------------------------------------------------------------------------ */

CREATE TABLE public.order_reduction (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid        NOT NULL,
  kind          text        NOT NULL,
  source_id     uuid        NOT NULL,
  amount_minor  bigint      NOT NULL,
  currency_code text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_reduction_order_id_kind_key UNIQUE (order_id, kind),
  CONSTRAINT order_reduction_order_fkey FOREIGN KEY (order_id, currency_code)
    REFERENCES public."order" (id, buyer_currency_code) ON DELETE RESTRICT,
  CONSTRAINT order_reduction_kind_check CHECK (kind IN ('referral_friend', 'store_credit')),
  CONSTRAINT order_reduction_amount_minor_check CHECK (amount_minor > 0),
  CONSTRAINT order_reduction_currency_code_check CHECK (currency_code ~ '^[A-Z]{3}$')
);

COMMENT ON TABLE public.order_reduction IS
  'Spec 050 §5.2 item 1: an order''s share of a referral reduction (the friend''s offer: source = referral id; store credit: source = the customer whose credit it is). The lines'' discount_minor carry the shares.';

CREATE FUNCTION public.order_reduction_total_check() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
AS $fn$
DECLARE
  v_lines      bigint;
  v_reductions bigint;
BEGIN
  SELECT coalesce(sum(discount_minor), 0) INTO v_lines
    FROM public.order_line WHERE order_id = NEW.order_id;
  SELECT coalesce((SELECT amount_minor FROM public.order_discount WHERE order_id = NEW.order_id), 0)
       + coalesce((SELECT sum(amount_minor) FROM public.order_reduction WHERE order_id = NEW.order_id), 0)
    INTO v_reductions;
  IF v_lines <> v_reductions THEN
    RAISE EXCEPTION 'ORDER_REDUCTION_MISMATCH: order % lines carry % of %', NEW.order_id, v_lines, v_reductions
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$fn$;

COMMENT ON FUNCTION public.order_reduction_total_check() IS
  'Spec 050 §5.2 item 1: at commit, an order''s lines carry exactly its discount plus its reductions (ORDER_REDUCTION_MISMATCH).';

REVOKE EXECUTE ON FUNCTION public.order_reduction_total_check() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER order_reduction_total_check
  AFTER INSERT ON public.order_reduction
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.order_reduction_total_check();

/* ---------------------------------------------------------------------------
 * F. email_match_key
 * ------------------------------------------------------------------------ */

CREATE FUNCTION public.email_match_key(email text) RETURNS text
  LANGUAGE plpgsql
  IMMUTABLE
  PARALLEL SAFE
  SET search_path = pg_catalog
AS $fn$
DECLARE
  v_email  text := lower(btrim(email));
  v_at     integer;
  v_local  text;
  v_domain text;
BEGIN
  IF v_email IS NULL THEN
    RETURN NULL;
  END IF;
  v_at := strpos(reverse(v_email), '@');
  IF v_at = 0 THEN
    RETURN v_email;
  END IF;
  v_local := left(v_email, length(v_email) - v_at);
  v_domain := right(v_email, v_at - 1);
  v_local := split_part(v_local, '+', 1);
  IF v_domain IN ('gmail.com', 'googlemail.com') THEN
    v_local := replace(v_local, '.', '');
    v_domain := 'gmail.com';
  END IF;
  RETURN v_local || '@' || v_domain;
END
$fn$;

COMMENT ON FUNCTION public.email_match_key(text) IS
  'Spec 050 §5.1: an email folded for "new customer" and "not the referrer": lower case, trimmed, no +tag, no dots in a Gmail local part, googlemail.com as gmail.com. Mirrored by emailMatchKey in src/modules/referrals.';

ALTER TABLE public.customer
  ADD COLUMN email_match_key text GENERATED ALWAYS AS (public.email_match_key(email_normalised)) STORED;
CREATE INDEX customer_email_match_key_idx ON public.customer USING btree (email_match_key);

/* ---------------------------------------------------------------------------
 * G. payment.card_fingerprint_hmac
 * ------------------------------------------------------------------------ */

ALTER TABLE public.payment ADD COLUMN card_fingerprint_hmac text NULL;
ALTER TABLE public.payment ADD CONSTRAINT payment_card_fingerprint_hmac_check
  CHECK (card_fingerprint_hmac ~ '^[0-9a-f]{64}$');
CREATE INDEX payment_card_fingerprint_hmac_idx ON public.payment USING btree (card_fingerprint_hmac)
  WHERE card_fingerprint_hmac IS NOT NULL;

COMMENT ON COLUMN public.payment.card_fingerprint_hmac IS
  'Spec 050 §5.1: HMAC-SHA256 (FINGERPRINT_HMAC_KEY) of the provider''s card fingerprint, never the raw value; nulled 13 months after capture.';

/* ---------------------------------------------------------------------------
 * H. checkout_draft
 * ------------------------------------------------------------------------ */

ALTER TABLE public.checkout_draft ADD COLUMN referral_code_id uuid NULL;
ALTER TABLE public.checkout_draft ADD COLUMN referral_removed boolean NOT NULL DEFAULT false;
ALTER TABLE public.checkout_draft ADD COLUMN keep_credit boolean NOT NULL DEFAULT false;
ALTER TABLE public.checkout_draft
  ADD CONSTRAINT checkout_draft_referral_code_id_fk FOREIGN KEY (referral_code_id)
    REFERENCES public.referral_code (id) ON DELETE SET NULL;

/* ---------------------------------------------------------------------------
 * I. Flag and retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('referrals.enabled', 'The referral programme (spec 050): new codes, invite cookies and friend offers. Off: referrals already placed are still rewarded and granted credit stays usable.', false);

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('referral_chain', 'referral', 'Art. 6(1)(b) programme terms', 1095, 'delete',
   'Spec 050 §5.1, §8: a referral and its credit grants and movements are deleted 36 months after the referral was created (a restore grant: after it was granted) once no grant of the chain has credit remaining.'),
  ('card_fingerprint_hmac', 'payment', 'Art. 6(1)(f) fraud prevention (Recital 47)', 395, 'pseudonymise',
   'Spec 050 §5.1: the card fingerprint HMAC is set null 13 months after capture.');

/* ---------------------------------------------------------------------------
 * J. RLS and audit
 * ------------------------------------------------------------------------ */

ALTER TABLE public.referral_programme ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_setting ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_credit_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_credit_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_reduction ENABLE ROW LEVEL SECURITY;

CREATE POLICY referral_programme_staff ON public.referral_programme FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY referral_setting_staff ON public.referral_setting FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY referral_code_staff ON public.referral_code FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY referral_staff ON public.referral FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY store_credit_grant_staff ON public.store_credit_grant FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY store_credit_movement_staff ON public.store_credit_movement FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY order_reduction_staff ON public.order_reduction FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());

CREATE TRIGGER referral_programme_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.referral_programme
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER referral_setting_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.referral_setting
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('currency_code');
CREATE TRIGGER referral_code_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.referral_code
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER referral_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.referral
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');

RESET ROLE;
