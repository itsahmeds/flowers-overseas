-- 0053_core_rank_backfill: the core range moves from the repository into `product.core_rank`
-- (spec 004 §14 A-founder-2026-10-24a item 1, "Data model (§5.1)"; TASK-396).
--
-- Numbered 0053 by the orchestrator (work order 2026-11-28).
--
-- `0050` added `product.core_rank` empty, and the catalogue still read the rank from the
-- repository (`src/config/catalogue/products.data.ts`). From TASK-396 the shop reads the column
-- and the admin edits it, so a database seeded before `0050` must hold the founder's list before
-- that code serves, or every country-less page would show no core product. Production only takes
-- `pnpm db:seed --insert-only`, which never updates an existing row, so the backfill is here.
--
-- It writes the repository's ranks (the spec's default list of 10, Q-24a) to the products that
-- exist, and only while no product has a rank: a list the admin already set is never touched,
-- and on a fresh database (no product yet) it does nothing and the seed writes the ranks.
--
-- Rollback: `0053_core_rank_backfill.down.sql`.

SET LOCAL ROLE app_owner;

UPDATE public.product p
   SET core_rank = ranked.core_rank
  FROM (VALUES ('FO-BQ-034', 1), ('FO-BQ-031', 2), ('FO-BQ-003', 3), ('FO-BQ-026', 4),
               ('FO-BQ-023', 5), ('FO-BQ-002', 6), ('FO-BQ-001', 7), ('FO-BQ-015', 8),
               ('FO-PT-001', 9), ('FO-FN-002', 10)) AS ranked (sku, core_rank)
 WHERE p.sku = ranked.sku
   AND NOT EXISTS (SELECT 1 FROM public.product WHERE core_rank IS NOT NULL);

RESET ROLE;
