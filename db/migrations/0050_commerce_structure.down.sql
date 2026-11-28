-- Rollback of 0050_commerce_structure (spec 004 §14 A-founder-2026-10-24a "Data model (§5.1)";
-- TASK-395).
--
-- Drops `waitlist_signup` (its policies go with it), its three retention rows,
-- `product.core_rank` and `country.sort_weight`. Roll the code back first.

SET LOCAL ROLE app_owner;

DELETE FROM public.retention_policy
  WHERE key IN ('waitlist_unconfirmed', 'waitlist_notified', 'waitlist_confirmed');

DROP TABLE IF EXISTS public.waitlist_signup;

DROP INDEX IF EXISTS public.product_core_rank_key;
ALTER TABLE public.product DROP CONSTRAINT IF EXISTS product_core_rank_check;
ALTER TABLE public.product DROP COLUMN IF EXISTS core_rank;

ALTER TABLE public.country DROP COLUMN IF EXISTS sort_weight;

RESET ROLE;
