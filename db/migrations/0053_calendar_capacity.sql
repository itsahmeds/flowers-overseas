-- 0053_calendar_capacity: peak days, closed days and florist capacity per date, all as data
-- (spec 024 §5.1, §12 steps 1 and 2; AC-1, AC-2, AC-3; TASK-496).
--
-- Numbered 0053 by the orchestrator (work orders 2026-11-28 19:00 and 2026-12-01): main ends at 0052 (TASK-481).
--
--   A. `country_calendar_day`: one active row per (country, date) of kind `peak` or `closed`. A
--      `peak` row may carry an occasion key, a date surcharge in the country's currency, an
--      earlier order-by (days before plus a local time) and an order cap; a `closed` row carries
--      none of them. Rows are superseded, never edited: the guard lets an `UPDATE` set only
--      `retired_at` and `retired_by`, once.
--   B. `partner_capacity_day`: a florist's capacity on one date, over its default
--      `capacity_per_day`. Upserted (capacity is not a price).
--   C. `order_status.holds_capacity` (false for every status the buyer sees as cancelled) and
--      `occasion_country.peak` (which observed occasions are peaks there; suggestions only).
--   D. The `peak_day` rows leave `country_price`: one `peak` calendar row per (country, window
--      start) with the row's amount, then the rows are deleted and the surcharge CHECK narrows to
--      `sunday`. The two windows the old dataset authored keep their occasion key.
--   E. RLS: the calendar is public reference data (read by everyone and by the build, written by
--      staff); florist capacity is the florist's own (`FOR ALL` on its partner ids) and staff's.
--      Audit trigger on both.
--   F. The `delivery.capacity` flag (country scope, off by default).
--
-- Rollback: `0053_calendar_capacity.down.sql` (guarded; re-expands peak rows into `country_price`).

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. country_calendar_day
 * ------------------------------------------------------------------------ */

