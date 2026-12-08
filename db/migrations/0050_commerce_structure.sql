-- 0050_commerce_structure: the waitlist for a country we do not deliver to yet, and the two
-- ordering columns of the commerce structure (spec 004 §14 A-founder-2026-10-24a item 3, "Data
-- model (§5.1)", "Compliance (§8)"; AC-86; TASK-395).
--
-- Numbered 0050 by the orchestrator (work order 2026-11-28): main ends at 0049 (TASK-345).
--
--   A. `waitlist_signup`: one opt-in to hear once when a country opens. The address, the country,
--      the locale the form was in, the SHA-256 of the consent text the visitor ticked, and the
--      four moments (created, confirmed by the emailed link, notified, unsubscribed). One live row
--      per address and country: a unique index on (lower(email), country_iso2) while not
--      unsubscribed. No name, no IP, no other field.
--   B. `country.sort_weight` (the picker's and menus' order) and `product.core_rank` (the curated
--      core range, 1 to 20, unique where set; null is "not core").
--   C. RLS: `waitlist_signup` is written by the system role and read by an admin session (the
--      coverage page's counts, TASK-396); no customer, partner or public policy.
--   D. Retention: unconfirmed rows (and unsubscribed ones) deleted after 7 days, notified rows 30
--      days after the launch email, confirmed rows 24 months after confirmation, by the existing
--      `retention.sweep` job (`src/jobs/retention.ts`).
--
-- Rollback: `0050_commerce_structure.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. waitlist_signup
 * ------------------------------------------------------------------------ */

CREATE TABLE public.waitlist_signup (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             text        NOT NULL,
  country_iso2      text        NOT NULL,
  locale            text        NOT NULL,
  consent_text_hash text        NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  confirmed_at      timestamptz NULL,
  notified_at       timestamptz NULL,
  unsubscribed_at   timestamptz NULL,
  CONSTRAINT waitlist_signup_country_iso2_country_iso2_fk FOREIGN KEY (country_iso2)
    REFERENCES public.country (iso2) ON DELETE CASCADE,
  CONSTRAINT waitlist_signup_locale_locale_code_fk FOREIGN KEY (locale)
    REFERENCES public.locale (code) ON DELETE RESTRICT,
  CONSTRAINT waitlist_signup_email_check CHECK (char_length(email) BETWEEN 3 AND 320 AND email ~ '^[^@\s]+@[^@\s]+$'),
  CONSTRAINT waitlist_signup_consent_text_hash_check CHECK (consent_text_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT waitlist_signup_notified_check CHECK (notified_at IS NULL OR confirmed_at IS NOT NULL)
);

COMMENT ON TABLE public.waitlist_signup IS
  'spec 004 §14 A-founder-2026-10-24a item 3: one consented, double opt-in request to be emailed once when a country opens.';

CREATE UNIQUE INDEX waitlist_signup_email_country_key ON public.waitlist_signup
  USING btree (lower(email), country_iso2) WHERE unsubscribed_at IS NULL;
CREATE INDEX waitlist_signup_country_iso2_idx ON public.waitlist_signup USING btree (country_iso2);

/* ---------------------------------------------------------------------------
 * B. The commerce structure's two ordering columns
 * ------------------------------------------------------------------------ */

ALTER TABLE public.country ADD COLUMN sort_weight integer NOT NULL DEFAULT 0;

ALTER TABLE public.product ADD COLUMN core_rank smallint NULL;
ALTER TABLE public.product ADD CONSTRAINT product_core_rank_check CHECK (core_rank BETWEEN 1 AND 20);
CREATE UNIQUE INDEX product_core_rank_key ON public.product USING btree (core_rank)
  WHERE core_rank IS NOT NULL;

/* ---------------------------------------------------------------------------
 * C. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.waitlist_signup ENABLE ROW LEVEL SECURITY;

CREATE POLICY waitlist_signup_system ON public.waitlist_signup FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

CREATE POLICY waitlist_signup_admin ON public.waitlist_signup FOR SELECT TO app_web
  USING (public.app_current_role() = 'admin');

/* ---------------------------------------------------------------------------
 * D. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('waitlist_unconfirmed', 'waitlist_signup', 'Art. 6(1)(a) consent (not given until confirmed)', 7, 'delete',
   'Spec 004 §14 A-founder-2026-10-24a item 3: a waitlist row never confirmed is deleted 7 days after it was made; an unsubscribed row 7 days after the unsubscribe.'),
  ('waitlist_notified', 'waitlist_signup', 'Art. 6(1)(a) consent', 30, 'delete',
   'Spec 004 §14 A-founder-2026-10-24a item 3: deleted 30 days after the one launch email.'),
  ('waitlist_confirmed', 'waitlist_signup', 'Art. 6(1)(a) consent', 730, 'delete',
   'Spec 004 §14 A-founder-2026-10-24a item 3: deleted 24 months after confirmation when the country has not opened.');

RESET ROLE;
