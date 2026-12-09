-- Rollback of 0070_demo_order_assets (spec 011 §5.1; TASK-567): delete the `demo_order` retention
-- row. Assets the sweep already deleted stay deleted.

SET LOCAL ROLE app_owner;

DELETE FROM public.retention_policy WHERE key = 'demo_order';

RESET ROLE;
