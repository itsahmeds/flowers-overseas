-- 0060_ops_alert_audit: every admin change to an alert or to the quiet-hours setting writes one
-- `audit_log` row (spec 025 §5.2 "Admin server actions", AC-29, AC-30; spec 012's trigger;
-- TASK-490).
--
-- Numbered 0060: 0059 is TASK-413's, and TASK-303 shipped without the 0060 it was offered.
--
--   `audit_row_change()` triggers on `ops_alert` and `ops_alert_setting`, the pattern of 0016,
--   0053 and 0058. The function writes only in admin context (`app.role = 'admin'`), so the
--   worker's raises, dispatches, escalations and monitor resolves (all `system`) write nothing
--   here: an admin's Acknowledge, Resolve, settings save and "Send test alert" each write one row.
--   No column is masked: an alert's `context` holds closed-set ids, counts and codes only, never
--   personal data (spec 025 §5.1, AC-3).
--
-- Rollback: `0060_ops_alert_audit.down.sql`.

SET LOCAL ROLE app_owner;

CREATE TRIGGER ops_alert_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.ops_alert
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER ops_alert_setting_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.ops_alert_setting
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');

RESET ROLE;
