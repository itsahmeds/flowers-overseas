-- Rollback of 0073_more_destinations (spec 051 §5.1, AC-5; TASK-657). Guarded, in three steps:
--
--   1. refuse, naming the table, while any row anywhere references one of the 21 countries: a
--      waiting-list signup, a florist or its city, a calendar day, a price, an order, a review,
--      and every other table with a foreign key to `country`. `waitlist_signup` and the
--      content tables would otherwise be deleted with the country by their ON DELETE CASCADE.
--      `occasion_country` alone is not a refusal: its rows are the seed's projection of
--      `seed/data/occasion-country.json`, rebuilt by the next seed, and they cascade;
--   2. delete exactly the 21 rows;
--   3. refuse while any `country.vat_rate_bp` is still null, otherwise restore NOT NULL.
--
-- The currency rows stay: they may predate 0073 (the seed writes them) and are harmless.
-- Revert the registry rows in `src/config/countries.ts` and deploy that first: the database
-- registry needs a row for every file destination, and the reverse order is safe.

SET LOCAL ROLE app_owner;

DO $$
DECLARE
  v_codes constant text[] := ARRAY[
    'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'GR', 'HU',
    'IE', 'LV', 'LT', 'LU', 'MT', 'PT', 'SK', 'SI', 'SE', 'GB'];
  v_ids uuid[];
  v_table text;
BEGIN
  SELECT coalesce(array_agg(id), '{}') INTO v_ids
    FROM public.country WHERE iso2 = ANY (v_codes);

  v_table := CASE
    WHEN EXISTS (SELECT 1 FROM public.waitlist_signup WHERE country_iso2 = ANY (v_codes))
      THEN 'waitlist_signup'
    WHEN EXISTS (SELECT 1 FROM public.fulfillment_partner WHERE country_id = ANY (v_ids))
      THEN 'fulfillment_partner'
    WHEN EXISTS (SELECT 1 FROM public.partner_application WHERE country_id = ANY (v_ids))
      THEN 'partner_application'
    WHEN EXISTS (SELECT 1 FROM public.city WHERE country_id = ANY (v_ids))
      THEN 'city'
    WHEN EXISTS (SELECT 1 FROM public.region WHERE country_id = ANY (v_ids))
      THEN 'region'
    WHEN EXISTS (SELECT 1 FROM public.country_calendar_day WHERE country_id = ANY (v_ids))
      THEN 'country_calendar_day'
    WHEN EXISTS (SELECT 1 FROM public.country_holiday WHERE country_id = ANY (v_ids))
      THEN 'country_holiday'
    WHEN EXISTS (SELECT 1 FROM public.capacity_watch WHERE country_id = ANY (v_ids))
      THEN 'capacity_watch'
    WHEN EXISTS (SELECT 1 FROM public.country_price WHERE country_id = ANY (v_ids))
      THEN 'country_price'
    WHEN EXISTS (SELECT 1 FROM public.addon_country_price WHERE country_id = ANY (v_ids))
      THEN 'addon_country_price'
    WHEN EXISTS (SELECT 1 FROM public.product_rank_signal WHERE country_id = ANY (v_ids))
      THEN 'product_rank_signal'
    WHEN EXISTS (SELECT 1 FROM public.discount_code_country WHERE country_id = ANY (v_ids))
      THEN 'discount_code_country'
    WHEN EXISTS (SELECT 1 FROM public.blog_post_country WHERE country_id = ANY (v_ids))
      THEN 'blog_post_country'
    WHEN EXISTS (SELECT 1 FROM public.country_translation WHERE country_id = ANY (v_ids))
      THEN 'country_translation'
    WHEN EXISTS (SELECT 1 FROM public.country_locale_content WHERE country_id = ANY (v_ids))
      THEN 'country_locale_content'
    WHEN EXISTS (SELECT 1 FROM public."order" WHERE destination_country_id = ANY (v_ids))
      THEN 'order'
    WHEN EXISTS (SELECT 1 FROM public.checkout_draft_line WHERE destination_country_id = ANY (v_ids))
      THEN 'checkout_draft_line'
    WHEN EXISTS (SELECT 1 FROM public.subscription WHERE destination_country_id = ANY (v_ids))
      THEN 'subscription'
    WHEN EXISTS (SELECT 1 FROM public.review WHERE destination_country_id = ANY (v_ids))
      THEN 'review'
    WHEN EXISTS (SELECT 1 FROM public.recipient_address WHERE country_id = ANY (v_ids))
      THEN 'recipient_address'
    WHEN EXISTS (SELECT 1 FROM public.saved_recipient WHERE country_id = ANY (v_ids))
      THEN 'saved_recipient'
  END;
  IF v_table IS NOT NULL THEN
    RAISE EXCEPTION
      '0073 rollback refused: % still references one of the 21 destinations of spec 051; remove those rows first',
      v_table;
  END IF;

  DELETE FROM public.country WHERE iso2 = ANY (v_codes);

  IF EXISTS (SELECT 1 FROM public.country WHERE vat_rate_bp IS NULL) THEN
    RAISE EXCEPTION
      '0073 rollback refused: country.vat_rate_bp is null on a row; set every rate before NOT NULL can return';
  END IF;
END
$$;

ALTER TABLE public.country ALTER COLUMN vat_rate_bp SET NOT NULL;

-- The 21 link switches (and any scope rows an admin gave them), as `0069`'s down file does.
DELETE FROM public.feature_flag_scope WHERE flag_key IN (
  'link.corridor-at', 'link.corridor-be', 'link.corridor-bg', 'link.corridor-hr', 'link.corridor-cy', 'link.corridor-cz', 'link.corridor-dk', 'link.corridor-ee', 'link.corridor-fi', 'link.corridor-gr', 'link.corridor-hu', 'link.corridor-ie', 'link.corridor-lv', 'link.corridor-lt', 'link.corridor-lu', 'link.corridor-mt', 'link.corridor-pt', 'link.corridor-sk', 'link.corridor-si', 'link.corridor-se', 'link.corridor-gb'
);
DELETE FROM public.feature_flag WHERE key IN (
  'link.corridor-at', 'link.corridor-be', 'link.corridor-bg', 'link.corridor-hr', 'link.corridor-cy', 'link.corridor-cz', 'link.corridor-dk', 'link.corridor-ee', 'link.corridor-fi', 'link.corridor-gr', 'link.corridor-hu', 'link.corridor-ie', 'link.corridor-lv', 'link.corridor-lt', 'link.corridor-lu', 'link.corridor-mt', 'link.corridor-pt', 'link.corridor-sk', 'link.corridor-si', 'link.corridor-se', 'link.corridor-gb'
);

RESET ROLE;
