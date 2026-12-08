-- Rollback of 0053_calendar_capacity (spec 024 §5.1 "Rollback line", AC-1; TASK-496).
--
-- Guard first. `country_price` can hold a peak surcharge and nothing else of a calendar day, so a
-- day admin entered (`source = 'real'`) that is closed, has an order-by or a cap, or any florist
-- capacity row, is a decision this rollback would lose: the file then raises
-- `CALENDAR_CAPACITY_ROLLBACK_ROWS_IN_USE` and the runner's one transaction means nothing below
-- runs. Otherwise the CHECK is restored, every active peak row with a surcharge is re-expanded
-- into one `peak_day` row per product with an active retail row in its country, and everything is
-- dropped in reverse order. Roll the code back first.

SET LOCAL ROLE app_owner;

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_capacity_day)
     OR EXISTS (
       SELECT 1 FROM public.country_calendar_day
        WHERE retired_at IS NULL AND source = 'real'
          AND (kind = 'closed' OR order_by_days_before IS NOT NULL OR order_cap IS NOT NULL)
     ) THEN
    RAISE EXCEPTION 'CALENDAR_CAPACITY_ROLLBACK_ROWS_IN_USE: florist capacity or a closed, order-by or capped day was set; 0053_calendar_capacity is not rolled back'
      USING ERRCODE = 'restrict_violation';
  END IF;
END
$guard$;

/* F. the flag */
DELETE FROM public.feature_flag_scope WHERE flag_key = 'delivery.capacity';
DELETE FROM public.feature_flag WHERE key = 'delivery.capacity';

/* D. peak_day back into country_price */
ALTER TABLE public.country_price DROP CONSTRAINT country_price_surcharge_kind_check;
ALTER TABLE public.country_price ADD CONSTRAINT country_price_surcharge_kind_check
  CHECK (surcharge_kind IN ('sunday', 'peak_day'));

INSERT INTO public.country_price (product_id, country_id, tier_key, retail_minor, currency_code,
                                  vat_rate_bp, surcharge_kind, active_from, active_to, source)
SELECT r.product_id, d.country_id, NULL, d.surcharge_minor, d.currency_code, r.vat_rate_bp,
       'peak_day', d.date, d.date + 1, d.source
  FROM public.country_calendar_day d
  JOIN LATERAL (
    SELECT DISTINCT ON (p.product_id) p.product_id, p.vat_rate_bp
      FROM public.country_price p
     WHERE p.country_id = d.country_id AND p.surcharge_kind IS NULL AND p.active_to IS NULL
     ORDER BY p.product_id, p.tier_key
  ) r ON true
 WHERE d.retired_at IS NULL AND d.kind = 'peak' AND d.surcharge_minor IS NOT NULL;

/* C. the two columns */
ALTER TABLE public.occasion_country DROP COLUMN IF EXISTS peak;
ALTER TABLE public.order_status DROP COLUMN IF EXISTS holds_capacity;

/* B, A, E. the tables (their policies, triggers and index go with them) */
DROP TABLE public.partner_capacity_day;
DROP TABLE public.country_calendar_day;
DROP FUNCTION IF EXISTS public.country_calendar_day_guard();

RESET ROLE;
