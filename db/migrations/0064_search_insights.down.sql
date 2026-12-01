-- Rollback of 0064_search_insights (spec 045 §5.1; TASK-407): the retention rows, then the two
-- tables (their policies go with them), in reverse order. The counts are disposable by design
-- (`docs/runbooks/search.md`): nothing else derives from them and no admin choice is lost.

SET LOCAL ROLE app_owner;

DELETE FROM public.retention_policy WHERE key IN ('search_query_daily', 'search_day_total');

DROP TABLE IF EXISTS public.search_day_total;
DROP TABLE IF EXISTS public.search_query_daily;

RESET ROLE;
