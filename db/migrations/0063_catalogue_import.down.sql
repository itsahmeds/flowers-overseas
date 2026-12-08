-- Rollback of 0063_catalogue_import (spec 012b §14.9 "Rollback"; TASK-319).
--
-- Detaches the audit trigger, restores the audit mask list `0058_subscription_audit` left, deletes
-- the retention row and drops `catalogue_import`. Products, prices and mappings an applied import
-- wrote are ordinary rows and stay.

SET LOCAL ROLE app_owner;

DROP TRIGGER IF EXISTS catalogue_import_audit ON public.catalogue_import;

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

DELETE FROM public.retention_policy WHERE key = 'catalogue_import_payload';

DROP TABLE IF EXISTS public.catalogue_import;

RESET ROLE;
