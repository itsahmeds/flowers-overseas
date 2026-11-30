-- 0054_merchant_feed_check: the daily Google feed parity check's runs, and the feed's flag row
-- (spec 046 §5.1, §5.2 "src/jobs", §11; AC-3, AC-21, AC-24; TASK-454).
--
-- Numbered 0054 by the orchestrator (work order 2026-11-28 19:40): main ends at 0050, and 0051 to
-- 0053 are held by builders in flight.
--
--   A. `merchant_feed_check`: one row per run of `merchant.feed.verify` for one feed (feed key and
--      local date), with the item counts, the mismatches and the outcome. Each mismatch is
--      `{ itemId, field, feedValue, pageValue }`: product identifiers and public values only, no
--      query string. Machine-written telemetry, so spec 012's audit trigger is not attached.
--   B. RLS: written by the job's system transactions (`withSystemContext('merchant.feed.verify')`),
--      read by an admin session (TASK-455's `/admin/feeds`); no customer, partner or public policy.
--   C. Retention: rows older than 90 days deleted by the existing `retention.sweep`.
--   D. The `merchant.google_feed` flag row (spec 046 §5.1 "Registry and seed"), off by default and
--      with no scope row, so every country's feed is empty until it is turned on in `/admin/flags`.
--
-- Rollback: `0054_merchant_feed_check.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. merchant_feed_check
 * ------------------------------------------------------------------------ */

CREATE TABLE public.merchant_feed_check (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  feed_key       text        NOT NULL,
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz NULL,
  items_in_feed  integer     NOT NULL,
  items_checked  integer     NOT NULL,
  mismatch_count integer     NOT NULL,
  mismatches     jsonb       NOT NULL DEFAULT '[]'::jsonb,
  status         text        NOT NULL,
  error_code     text        NULL,
  CONSTRAINT merchant_feed_check_feed_key_check
    CHECK (feed_key ~ '^[a-z]{2}-[a-z]{2}(-[a-z]{2})?$'),
  CONSTRAINT merchant_feed_check_items_in_feed_check CHECK (items_in_feed >= 0),
  CONSTRAINT merchant_feed_check_items_checked_check CHECK (items_checked >= 0),
  CONSTRAINT merchant_feed_check_mismatch_count_check CHECK (mismatch_count >= 0),
  CONSTRAINT merchant_feed_check_status_check
    CHECK (status IN ('running', 'passed', 'failed', 'error'))
);

COMMENT ON TABLE public.merchant_feed_check IS
  'Spec 046 §5.1: one run of the daily Google feed parity check for one feed. Product identifiers and public values only; no query string, no personal data.';

CREATE INDEX merchant_feed_check_feed_key_started_at_idx
  ON public.merchant_feed_check (feed_key, started_at DESC);

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.merchant_feed_check ENABLE ROW LEVEL SECURITY;

CREATE POLICY merchant_feed_check_system ON public.merchant_feed_check FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

CREATE POLICY merchant_feed_check_admin ON public.merchant_feed_check FOR SELECT TO app_web
  USING (public.app_current_role() = 'admin');

/* ---------------------------------------------------------------------------
 * C. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('merchant_feed_check', 'merchant_feed_check', 'Art. 6(1)(f) legitimate interest (operations telemetry, no personal data)', 90, 'delete',
   'Spec 046 §5.1: a feed parity run is deleted 90 days after it started. The rows hold product identifiers and public values only.');

/* ---------------------------------------------------------------------------
 * D. The feed's flag
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('merchant.google_feed', 'Google Merchant Center feed for this destination: on serves items, off serves an empty feed so Google removes the listings at its next fetch', false);

RESET ROLE;
