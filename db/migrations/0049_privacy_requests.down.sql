-- Rollback of 0049_privacy_requests (spec 018 §5.1 "Rollback"; TASK-345).
--
-- Drops `privacy_request` and its two retention rows. Roll the code back first. Once a real
-- request exists, export its rows (the Art. 5(2) record) before running this.

SET LOCAL ROLE app_owner;

DELETE FROM public.retention_policy WHERE key IN ('privacy_export', 'privacy_request');

DROP TABLE IF EXISTS public.privacy_request;

RESET ROLE;
