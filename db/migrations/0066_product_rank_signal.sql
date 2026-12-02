-- 0066_product_rank_signal: the margin band per (product, destination) that orders search results
-- and listings (spec 045 §2.5, §5.1 "NNNN_product_rank_signal"; AC-18, AC-32; TASK-405).
--
-- Numbered 0066: the next after main's last (0065, TASK-501) when this branch was pushed.
--
--   A. `product_rank_signal`: one row per (product, country) with an open default-size price. The
--      band (0 to 4) is all a page reads; the money it came from (net, payouts, the margin share)
--      is never stored here. `inputs_hash` is the SHA-256 of the open price, the saleable
--      payout rows, the rates that converted them and the band thresholds, so the
--      `search.rank_signals` job skips a row whose inputs did not change.
--   B. RLS: the job writes in the system context; the public, a buyer and an admin read the band;
--      a florist (`partner`) reads nothing. No staff policy, so an admin session cannot write a
--      band by hand. `app_build` reads every row (the build orders the prebuilt listings by it),
--      `SELECT` only.
--   C. The flag `ranking.margin_preference` (spec 012's registry, global, on by default; spec 045
--      §5.2, §12): off sets every band to 0 where a page reads them and selects the ranking
--      disclosure without the margin sentence. Its row is seeded here so the reader finds it.
--
-- No float, enum, extension or `*_minor` column; no audit trigger (no admin-entered data).
--
-- Rollback: `0066_product_rank_signal.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. product_rank_signal
 * ------------------------------------------------------------------------ */

CREATE TABLE public.product_rank_signal (
  product_id  uuid        NOT NULL,
  country_id  uuid        NOT NULL,
  margin_band smallint    NOT NULL,
  inputs_hash char(64)    NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_rank_signal_pkey PRIMARY KEY (product_id, country_id),
  CONSTRAINT product_rank_signal_product_id_product_id_fk
    FOREIGN KEY (product_id) REFERENCES public.product (id) ON DELETE CASCADE,
  CONSTRAINT product_rank_signal_country_id_country_id_fk
    FOREIGN KEY (country_id) REFERENCES public.country (id) ON DELETE RESTRICT,
  CONSTRAINT product_rank_signal_margin_band_check CHECK (margin_band BETWEEN 0 AND 4),
  CONSTRAINT product_rank_signal_inputs_hash_check CHECK (inputs_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX product_rank_signal_country_id_idx ON public.product_rank_signal (country_id);

COMMENT ON TABLE public.product_rank_signal IS
  'Spec 045 §2.5: the margin band (0 to 4) of a product for a destination. No money: the band only. Written by search.rank_signals.';

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.product_rank_signal ENABLE ROW LEVEL SECURITY;

CREATE POLICY product_rank_signal_system ON public.product_rank_signal FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

CREATE POLICY product_rank_signal_public ON public.product_rank_signal FOR SELECT TO app_web
  USING (public.app_current_role() IN ('public', 'customer', 'admin'));

CREATE POLICY product_rank_signal_build_read ON public.product_rank_signal FOR SELECT TO app_build USING (true);
GRANT SELECT ON public.product_rank_signal TO app_build;

/* ---------------------------------------------------------------------------
 * C. The flag
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('ranking.margin_preference', 'Bouquets that earn us more come first among equally relevant ones (spec 045). Off: every margin band reads 0 and the "How we sort" text drops its margin sentence.', true);

RESET ROLE;
