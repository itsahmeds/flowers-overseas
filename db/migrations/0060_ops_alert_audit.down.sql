-- Rollback of 0060_ops_alert_audit (spec 025 AC-29, AC-30; TASK-490).
--
-- Drops the two audit triggers. The `audit_log` rows already written stay: the log is
-- append-only.

SET LOCAL ROLE app_owner;

DROP TRIGGER IF EXISTS ops_alert_setting_audit ON public.ops_alert_setting;
DROP TRIGGER IF EXISTS ops_alert_audit ON public.ops_alert;

RESET ROLE;
