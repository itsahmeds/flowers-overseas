-- Rollback of 0056_referrals (spec 050 §5.1 "Down file, guard first"; AC-46; TASK-484).
--
-- Guarded first, changing nothing on a refusal: `REFERRALS_ROLLBACK_LIVE_ROWS` when any referral,
-- credit grant or order reduction is `live` (live credit is a promise to customers; switch the
-- programme off instead). Otherwise the `test` reductions go with their table, and everything
-- `0056` added is dropped in reverse order. The currency rows `0056` may have inserted stay: the
-- seed owns them. Roll the code back first.

SET LOCAL ROLE app_owner;

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.referral WHERE mode = 'live')
     OR EXISTS (SELECT 1 FROM public.store_credit_grant WHERE mode = 'live')
     OR EXISTS (SELECT 1 FROM public.order_reduction r
                  JOIN public."order" o ON o.id = r.order_id WHERE o.mode = 'live') THEN
    RAISE EXCEPTION 'REFERRALS_ROLLBACK_LIVE_ROWS: live referrals or store credit exist; turn referrals.enabled off instead';
  END IF;
END
$guard$;

DELETE FROM public.retention_policy WHERE key IN ('referral_chain', 'card_fingerprint_hmac');
DELETE FROM public.feature_flag_scope WHERE flag_key = 'referrals.enabled';
DELETE FROM public.feature_flag WHERE key = 'referrals.enabled';

ALTER TABLE public.checkout_draft DROP CONSTRAINT IF EXISTS checkout_draft_referral_code_id_fk;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS keep_credit;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS referral_removed;
ALTER TABLE public.checkout_draft DROP COLUMN IF EXISTS referral_code_id;

DROP INDEX IF EXISTS public.payment_card_fingerprint_hmac_idx;
ALTER TABLE public.payment DROP CONSTRAINT IF EXISTS payment_card_fingerprint_hmac_check;
ALTER TABLE public.payment DROP COLUMN IF EXISTS card_fingerprint_hmac;

DROP INDEX IF EXISTS public.customer_email_match_key_idx;
ALTER TABLE public.customer DROP COLUMN IF EXISTS email_match_key;
DROP FUNCTION IF EXISTS public.email_match_key(text);

DROP TABLE IF EXISTS public.order_reduction;
DROP FUNCTION IF EXISTS public.order_reduction_total_check();

DROP VIEW IF EXISTS public.store_credit_balance;
DROP TABLE IF EXISTS public.store_credit_movement;
DROP TABLE IF EXISTS public.store_credit_grant;
DROP FUNCTION IF EXISTS public.store_credit_immutable();
DROP FUNCTION IF EXISTS public.store_credit_balance_check();

DROP TABLE IF EXISTS public.referral;
DROP TABLE IF EXISTS public.referral_code;
DROP TABLE IF EXISTS public.referral_setting;
DROP TABLE IF EXISTS public.referral_programme;

RESET ROLE;
