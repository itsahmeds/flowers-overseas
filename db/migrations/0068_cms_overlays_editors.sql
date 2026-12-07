-- 0068_cms_overlays_editors: spec 012b slice B, the locale and site-link switches and the
-- country and content editors (spec 012b §2.9, §5.1 item 4, AC-34, AC-35, AC-37; TASK-304,
-- TASK-305).
--
-- Numbered 0068 (orchestrator, 2026-12-08): main ends at 0066, 0067 is TASK-416's.
--
--   flag rows           one `locale.{code}` row per launch locale but `en` (0009's rows, updated) (the x-default, which
--                       must stay shown) and one `link.{id}` row per site link, each with today's
--                       file value as its default (`shown`, `published`). `src/config/feature-flags.ts`
--                       registers the same keys; `tests/unit/cms-overlays.test.ts` pins the two.
--                       The overlay reads only a key's global scope row, so a key nobody toggled
--                       keeps following its file (`src/config/site-overlays.ts`).
--   copy hashes         `review_copy_hash()`: `fo.review.{kind}.v1` then each field as `|~` (NULL)
--                       or `|{UTF-8 byte length}:{value}`, the twin of `translationCopyHash()` in
--                       `src/modules/i18n/attestation.ts`. Category copy: name, slug, description,
--                       SEO title, SEO description; add-on copy: name, description; occasion copy:
--                       name, slug, intro. The subject's ref is the entity's natural key.
--   review_subject_hash()  learns the three kinds (0024's body otherwise unchanged).
--   review_copy_write_guard()  BEFORE INSERT OR UPDATE on `category_translation`,
--                       `addon_translation` and `occasion_translation`: the review columns change
--                       only under `app.allow_review_write` (`REVIEW_DIRECT_WRITE`), `reviewed =
--                       true` only with an `approved` ledger row for the current hash written in
--                       this transaction (`REVIEW_WITHOUT_ATTESTATION`), and a text edit of a
--                       reviewed row un-reviews it. 0023's rules, for the three copy tables.
--   audit               `audit_row_change()` (0016) on `country_holiday`, `occasion_country`,
--                       `addon`, `addon_translation`, `addon_country_price`,
--                       `category_translation`, `occasion_translation` (§5.1 item 4).
--
-- `country_locale_content` (§5.1 item 4) keeps no review triple and is not edited by these tasks;
-- its guard is left to the task that edits it (TASK-305 brief, carry-forward).
--
-- Rollback: `0068_cms_overlays_editors.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * the switch rows
 * ------------------------------------------------------------------------ */

-- The three locale keys exist since 0009 ("The de locale is published.", off, never read: the
-- flags page listed them as orphans); they take the switch's description and the file's default.
UPDATE public.feature_flag f
   SET description = v.description, enabled_default = v.enabled_default
  FROM (VALUES
  ('locale.en-gb', 'English (United Kingdom) is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.', true),
  ('locale.de', 'German is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.', false),
  ('locale.pl', 'Polish is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.', false)
  ) AS v(key, description, enabled_default)
 WHERE f.key = v.key;

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('link.locale-home', 'The site may link to "locale-home" (spec 003): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.search', 'The site may link to "search" (spec 045): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.sign-in', 'The site may link to "sign-in" (spec 019): off, no page draws the link (spec 012b). On only while its page exists.', false),
  ('link.my-orders', 'The site may link to "my-orders" (spec 019): off, no page draws the link (spec 012b). On only while its page exists.', false),
  ('link.basket', 'The site may link to "basket" (spec 010): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.for-florists', 'The site may link to "for-florists" (spec 011): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.destinations', 'The site may link to "destinations" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.occasions', 'The site may link to "occasions" (spec 008): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.track-order', 'The site may link to "track-order" (spec 018): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.delivery-times', 'The site may link to "delivery-times" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.guarantee', 'The site may link to "guarantee" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.how-it-works', 'The site may link to "how-it-works" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.for-business', 'The site may link to "for-business" (spec 048): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.help-and-contact', 'The site may link to "help-and-contact" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.imprint', 'The site may link to "imprint" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.blog', 'The site may link to "blog" (spec 044): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.terms', 'The site may link to "terms" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.privacy', 'The site may link to "privacy" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.cookies', 'The site may link to "cookies" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.withdrawal-and-refunds', 'The site may link to "withdrawal-and-refunds" (spec 041): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.reviews', 'The site may link to "reviews" (spec 022): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.review-policy', 'The site may link to "review-policy" (spec 022): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-pl', 'The site may link to "corridor-pl" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-de', 'The site may link to "corridor-de" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-fr', 'The site may link to "corridor-fr" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-es', 'The site may link to "corridor-es" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-it', 'The site may link to "corridor-it" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-ro', 'The site may link to "corridor-ro" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.corridor-nl', 'The site may link to "corridor-nl" (spec 007): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.country-shop-root', 'The site may link to "country-shop-root" (spec 008): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.country-category', 'The site may link to "country-category" (spec 008): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.country-occasion', 'The site may link to "country-occasion" (spec 008): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.occasion-hub', 'The site may link to "occasion-hub" (spec 008): off, no page draws the link (spec 012b). On only while its page exists.', true),
  ('link.product', 'The site may link to "product" (spec 009): off, no page draws the link (spec 012b). On only while its page exists.', true);

/* ---------------------------------------------------------------------------
 * the copy subjects' hash
 * ------------------------------------------------------------------------ */

CREATE FUNCTION public.review_copy_hash(p_kind text, p_fields text[])
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path = pg_catalog, public
AS $fn$
  SELECT encode(sha256(convert_to(
    'fo.review.' || p_kind || '.v1'
      || coalesce((SELECT string_agg(public.review_hash_part(f), '' ORDER BY i)
                   FROM unnest(p_fields) WITH ORDINALITY AS u(f, i)), ''),
    'UTF8')), 'hex')
$fn$;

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
    WHEN 'category_translation' THEN (
      SELECT public.review_copy_hash('category_translation',
               ARRAY[t.name, t.slug, t.description_md, t.seo_title, t.seo_description])
      FROM public.category c
      JOIN public.category_translation t ON t.category_id = c.id AND t.locale_code = p_locale_code
      WHERE c.key = p_ref)
    WHEN 'addon_translation' THEN (
      SELECT public.review_copy_hash('addon_translation', ARRAY[t.name, t.description_md])
      FROM public.addon a
      JOIN public.addon_translation t ON t.addon_id = a.id AND t.locale_code = p_locale_code
      WHERE a.key = p_ref)
    WHEN 'occasion_translation' THEN (
      SELECT public.review_copy_hash('occasion_translation', ARRAY[t.name, t.slug, t.intro_md])
      FROM public.occasion o
      JOIN public.occasion_translation t ON t.occasion_id = o.id AND t.locale_code = p_locale_code
      WHERE o.key = p_ref)
  END
$fn$;

/* ---------------------------------------------------------------------------
 * review_copy_write_guard(): one writer for the copy tables' review columns
 * ------------------------------------------------------------------------ */

CREATE FUNCTION public.review_copy_write_guard() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $fn$
DECLARE
  v_new_review jsonb;
  v_old_review jsonb;
  v_new_text   text[];
  v_old_text   text[];
  v_written    boolean;
  v_ref        text;
  v_hash       text;
BEGIN
  -- The review columns and the hashed text of each table; `occasion_translation` keeps only
  -- `reviewed`.
  IF TG_TABLE_NAME = 'category_translation' THEN
    v_new_text := ARRAY[NEW.name, NEW.slug, NEW.description_md, NEW.seo_title, NEW.seo_description];
    SELECT c.key INTO v_ref FROM public.category c WHERE c.id = NEW.category_id;
  ELSIF TG_TABLE_NAME = 'addon_translation' THEN
    v_new_text := ARRAY[NEW.name, NEW.description_md];
    SELECT a.key INTO v_ref FROM public.addon a WHERE a.id = NEW.addon_id;
  ELSE
    v_new_text := ARRAY[NEW.name, NEW.slug, NEW.intro_md];
    SELECT o.key INTO v_ref FROM public.occasion o WHERE o.id = NEW.occasion_id;
  END IF;
  v_new_review := jsonb_build_object(
    'reviewed', to_jsonb(NEW) -> 'reviewed',
    'reviewed_by', to_jsonb(NEW) -> 'reviewed_by',
    'reviewed_at', to_jsonb(NEW) -> 'reviewed_at');

  IF TG_OP = 'INSERT' THEN
    v_written := NEW.reviewed OR coalesce(v_new_review ->> 'reviewed_by', v_new_review ->> 'reviewed_at') IS NOT NULL;
  ELSE
    v_old_review := jsonb_build_object(
      'reviewed', to_jsonb(OLD) -> 'reviewed',
      'reviewed_by', to_jsonb(OLD) -> 'reviewed_by',
      'reviewed_at', to_jsonb(OLD) -> 'reviewed_at');
    IF TG_TABLE_NAME = 'category_translation' THEN
      v_old_text := ARRAY[OLD.name, OLD.slug, OLD.description_md, OLD.seo_title, OLD.seo_description];
    ELSIF TG_TABLE_NAME = 'addon_translation' THEN
      v_old_text := ARRAY[OLD.name, OLD.description_md];
    ELSE
      v_old_text := ARRAY[OLD.name, OLD.slug, OLD.intro_md];
    END IF;
    v_written := v_new_review IS DISTINCT FROM v_old_review;
    -- An edit of the hashed text of a reviewed row that does not touch the review columns
    -- un-reviews it.
    IF NOT v_written AND NEW.reviewed AND v_new_text IS DISTINCT FROM v_old_text THEN
      NEW.reviewed := false;
      RETURN NEW;
    END IF;
  END IF;

  IF NOT v_written THEN
    RETURN NEW;
  END IF;

  IF coalesce(current_setting('app.allow_review_write', true), '') <> 'on' THEN
    RAISE EXCEPTION 'REVIEW_DIRECT_WRITE: %.% review columns change only through attest()',
      TG_TABLE_NAME, TG_OP
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.reviewed THEN
    v_hash := public.review_copy_hash(TG_TABLE_NAME, v_new_text);
    IF NOT EXISTS (
      SELECT 1 FROM public.review_attestation a
      WHERE a.subject_kind = TG_TABLE_NAME
        AND a.subject_ref = v_ref
        AND a.locale_code = NEW.locale_code
        AND a.decision = 'approved'
        AND a.value_hash = v_hash
        AND public.review_row_is_own(a.xmin)
    ) THEN
      RAISE EXCEPTION 'REVIEW_WITHOUT_ATTESTATION: % needs an approved review_attestation row for its current hash in this transaction',
        TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER category_translation_review_write_guard
  BEFORE INSERT OR UPDATE ON public.category_translation
  FOR EACH ROW EXECUTE FUNCTION public.review_copy_write_guard();
CREATE TRIGGER addon_translation_review_write_guard
  BEFORE INSERT OR UPDATE ON public.addon_translation
  FOR EACH ROW EXECUTE FUNCTION public.review_copy_write_guard();
CREATE TRIGGER occasion_translation_review_write_guard
  BEFORE INSERT OR UPDATE ON public.occasion_translation
  FOR EACH ROW EXECUTE FUNCTION public.review_copy_write_guard();

REVOKE EXECUTE ON FUNCTION public.review_copy_write_guard() FROM PUBLIC;

/* ---------------------------------------------------------------------------
 * the audit trail (§5.1 item 4)
 * ------------------------------------------------------------------------ */

CREATE TRIGGER country_holiday_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.country_holiday
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('country_id', 'date');
CREATE TRIGGER occasion_country_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.occasion_country
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('occasion_id', 'country_id');
CREATE TRIGGER addon_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.addon
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('id');
CREATE TRIGGER addon_translation_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.addon_translation
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('addon_id', 'locale_code');
CREATE TRIGGER addon_country_price_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.addon_country_price
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('addon_id', 'country_id', 'active_from');
CREATE TRIGGER category_translation_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.category_translation
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('category_id', 'locale_code');
CREATE TRIGGER occasion_translation_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.occasion_translation
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('occasion_id', 'locale_code');

RESET ROLE;
