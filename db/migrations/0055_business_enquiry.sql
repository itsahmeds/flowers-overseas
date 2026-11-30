-- 0055_business_enquiry: the business gifting enquiry (spec 048 §5.1; AC-8, AC-11, AC-17, AC-18,
-- AC-19; TASK-479).
--
-- Numbered 0055 by the orchestrator (work order 2026-12-01): 0052 to 0054 are held by open branches.
--
--   A. `business_enquiry`: one enquiry from the business page's form and its pipeline status. No
--      money column. `destination_countries` holds ISO 3166-1 alpha-2 codes or `other`; `message`
--      is bounded generously in characters here, the 1 000-grapheme limit is the form schema's.
--   B. RLS: a visitor (`app.role = 'public'`) inserts a `new` or link-rule `spam` row and reads,
--      changes and deletes nothing, not even their own; staff (`admin`, `system`) everything. No
--      partner or customer policy.
--   C. Retention: `business_enquiry`, deleted 12 months after `updated_at` (spec 048 §2
--      "Retention", the only copy of the rule).
--   D. Flag: `business.enquiry_form`, global, off. The page draws the form only while it is on.
--   E. Audit: spec 012's `audit_row_change()` attached; `audit_mask_columns()` (the body `0044`
--      left) gains the enquiry's personal columns, so an admin status move is logged masked.
--
-- Rollback: `0055_business_enquiry.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. business_enquiry
 * ------------------------------------------------------------------------ */

CREATE TABLE public.business_enquiry (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  locale_code            text        NOT NULL,
  company_name           text        NOT NULL,
  contact_name           text        NOT NULL,
  email                  text        NOT NULL,
  phone                  text        NULL,
  company_country        char(2)     NOT NULL,
  destination_countries  text[]      NOT NULL,
  volume_band            text        NOT NULL,
  needs                  text[]      NOT NULL DEFAULT '{}',
  first_date             date        NULL,
  message                text        NULL,
  status                 text        NOT NULL DEFAULT 'new',
  status_reason          text        NULL,
  privacy_notice_version text        NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_enquiry_locale_code_locale_code_fk FOREIGN KEY (locale_code)
    REFERENCES public.locale (code) ON DELETE RESTRICT,
  CONSTRAINT business_enquiry_destination_countries_check
    CHECK (cardinality(destination_countries) BETWEEN 1 AND 40),
  CONSTRAINT business_enquiry_volume_band_check
    CHECK (volume_band IN ('1-10', '11-50', '51-200', '200+')),
  CONSTRAINT business_enquiry_needs_check
    CHECK (needs <@ ARRAY['employees', 'clients', 'team_occasions', 'condolences', 'events']::text[]),
  CONSTRAINT business_enquiry_message_check CHECK (char_length(message) <= 4000),
  CONSTRAINT business_enquiry_status_check
    CHECK (status IN ('new', 'contacted', 'won', 'lost', 'spam')),
  CONSTRAINT business_enquiry_status_reason_check
    CHECK (status NOT IN ('lost', 'spam') OR status_reason IS NOT NULL),
  CONSTRAINT business_enquiry_fields_check CHECK (
    char_length(company_name) BETWEEN 1 AND 600
    AND char_length(contact_name) BETWEEN 1 AND 600
    AND char_length(email) BETWEEN 3 AND 254
    AND (phone IS NULL OR char_length(phone) BETWEEN 7 AND 20)
    AND company_country ~ '^[A-Z]{2}$'
    AND char_length(privacy_notice_version) BETWEEN 1 AND 64
  )
);

COMMENT ON TABLE public.business_enquiry IS
  'spec 048 §5.1: one business gifting enquiry and its status; deleted 12 months after updated_at.';

CREATE INDEX business_enquiry_created_at_idx ON public.business_enquiry USING btree (created_at DESC);
CREATE INDEX business_enquiry_status_idx ON public.business_enquiry USING btree (status);

CREATE TRIGGER business_enquiry_set_updated_at BEFORE UPDATE ON public.business_enquiry
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.business_enquiry ENABLE ROW LEVEL SECURITY;

CREATE POLICY business_enquiry_staff ON public.business_enquiry FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());

CREATE POLICY business_enquiry_public_insert ON public.business_enquiry
  FOR INSERT TO app_web
  WITH CHECK (
    app_current_role() = 'public'
    AND (status = 'new' OR (status = 'spam' AND status_reason = 'links'))
  );

/* ---------------------------------------------------------------------------
 * C. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('business_enquiry', 'business_enquiry', 'Art. 6(1)(b) steps at the data subject''s request before a contract', 365, 'delete',
   'Spec 048 §2 "Retention": a business enquiry is deleted 12 months after its last change (updated_at).');

/* ---------------------------------------------------------------------------
 * D. Flag
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('business.enquiry_form', 'The business page''s enquiry form (spec 048). Off: the page shows the direct-contact block and the action writes nothing.', false);

/* ---------------------------------------------------------------------------
 * E. Audit: every admin change writes one masked `audit_log` row (spec 012's trigger)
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
    ELSE ARRAY[]::text[]
  END;
$fn$;

CREATE TRIGGER business_enquiry_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.business_enquiry
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');

RESET ROLE;
