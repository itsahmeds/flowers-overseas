-- 0070_credit_share_cap: the store-credit share stops at what Pay can take (spec 050 §14
-- A-orchestrator-2026-12-10j, AC-48; TASK-630).
--
--   guard               `REFERRALS_CREDIT_SHARE_ABOVE_CAP` when the stored share is above 7 500 bp;
--                       the migration changes nothing then. Lower the share in admin first.
--   check               `referral_programme_max_credit_share_bp_check` becomes `BETWEEN 1 AND 7500`,
--                       the same number as `MAX_CREDIT_SHARE_BP` in `src/config/referrals.ts`.
--                       Above it, credit after spec 047's largest percent code leaves a base total
--                       checkout cannot place. The default (5 000) is unchanged.

SET LOCAL ROLE app_owner;

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.referral_programme WHERE max_credit_share_bp > 7500) THEN
    RAISE EXCEPTION 'REFERRALS_CREDIT_SHARE_ABOVE_CAP: max_credit_share_bp is above 7500; lower it in admin first';
  END IF;
END
$guard$;

ALTER TABLE public.referral_programme
  DROP CONSTRAINT referral_programme_max_credit_share_bp_check,
  ADD CONSTRAINT referral_programme_max_credit_share_bp_check
    CHECK (max_credit_share_bp BETWEEN 1 AND 7500);

RESET ROLE;
