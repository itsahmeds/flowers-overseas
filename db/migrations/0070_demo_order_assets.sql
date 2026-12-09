-- 0070_demo_order_assets: the `demo_order` retention row of spec 011 §5.1 (TASK-567), as the
-- orchestrator's ruling of 2026-12-09 (delegated) settles TASK-211's escalation.
--
--   policy row          one `retention_policy` row, `demo_order`: 30 days after a demo or test
--                       order (`order.mode IN ('demo','test')`) was placed, its **assets** are
--                       deleted (the stored objects through the storage seam, then the
--                       `delivery_proof` rows and the `media_asset` rows; a substitution note
--                       keeps its text and loses its photo). The order, its lines and its
--                       `order_event` rows stay: `0008` makes the event log refuse `DELETE`, and
--                       that guard is never disabled. `retention.sweep` applies it in
--                       non-production environments only and refuses it in `production`
--                       (`src/jobs/retention.ts`, `demoOrderAssets`).
--
-- A data row only: no table, column, trigger or policy changes, and no change to `order`,
-- `order_event`, `order_assignment`, `delivery_proof` or `order_transition`.
--
-- Rollback: `0070_demo_order_assets.down.sql`.

SET LOCAL ROLE app_owner;

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('demo_order', 'media_asset', 'Art. 6(1)(f) legitimate interest (demonstration)', 30, 'delete',
   'spec 011 §5.1, TASK-567 ruling (2026-12-09): 30 days after a demo or test order (order.mode demo or test) was placed, its photos and other assets are deleted (storage objects, then delivery_proof and media_asset rows) in non-production environments only; the order, its lines and its append-only events stay.');

RESET ROLE;
