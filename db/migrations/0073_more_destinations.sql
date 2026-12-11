-- 0073_more_destinations: the 21 new destinations of spec 051 as `country` rows, and
-- `country.vat_rate_bp` nullable (spec 051 §2.1 bullet 5, §5.1, AC-5; TASK-657).
--
--   currency rows       the currencies the 21 use (EUR, CZK, DKK, HUF, SEK, GBP), each with the
--                       exponent and rounding style of `src/config/currencies.ts`, inserted only
--                       where missing, so this file works on a fresh database before any seed.
--                       An existing row (the seed's) is left exactly as it is.
--   vat_rate_bp         nullable: no flower VAT rate has been agreed for a country with no
--                       florist, and the go-live preflight already models a missing rate
--                       (`vatRateMissing`, `setGoLiveFiscalFields` "each set only while null").
--                       Order lines and prices keep their own NOT NULL column. The range check
--                       `country_vat_rate_bp_check` stays and passes a null.
--   country rows        AT, BE, BG, HR, CY, CZ, DK, EE, FI, GR, HU, IE, LV, LT, LU, MT, PT, SK,
--                       SI, SE and GB: `demo`, guide unpublished, no VAT rate, no supply model, no
--                       delivery days, no Sunday delivery, weight 0, `seed`. Currency and zone are
--                       `src/config/destination-facts.data.ts`'s (spec 051 Appendix C), which
--                       `tests/integration/more-destinations-migration.test.ts` holds equal. A row
--                       that already exists is left as it is.
--
-- Migrations run before a deploy takes traffic (spec 040's `preDeployCommand`), so the rows exist
-- before the registry that lists these countries boots.
--
-- Rollback: `0073_more_destinations.down.sql` (guarded: refuses while any of the 21 is referenced).

SET LOCAL ROLE app_owner;

INSERT INTO public.currency (code, minor_unit_exponent, rounding_style)
VALUES
  ('EUR', 2, 'x90'),
  ('GBP', 2, 'x90'),
  ('CZK', 2, 'x90'),
  ('HUF', 0, 'x90'),
  ('SEK', 2, 'x90'),
  ('DKK', 2, 'x90')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.country ALTER COLUMN vat_rate_bp DROP NOT NULL;

INSERT INTO public.country
  (iso2, status, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local, delivery_days,
   sunday_delivery, guide_published, supply_model, sort_weight, source)
SELECT v.iso2, 'demo', v.currency_code, NULL, v.iana_zone, NULL, '{}'::text[],
       'none', false, NULL, 0, 'seed'
  FROM (VALUES
  ('AT', 'EUR', 'Europe/Vienna'),
  ('BE', 'EUR', 'Europe/Brussels'),
  ('BG', 'EUR', 'Europe/Sofia'),
  ('HR', 'EUR', 'Europe/Zagreb'),
  ('CY', 'EUR', 'Asia/Nicosia'),
  ('CZ', 'CZK', 'Europe/Prague'),
  ('DK', 'DKK', 'Europe/Copenhagen'),
  ('EE', 'EUR', 'Europe/Tallinn'),
  ('FI', 'EUR', 'Europe/Helsinki'),
  ('GR', 'EUR', 'Europe/Athens'),
  ('HU', 'HUF', 'Europe/Budapest'),
  ('IE', 'EUR', 'Europe/Dublin'),
  ('LV', 'EUR', 'Europe/Riga'),
  ('LT', 'EUR', 'Europe/Vilnius'),
  ('LU', 'EUR', 'Europe/Luxembourg'),
  ('MT', 'EUR', 'Europe/Malta'),
  ('PT', 'EUR', 'Europe/Lisbon'),
  ('SK', 'EUR', 'Europe/Bratislava'),
  ('SI', 'EUR', 'Europe/Ljubljana'),
  ('SE', 'SEK', 'Europe/Stockholm'),
  ('GB', 'GBP', 'Europe/London')
  ) AS v(iso2, currency_code, iana_zone)
ON CONFLICT (iso2) DO NOTHING;

RESET ROLE;
