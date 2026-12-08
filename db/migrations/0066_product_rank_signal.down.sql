-- Rollback of 0066_product_rank_signal (spec 045 §5.1; TASK-405): the flag row, the build grant, then the table
-- (its policies and index go with it). The bands are derived data: the next `search.rank_signals`
-- run after a re-apply computes every one again, so nothing an admin chose is lost.

SET LOCAL ROLE app_owner;

DELETE FROM public.feature_flag_scope WHERE flag_key = 'ranking.margin_preference';
DELETE FROM public.feature_flag WHERE key = 'ranking.margin_preference';

REVOKE ALL ON public.product_rank_signal FROM app_build;
DROP TABLE IF EXISTS public.product_rank_signal;

RESET ROLE;
