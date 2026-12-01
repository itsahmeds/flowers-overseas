-- Rollback of 0057_subscription_audit (spec 049 AC-24; TASK-483).
--
-- Drops the two audit triggers and restores the audit mask list `0054_business_enquiry` left.
-- The `audit_log` rows already written stay: the log is append-only.

SET LOCAL ROLE app_owner;

DROP TRIGGER IF EXISTS subscription_delivery_audit ON public.subscription_delivery;
DROP TRIGGER IF EXISTS subscription_audit ON public.subscription;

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
    ELSE ARRAY[]::text[]
  END;
$fn$;

RESET ROLE;
