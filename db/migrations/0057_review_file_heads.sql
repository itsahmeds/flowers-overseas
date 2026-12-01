-- 0057_review_file_heads: the build's one read of the review ledger for repository text
-- (spec 012b §2.9, §2.0 item 2, AC-30, AC-32; TASK-302).
--
-- Numbered 0057, the next free number after main's 0056, as the work order of 2026-12-01 allows
-- (noted in the PR for the orchestrator).
--
-- Slice B moves the review of UI strings, guide files and info and legal page files to the
-- ledger. Their text stays in the repository, so a page's review is the ledger's answer for the
-- text the build compiles: the build reads the newest ledger row of every repository subject and
-- writes it into the generated index the render path reads (`pnpm review:index`).
--
--   A. `review_file_heads()`: the newest row per (kind, reference, locale) of the three repository
--      kinds — kind, reference, locale, value hash, source hash, decision, channel and the UTC day
--      it was attested; never the attester's name or user id (§8). SECURITY DEFINER under
--      `app_owner`, because `review_attestation`'s RLS admits staff only and the build login
--      (`app_build`, RLS context `public`) is not staff.
--   B. EXECUTE for `app_build` and `app_web` only.
--
-- Rollback: `0057_review_file_heads.down.sql`.

SET LOCAL ROLE app_owner;

CREATE FUNCTION public.review_file_heads()
  RETURNS TABLE (
    subject_kind text,
    subject_ref  text,
    locale_code  text,
    value_hash   text,
    source_hash  text,
    decision     text,
    channel      text,
    attested_day text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $fn$
  SELECT DISTINCT ON (a.subject_kind, a.subject_ref, a.locale_code)
         a.subject_kind, a.subject_ref, a.locale_code, a.value_hash::text, a.source_hash::text,
         a.decision, a.channel,
         to_char(a.attested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
  FROM public.review_attestation a
  WHERE a.subject_kind IN ('message', 'corridor_file', 'info_page_file')
    AND a.locale_code IS NOT NULL
  ORDER BY a.subject_kind, a.subject_ref, a.locale_code, a.attested_at DESC,
           (a.channel = 'admin') DESC, a.id DESC
$fn$;

REVOKE EXECUTE ON FUNCTION public.review_file_heads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_file_heads() TO app_build, app_web;

RESET ROLE;
