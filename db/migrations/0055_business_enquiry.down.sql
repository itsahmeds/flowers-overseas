-- Rollback of 0055_business_enquiry (spec 048 §5.1, §12 "Rollback"; TASK-479).
--
-- Drops `business_enquiry` (its policies and triggers go with it), its retention row and its flag,
-- and restores the audit mask list `0044_catalogue_cms` left.
-- Roll the code back first. Once a real enquiry exists, export its rows for the founder before
-- running this (`docs/runbooks/business-enquiries.md`).

SET LOCAL ROLE app_owner;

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
    ELSE ARRAY[]::text[]
  END;
$fn$;


DELETE FROM public.feature_flag_scope WHERE flag_key = 'business.enquiry_form';
DELETE FROM public.feature_flag WHERE key = 'business.enquiry_form';
DELETE FROM public.retention_policy WHERE key = 'business_enquiry';

DROP TABLE IF EXISTS public.business_enquiry;

RESET ROLE;