CREATE TABLE public.country_calendar_day (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id           uuid        NOT NULL,
  date                 date        NOT NULL,
  kind                 text        NOT NULL,
  occasion_key         text        NULL,
  surcharge_minor      bigint      NULL,
  currency_code        text        NULL,
  order_by_days_before smallint    NULL,
  order_by_local       time        NULL,
  order_cap            integer     NULL,
  note                 text        NULL,
  source               text        NOT NULL DEFAULT 'seed',
  created_by           uuid        NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  retired_at           timestamptz NULL,
  retired_by           uuid        NULL,
  CONSTRAINT country_calendar_day_country_id_country_id_fk FOREIGN KEY (country_id)
    REFERENCES public.country (id) ON DELETE RESTRICT,
  CONSTRAINT country_calendar_day_occasion_key_occasion_key_fk FOREIGN KEY (occasion_key)
    REFERENCES public.occasion (key) ON DELETE RESTRICT,
  CONSTRAINT country_calendar_day_currency_code_currency_code_fk FOREIGN KEY (currency_code)
    REFERENCES public.currency (code) ON DELETE RESTRICT,
  CONSTRAINT country_calendar_day_created_by_users_id_fk FOREIGN KEY (created_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT country_calendar_day_retired_by_users_id_fk FOREIGN KEY (retired_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT country_calendar_day_kind_check CHECK (kind IN ('peak', 'closed')),
  CONSTRAINT country_calendar_day_surcharge_minor_check CHECK (surcharge_minor >= 0),
  CONSTRAINT country_calendar_day_order_by_days_before_check
    CHECK (order_by_days_before BETWEEN 0 AND 14),
  CONSTRAINT country_calendar_day_order_cap_check CHECK (order_cap >= 0),
  CONSTRAINT country_calendar_day_note_check CHECK (char_length(note) <= 500),
  CONSTRAINT country_calendar_day_source_check CHECK (source IN ('seed', 'real')),
  CONSTRAINT country_calendar_day_surcharge_currency_check
    CHECK ((surcharge_minor IS NULL) = (currency_code IS NULL)),
  CONSTRAINT country_calendar_day_order_by_check
    CHECK ((order_by_days_before IS NULL) = (order_by_local IS NULL)),
  CONSTRAINT country_calendar_day_closed_check CHECK (
    kind <> 'closed'
    OR (surcharge_minor IS NULL AND order_by_days_before IS NULL AND order_cap IS NULL)
  ),
  CONSTRAINT country_calendar_day_retired_check CHECK ((retired_at IS NULL) OR (retired_at >= created_at))
);

COMMENT ON TABLE public.country_calendar_day IS
  'spec 024 §5.1: a peak or closed day of one destination. Superseded (retired, then a new row), never edited in place.';

CREATE UNIQUE INDEX country_calendar_day_active_key ON public.country_calendar_day
  USING btree (country_id, date) WHERE retired_at IS NULL;

CREATE FUNCTION public.country_calendar_day_guard() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.retired_at IS NOT NULL
       OR (to_jsonb(NEW) - 'retired_at' - 'retired_by')
          IS DISTINCT FROM (to_jsonb(OLD) - 'retired_at' - 'retired_by') THEN
      RAISE EXCEPTION 'CALENDAR_DAY_SUPERSEDE_ONLY: a calendar day is retired and replaced, never edited'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.currency_code IS NOT NULL AND NEW.currency_code IS DISTINCT FROM (
       SELECT c.currency_code FROM public.country c WHERE c.id = NEW.country_id
     ) THEN
    RAISE EXCEPTION 'CALENDAR_DAY_CURRENCY: a date surcharge is in its country''s currency'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER country_calendar_day_guard
  BEFORE INSERT OR UPDATE ON public.country_calendar_day
  FOR EACH ROW EXECUTE FUNCTION public.country_calendar_day_guard();

REVOKE EXECUTE ON FUNCTION public.country_calendar_day_guard() FROM PUBLIC;

/* ---------------------------------------------------------------------------
 * B. partner_capacity_day
 * ------------------------------------------------------------------------ */

CREATE TABLE public.partner_capacity_day (
  partner_id  uuid        NOT NULL,
  date        date        NOT NULL,
  capacity    integer     NOT NULL,
  set_by_role text        NOT NULL,
  set_by      uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_capacity_day_pkey PRIMARY KEY (partner_id, date),
  CONSTRAINT partner_capacity_day_partner_id_fulfillment_partner_id_fk FOREIGN KEY (partner_id)
    REFERENCES public.fulfillment_partner (id) ON DELETE RESTRICT,
  CONSTRAINT partner_capacity_day_set_by_users_id_fk FOREIGN KEY (set_by)
    REFERENCES public.users (id) ON DELETE RESTRICT,
  CONSTRAINT partner_capacity_day_capacity_check CHECK (capacity BETWEEN 0 AND 500),
  CONSTRAINT partner_capacity_day_set_by_role_check CHECK (set_by_role IN ('florist', 'admin'))
);

COMMENT ON TABLE public.partner_capacity_day IS
  'spec 024 §5.1: a florist''s capacity on one date, set by the florist or by admin, over its default capacity_per_day.';

CREATE TRIGGER partner_capacity_day_set_updated_at BEFORE UPDATE ON public.partner_capacity_day
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

/* ---------------------------------------------------------------------------
 * C. order_status.holds_capacity, occasion_country.peak
 * ------------------------------------------------------------------------ */

ALTER TABLE public.order_status ADD COLUMN holds_capacity boolean NOT NULL DEFAULT true;
UPDATE public.order_status SET holds_capacity = false WHERE buyer_projection = 'cancelled';

ALTER TABLE public.occasion_country ADD COLUMN peak boolean NOT NULL DEFAULT false;

/* ---------------------------------------------------------------------------
 * D. peak_day leaves country_price
 * ------------------------------------------------------------------------ */

INSERT INTO public.country_calendar_day (country_id, date, kind, occasion_key, surcharge_minor,
                                         currency_code, source)
SELECT DISTINCT ON (p.country_id, p.active_from)
       p.country_id, p.active_from, 'peak',
       (SELECT o.key FROM public.occasion o
         JOIN (VALUES (DATE '2027-02-14', 'valentines'), (DATE '2027-03-08', 'womens_day'))
           AS w(day, key) ON w.key = o.key
        WHERE w.day = p.active_from),
       p.retail_minor, p.currency_code, p.source
  FROM public.country_price p
 WHERE p.surcharge_kind = 'peak_day' AND p.active_to IS NOT NULL
 ORDER BY p.country_id, p.active_from, p.created_at DESC;

-- `0044`'s guard refuses deleting a price of a product that has been active; these rows are not
-- removed, they move to `country_calendar_day` above.
ALTER TABLE public.country_price DISABLE TRIGGER country_price_guard;
DELETE FROM public.country_price WHERE surcharge_kind = 'peak_day';
ALTER TABLE public.country_price ENABLE TRIGGER country_price_guard;

ALTER TABLE public.country_price DROP CONSTRAINT country_price_surcharge_kind_check;
ALTER TABLE public.country_price ADD CONSTRAINT country_price_surcharge_kind_check
  CHECK (surcharge_kind IN ('sunday'));

/* ---------------------------------------------------------------------------
 * E. Audit and RLS
 * ------------------------------------------------------------------------ */

CREATE TRIGGER country_calendar_day_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.country_calendar_day
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER partner_capacity_day_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.partner_capacity_day
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('partner_id', 'date');

ALTER TABLE public.country_calendar_day ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_capacity_day ENABLE ROW LEVEL SECURITY;

CREATE POLICY country_calendar_day_staff ON public.country_calendar_day FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY country_calendar_day_read ON public.country_calendar_day FOR SELECT TO app_web USING (true);
CREATE POLICY country_calendar_day_build_read ON public.country_calendar_day FOR SELECT TO app_build USING (true);
GRANT SELECT ON public.country_calendar_day TO app_build;

CREATE POLICY partner_capacity_day_staff ON public.partner_capacity_day FOR ALL TO app_web
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY partner_capacity_day_partner ON public.partner_capacity_day FOR ALL TO app_web
  USING (app_is_partner_of(partner_id)) WITH CHECK (app_is_partner_of(partner_id));
REVOKE ALL ON public.partner_capacity_day FROM app_build;

/* ---------------------------------------------------------------------------
 * F. The flag
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('delivery.capacity', 'Florist capacity decides which dates can be ordered for a destination (spec 024). Off: no date is ever fully booked there and placement does not check capacity; routing still uses each florist''s capacity on the date.', false);

RESET ROLE;
