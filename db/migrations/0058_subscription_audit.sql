-- 0058_subscription_audit: every admin change to a monthly-flowers plan writes one masked
-- `audit_log` row (spec 049 §2 "Admin", AC-24; spec 012's trigger; TASK-483).
--
-- Numbered 0058 by the orchestrator (escalation answer of 2026-12-01 in `docs/tasks/TASK-483.md`,
-- renumbered from 0057 when PR 580 took 0057 for `review_file_heads`).
--
--   A. `audit_mask_columns()` gains `subscription`: the buyer and recipient snapshots, the card and
--      the plan's public token are masked in `before` and `after`, so the audit log holds no name,
--      address, phone, card message or token.
--   B. `audit_row_change()` triggers on `subscription` and `subscription_delivery`, the pattern of
--      0016, 0044 and 0053. The function writes only in admin context (`app.role = 'admin'`), so
--      the buyer's cancel, the webhook and the jobs write nothing here: their trail is
--      `subscription_event`.
--
-- Rollback: `0058_subscription_audit.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. The mask list
 * ------------------------------------------------------------------------ */

CREATE OR REPLACE FUNCTION public.audit_mask_columns(p_table text) RETURNS text[]
  LANGUAGE sql
  IMMUTABLE
  SET search_path = pg_catalog, public
AS $fn$
  SELECT CASE p_table
    WHEN 'fulfillment_partner' THEN
      ARRAY['legal_name', 'contact_email', 'contact_phone', 'contact_name']
    WHEN 'partner_application' THEN
      ARRAY['business_name', 'contact_name', 'contact_email', 'contact_phone', 'registration_number']
    WHEN 'review' THEN
      ARRAY['text', 'display_name']
    WHEN 'partner_note' THEN
      ARRAY['body']
    WHEN 'partner_contact_log' THEN
      ARRAY['summary']
    WHEN 'partner_contract' THEN
      ARRAY['note']
    WHEN 'review_attestation' THEN
      ARRAY['attester_name']
    WHEN 'business_enquiry' THEN
      ARRAY['company_name', 'contact_name', 'email', 'phone', 'message', 'status_reason']
    WHEN 'subscription' THEN
      ARRAY['buyer_snapshot', 'recipient_snapshot', 'card', 'public_token']
    ELSE ARRAY[]::text[]
  END;
$fn$;

/* ---------------------------------------------------------------------------
 * B. The triggers
 * ------------------------------------------------------------------------ */

CREATE TRIGGER subscription_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.subscription
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER subscription_delivery_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.subscription_delivery
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');

RESET ROLE;
