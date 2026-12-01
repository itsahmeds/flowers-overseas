-- Rollback of 0059_buyer_providers (spec 018 S.7; TASK-413): both tables, the column and the
-- flag and retention rows. Pre-production only; afterwards a forward fix.

SET LOCAL ROLE app_owner;

DELETE FROM public.feature_flag_scope WHERE flag_key IN ('auth.provider.google', 'auth.provider.apple');
DELETE FROM public.feature_flag WHERE key IN ('auth.provider.google', 'auth.provider.apple');
DELETE FROM public.retention_policy WHERE key IN ('auth_pending_link', 'buyer_email_claim');

DROP TABLE IF EXISTS public.buyer_email_claim;
DROP TABLE IF EXISTS public.auth_pending_link;

ALTER TABLE public.accounts DROP COLUMN IF EXISTS linked_at;

RESET ROLE;
