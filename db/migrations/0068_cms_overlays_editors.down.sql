-- Rollback of 0068_cms_overlays_editors (spec 012b §2.9; TASK-304, TASK-305): detach the audit
-- triggers and the copy review guard, restore 0024's `review_subject_hash()`, drop the copy hash,
-- delete the link switch rows, return the three locale rows to 0009's text and default, and
-- delete any scope row an admin wrote on a switch. Ledger rows of the three copy
-- kinds stay: the ledger is append-only, and 0023's subject-kind check already allows them.

SET LOCAL ROLE app_owner;

DROP TRIGGER IF EXISTS occasion_translation_audit ON public.occasion_translation;
DROP TRIGGER IF EXISTS category_translation_audit ON public.category_translation;
DROP TRIGGER IF EXISTS addon_country_price_audit ON public.addon_country_price;
DROP TRIGGER IF EXISTS addon_translation_audit ON public.addon_translation;
DROP TRIGGER IF EXISTS addon_audit ON public.addon;
DROP TRIGGER IF EXISTS occasion_country_audit ON public.occasion_country;
DROP TRIGGER IF EXISTS country_holiday_audit ON public.country_holiday;

DROP TRIGGER IF EXISTS occasion_translation_review_write_guard ON public.occasion_translation;
DROP TRIGGER IF EXISTS addon_translation_review_write_guard ON public.addon_translation;
DROP TRIGGER IF EXISTS category_translation_review_write_guard ON public.category_translation;
DROP FUNCTION IF EXISTS public.review_copy_write_guard();

CREATE OR REPLACE FUNCTION public.review_subject_hash(p_kind text, p_ref text, p_locale_code text)
  RETURNS text
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public
AS $fn$
  SELECT CASE p_kind
    WHEN 'product_translation' THEN (
      SELECT public.review_product_copy_hash(
               t.product_id, t.locale_code, t.name, t.slug, t.description_md, t.seo_title,
               t.seo_description)
      FROM public.product p
      JOIN public.product_translation t ON t.product_id = p.id AND t.locale_code = p_locale_code
      WHERE p.sku = p_ref)
    WHEN 'media_asset' THEN (
      SELECT a.checksum_sha256 FROM public.media_asset a
      WHERE a.checksum_sha256 = p_ref AND p_locale_code IS NULL
      LIMIT 1)
    WHEN 'blog_post_revision' THEN (
      SELECT public.review_blog_revision_current_hash(r.id)
      FROM public.blog_post_revision r
      JOIN public.blog_post p ON p.id = r.post_id
      WHERE r.id::text = p_ref AND p.locale_code = p_locale_code)
  END
$fn$;

DROP FUNCTION IF EXISTS public.review_copy_hash(text, text[]);

DELETE FROM public.feature_flag_scope
 WHERE flag_key IN ('locale.en-gb', 'locale.de', 'locale.pl') OR flag_key LIKE 'link.%';
DELETE FROM public.feature_flag WHERE key LIKE 'link.%';
UPDATE public.feature_flag f
   SET description = v.description, enabled_default = false
  FROM (VALUES
    ('locale.de', 'The de locale is published.'),
    ('locale.en-gb', 'The en-gb locale is published.'),
    ('locale.pl', 'The pl locale is published.')
  ) AS v(key, description)
 WHERE f.key = v.key;

RESET ROLE;
