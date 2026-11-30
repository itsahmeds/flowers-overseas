-- 0049_privacy_requests: the buyer's GDPR requests (spec 018 §5.1 `privacy_request`, §5.2
-- "Erasure semantics" and "Export", §14 A-founder-2026-10-22 C.9; AC-29, AC-30, AC-31, AC-59,
-- AC-60; TASK-345).
--
-- Numbered 0049 by the orchestrator (work order 2026-11-28). It follows `0045_buyer_account`
-- (TASK-352), as §14 C.11 orders.
--
--   A. `privacy_request`: one export or erasure request. `email_hash` is HMAC-SHA-256 of the
--      normalised address under `SIGNED_LINK_SECRET`, so the table holds no address; stored as
--      64 lower-case hex characters, because spec 002 AC-22 refuses `bytea` in `public` (the
--      pattern of `0029` and `0043`). `due_at` is
--      `received_at + interval '1 month'` computed in UTC (GDPR Art. 12(3)); a check holds every
--      row to it, so 31 January is due on 28 February (29 in a leap year), never 2 March.
--      `customer_id` is set null when an erasure deletes a customer with no order: the request
--      itself is the Art. 5(2) record and stays.
--   B. RLS: the buyer reads their own requests (`app_customer_owns`); every write is `system`.
--      `app.role = 'public'` reads nothing.
--   C. Retention: `privacy_export` (the export object is deleted at `export_expires_at`, 7 days
--      after it is written) and `privacy_request` (3 years after receipt, Art. 5(2)
--      accountability). The `buyer_account_inactive` row is `0045`'s; its sweep step ships with
--      this task.
--
-- Rollback: `0049_privacy_requests.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. privacy_request
 * ------------------------------------------------------------------------ */

CREATE TABLE public.privacy_request (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind              text        NOT NULL,
  customer_id       uuid        NULL,
  email_hash        text        NOT NULL,
  channel           text        NOT NULL,
  status            text        NOT NULL DEFAULT 'received',
  received_at       timestamptz NOT NULL DEFAULT now(),
  verified_at       timestamptz NULL,
  due_at            timestamptz NOT NULL,
  completed_at      timestamptz NULL,
  export_object_key text        NULL,
  export_expires_at timestamptz NULL,
  note              text        NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT privacy_request_customer_id_customer_id_fk FOREIGN KEY (customer_id)
    REFERENCES public.customer (id) ON DELETE SET NULL,
  CONSTRAINT privacy_request_kind_check CHECK (kind IN ('export', 'erase')),
  CONSTRAINT privacy_request_channel_check CHECK (channel IN ('account', 'email_link', 'admin')),
  CONSTRAINT privacy_request_status_check CHECK (
    status IN ('received', 'verified', 'in_progress', 'waiting_open_orders', 'completed', 'rejected')
  ),
  CONSTRAINT privacy_request_email_hash_check CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT privacy_request_due_at_check CHECK (
    due_at = ((received_at AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC'
  ),
  CONSTRAINT privacy_request_completed_check CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
  CONSTRAINT privacy_request_export_check CHECK (
    (export_object_key IS NULL AND export_expires_at IS NULL)
    OR (kind = 'export' AND export_object_key IS NOT NULL AND export_expires_at IS NOT NULL)
  )
);

COMMENT ON TABLE public.privacy_request IS
  'spec 018 §5.1: one GDPR export or erasure request; no address (email_hash is an HMAC), kept 3 years.';

CREATE INDEX privacy_request_customer_id_idx ON public.privacy_request USING btree (customer_id);
CREATE INDEX privacy_request_open_due_idx ON public.privacy_request USING btree (due_at)
  WHERE status NOT IN ('completed', 'rejected');

CREATE TRIGGER privacy_request_set_updated_at BEFORE UPDATE ON public.privacy_request
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.privacy_request ENABLE ROW LEVEL SECURITY;

CREATE POLICY privacy_request_staff ON public.privacy_request FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY privacy_request_customer ON public.privacy_request FOR SELECT TO app_web
  USING (app_customer_owns(customer_id));

/* ---------------------------------------------------------------------------
 * C. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('privacy_export', 'privacy_request', 'Art. 15 and Art. 20 (the export the data subject asked for)', 7, 'delete',
   'Spec 018 §5.1: the export file is deleted from the private bucket at export_expires_at, 7 days after it is written; the request row stays.'),
  ('privacy_request', 'privacy_request', 'Art. 6(1)(c) legal obligation; Art. 5(2) accountability', 1095, 'delete',
   'Spec 018 §5.1, §8: a privacy request is kept 3 years after it was received, as the record that it was answered.');

RESET ROLE;
