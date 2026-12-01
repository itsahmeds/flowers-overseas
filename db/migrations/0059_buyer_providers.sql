-- 0059_buyer_providers: Google and Apple sign-in for buyers (spec 018 §14 A-founder-2026-10-25a
-- S.7; AC-71; TASK-413).
--
--   1. `accounts.linked_at`: when a provider was linked. Every token column of `accounts` stays
--      null for these rows (the adapter's `linkAccount` writes none, S.2).
--   2. `auth_pending_link`: a provider sign-in whose email the provider does not vouch for (S.3
--      item 4). Nothing is linked until the emailed link is confirmed in the same browser; the
--      row holds only the SHA-256 of the browser's cookie and of the normalised email.
--   3. `buyer_email_claim`: an address a buyer asked to add to the account (S.4), by its token
--      hash. Written by the account emails task; the table is here so the data model is one file.
--   4. RLS on both: `app.role = 'system'` only. `retention_policy` rows: each row is deleted one
--      day after its `expires_at` (`retention.sweep`, `src/jobs/retention.ts`).
--   5. `feature_flag` rows `auth.provider.google` and `auth.provider.apple`: global, off.
--
-- Rollback: `0059_buyer_providers.down.sql` (pre-production only; afterwards a forward fix).

SET LOCAL ROLE app_owner;

/* 1. accounts.linked_at */
ALTER TABLE public.accounts ADD COLUMN linked_at timestamptz NOT NULL DEFAULT now();

COMMENT ON COLUMN public.accounts.linked_at IS
  'When the provider was linked to the user (spec 018 S.7). Provider rows keep every token column null (S.2).';

/* 2. auth_pending_link */
CREATE TABLE public.auth_pending_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cookie_hash char(64) NOT NULL,
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  identifier_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT auth_pending_link_cookie_hash_key UNIQUE (cookie_hash),
  CONSTRAINT auth_pending_link_provider_check CHECK (provider IN ('google', 'apple'))
);

COMMENT ON TABLE public.auth_pending_link IS
  'A provider sign-in waiting for its email link to be confirmed in the same browser (spec 018 S.3 item 4). Hashes only; deleted one day after expires_at.';

/* 3. buyer_email_claim */
CREATE TABLE public.buyer_email_claim (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  email_normalised text NOT NULL,
  token_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT buyer_email_claim_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX buyer_email_claim_user_id_idx ON public.buyer_email_claim USING btree (user_id);

COMMENT ON TABLE public.buyer_email_claim IS
  'An address a signed-in buyer asked to add to the account (spec 018 S.4), by token hash. Deleted one day after expires_at.';

/* 4. RLS and retention */
ALTER TABLE public.auth_pending_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_email_claim ENABLE ROW LEVEL SECURITY;

CREATE POLICY auth_pending_link_system ON public.auth_pending_link FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');
CREATE POLICY buyer_email_claim_system ON public.buyer_email_claim FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('auth_pending_link', 'auth_pending_link', 'Art. 6(1)(b) the account the buyer asks for', 1, 'delete',
   'Spec 018 S.7: a pending provider link is deleted one day after it expires (one hour after it was written).'),
  ('buyer_email_claim', 'buyer_email_claim', 'Art. 6(1)(b) the account the buyer asks for', 1, 'delete',
   'Spec 018 S.7: an add-email claim is deleted one day after it expires (one hour after it was written).');

/* 5. feature flags */
INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('auth.provider.google', 'Continue with Google on the account page and checkout (spec 018 S.6). Needs the AUTH_GOOGLE_* configuration; off keeps every linked account.', false),
  ('auth.provider.apple', 'Continue with Apple on the account page and checkout (spec 018 S.6). Needs the AUTH_APPLE_* configuration; off keeps every linked account.', false);

RESET ROLE;
