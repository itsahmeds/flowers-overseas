-- Rollback of 0072_locale_de_pl_shown (spec 003 §14 A-orchestrator-2026-12-10c item 5; TASK-636):
-- the `locale.de` and `locale.pl` switch defaults go back to 0068's false. Scope rows untouched.

SET LOCAL ROLE app_owner;

UPDATE public.feature_flag
   SET enabled_default = false
 WHERE key IN ('locale.de', 'locale.pl');

RESET ROLE;
