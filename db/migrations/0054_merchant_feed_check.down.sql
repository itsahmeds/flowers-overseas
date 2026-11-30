-- Rollback of 0054_merchant_feed_check (spec 046 §5.1; TASK-454): the flag row and its scope rows,
-- the retention row, then the table (its policies and index go with it).

SET LOCAL ROLE app_owner;

DELETE FROM public.feature_flag_scope WHERE flag_key = 'merchant.google_feed';
DELETE FROM public.feature_flag WHERE key = 'merchant.google_feed';

DELETE FROM public.retention_policy WHERE key = 'merchant_feed_check';

DROP TABLE IF EXISTS public.merchant_feed_check;

RESET ROLE;
