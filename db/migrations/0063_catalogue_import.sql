-- 0063_catalogue_import: one bulk upload of a florist's bouquets and prices, its preview counts and
-- its 24-hour payload (spec 012b §14.9, AC-42, AC-47; TASK-319).
--
--   A. `catalogue_import`: who uploaded what kind of file, when, the counts and plan hash of its
--      preview, and the normalised cell text per row (`payload`), never the file and never its
--      name. `status` is `previewed` until TASK-320's Apply makes it `applied`, or the sweep makes
--      it `expired`. No float, enum or extension; no column added to an existing table.
--   B. RLS: staff only (`admin` reads and the import commands write; `system` for the sweep). No
--      partner, customer, public or build policy, and `app_build` has no grant.
--   C. Retention: `catalogue_import_payload`, 1 day: `retention.sweep` sets `payload` to null 24
--      hours after `created_at` and marks a `previewed` row `expired`; the summary row stays.
--   D. Audit: spec 012's `audit_row_change()` attached; `audit_mask_columns()` gains `payload`, so
--      no cell value reaches `audit_log` (AC-47).
--
-- Rollback: `0063_catalogue_import.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. catalogue_import
 * ------------------------------------------------------------------------ */

CREATE TABLE public.catalogue_import (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by       uuid        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  format           text        NOT NULL,
  file_sha256      char(64)    NOT NULL,
  byte_size        integer     NOT NULL,
  row_count        integer     NOT NULL,
  sku_count        integer     NOT NULL,
  create_count     integer     NOT NULL,
  update_count     integer     NOT NULL,
  skip_count       integer     NOT NULL,
  error_count      integer     NOT NULL,
  warning_count    integer     NOT NULL,
  plan_hash        char(64)    NOT NULL,
  payload          jsonb       NULL,
  override_reasons jsonb       NULL,
  status           text        NOT NULL DEFAULT 'previewed',
  applied_by       uuid        NULL,
  applied_at       timestamptz NULL,
  apply_request_id text        NULL,
  CONSTRAINT catalogue_import_created_by_users_id_fk FOREIGN KEY (created_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT catalogue_import_applied_by_users_id_fk FOREIGN KEY (applied_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT catalogue_import_format_check CHECK (format IN ('csv', 'xlsx')),
  CONSTRAINT catalogue_import_file_sha256_check CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT catalogue_import_plan_hash_check CHECK (plan_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT catalogue_import_byte_size_check CHECK (byte_size > 0),
  CONSTRAINT catalogue_import_counts_check CHECK (
    row_count >= 0 AND sku_count >= 0 AND create_count >= 0 AND update_count >= 0
    AND skip_count >= 0 AND error_count >= 0 AND warning_count >= 0
    AND create_count + update_count + skip_count + error_count = row_count
  ),
  CONSTRAINT catalogue_import_status_check CHECK (status IN ('previewed', 'applied', 'expired')),
  CONSTRAINT catalogue_import_applied_check CHECK ((status = 'applied') = (applied_at IS NOT NULL))
);

COMMENT ON TABLE public.catalogue_import IS
  'spec 012b §14.9: one bulk upload, its preview counts and plan hash; payload (normalised cell text, never the file or its name) is purged 24 hours after created_at.';

CREATE INDEX catalogue_import_created_by_created_at_idx
  ON public.catalogue_import USING btree (created_by, created_at DESC);

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.catalogue_import ENABLE ROW LEVEL SECURITY;

CREATE POLICY catalogue_import_staff ON public.catalogue_import FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());

/* ---------------------------------------------------------------------------
 * C. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('catalogue_import_payload', 'catalogue_import', 'Art. 6(1)(f) legitimate interest (loading a florist''s own price list)', 1, 'pseudonymise',
   'Spec 012b §14.9, §14.11: the cell text of an upload (florists'' prices, some of them sole traders) is set to null 24 hours after upload and a previewed upload is marked expired; the counts stay as long as audit_log.');

/* ---------------------------------------------------------------------------
 * D. Audit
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
    WHEN 'catalogue_import' THEN
      ARRAY['payload']
    ELSE ARRAY[]::text[]
  END;
$fn$;

CREATE TRIGGER catalogue_import_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.catalogue_import
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');

RESET ROLE;
