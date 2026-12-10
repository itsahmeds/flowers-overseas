-- Rollback of 0070_credit_share_cap (spec 050 §14 A-orchestrator-2026-12-10j, AC-48; TASK-630):
-- the store-credit share's `CHECK` goes back to `BETWEEN 1 AND 10000`, as `0056` made it. No row
-- changes. Roll the code back first: the admin save would otherwise still refuse above 7 500.

SET LOCAL ROLE app_owner;

ALTER TABLE public.referral_programme
  DROP CONSTRAINT referral_programme_max_credit_share_bp_check,
  ADD CONSTRAINT referral_programme_max_credit_share_bp_check
    CHECK (max_credit_share_bp BETWEEN 1 AND 10000);

RESET ROLE;
