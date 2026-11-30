-- Rollback of 0051_core_rank_backfill (TASK-396).
--
-- Empties `product.core_rank` again, as `0050` left it: the code this rollback goes with reads
-- the rank from the repository. Roll the code back first.

SET LOCAL ROLE app_owner;

UPDATE public.product SET core_rank = NULL WHERE core_rank IS NOT NULL;

RESET ROLE;
