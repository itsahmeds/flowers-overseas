-- 0064_search_insights: site search's anonymised insight counts (spec 045 §2.8, §2.10, §5.1
-- "NNNN_search_insights", §8; AC-24, AC-32; TASK-407).
--
-- Numbered 0064: the next after main's last (0063_catalogue_import) when this branch was pushed.
--
--   A. `search_query_daily`: per (day, locale, destination, normalised query, outcome) a count. A
--      query is stored only when `isStorableQuery` passes (`src/modules/search/insights.ts`); the
--      CHECK on `query_norm` is the database's copy of its shape, so a name, an address, a phone
--      number or an email address cannot be written here even by a bug in the application.
--   B. `search_day_total`: per (day, locale, destination) the searches, those with no result and
--      those whose words were withheld (counted, never stored).
--   C. RLS on both: the flush writes in the system context (`withSystemContext`), an admin session
--      reads (`/admin/search`, whose permission check runs first); no grant to `app_build`, no
--      customer, partner or public policy. No audit trigger: no admin-entered data, and an audit
--      row per flush would be noise.
--   D. Retention: query rows 90 days after `day`, totals 400 days after `day`, deleted by the
--      existing `retention.sweep`.
--
-- No IP address, user agent, cookie, session, user id or time of day is stored anywhere here.
--
-- Rollback: `0064_search_insights.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. search_query_daily
 * ------------------------------------------------------------------------ */

CREATE TABLE public.search_query_daily (
  day              date    NOT NULL,
  locale_code      text    NOT NULL,
  destination_iso2 char(2) NOT NULL,
  query_norm       text    NOT NULL,
  outcome          text    NOT NULL,
  searches         integer NOT NULL,
  CONSTRAINT search_query_daily_pkey
    PRIMARY KEY (day, locale_code, destination_iso2, query_norm, outcome),
  CONSTRAINT search_query_daily_locale_code_locale_code_fk
    FOREIGN KEY (locale_code) REFERENCES public.locale (code) ON DELETE RESTRICT,
  CONSTRAINT search_query_daily_destination_iso2_check
    CHECK (destination_iso2 ~ '^[A-Z]{2}$'),
  CONSTRAINT search_query_daily_query_norm_check
    CHECK (char_length(query_norm) BETWEEN 2 AND 40 AND query_norm ~ '^[a-z]+( [a-z]+){0,3}$'),
  CONSTRAINT search_query_daily_outcome_check
    CHECK (outcome IN ('results', 'none')),
  CONSTRAINT search_query_daily_searches_check
    CHECK (searches >= 1)
);

COMMENT ON TABLE public.search_query_daily IS
  'Spec 045 §2.10: anonymised search counts per day, locale, destination, normalised query and outcome. Only queries isStorableQuery keeps; no identifier, no time of day.';

/* ---------------------------------------------------------------------------
 * B. search_day_total
 * ------------------------------------------------------------------------ */

CREATE TABLE public.search_day_total (
  day                date    NOT NULL,
  locale_code        text    NOT NULL,
  destination_iso2   char(2) NOT NULL,
  searches           integer NOT NULL,
  no_result_searches integer NOT NULL,
  withheld_searches  integer NOT NULL,
  CONSTRAINT search_day_total_pkey PRIMARY KEY (day, locale_code, destination_iso2),
  CONSTRAINT search_day_total_locale_code_locale_code_fk
    FOREIGN KEY (locale_code) REFERENCES public.locale (code) ON DELETE RESTRICT,
  CONSTRAINT search_day_total_destination_iso2_check
    CHECK (destination_iso2 ~ '^[A-Z]{2}$'),
  CONSTRAINT search_day_total_searches_check CHECK (searches >= 0),
  CONSTRAINT search_day_total_no_result_searches_check
    CHECK (no_result_searches BETWEEN 0 AND searches),
  CONSTRAINT search_day_total_withheld_searches_check
    CHECK (withheld_searches BETWEEN 0 AND searches)
);

COMMENT ON TABLE public.search_day_total IS
  'Spec 045 §2.10: search totals per day, locale and destination, including the searches with no result and those whose words were withheld. Counts only.';

/* ---------------------------------------------------------------------------
 * C. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.search_query_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_day_total ENABLE ROW LEVEL SECURITY;

CREATE POLICY search_query_daily_system ON public.search_query_daily FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

CREATE POLICY search_query_daily_admin ON public.search_query_daily FOR SELECT TO app_web
  USING (public.app_current_role() = 'admin');

CREATE POLICY search_day_total_system ON public.search_day_total FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

CREATE POLICY search_day_total_admin ON public.search_day_total FOR SELECT TO app_web
  USING (public.app_current_role() = 'admin');

/* ---------------------------------------------------------------------------
 * D. Retention
 * ------------------------------------------------------------------------ */

INSERT INTO public.retention_policy (key, entity_table, basis, retention_days, action, legal_note) VALUES
  ('search_query_daily', 'search_query_daily', 'Art. 6(1)(f) legitimate interest (catalogue and search improvement, anonymised counts)', 90, 'delete',
   'Spec 045 §2.10, §8: a stored query count is deleted 90 days after its day. Only queries isStorableQuery keeps, with no identifier.'),
  ('search_day_total', 'search_day_total', 'Art. 6(1)(f) legitimate interest (catalogue and search improvement, counts only)', 400, 'delete',
   'Spec 045 §2.10, §8: a day''s search totals are deleted 400 days after the day. Counts only, no words.');

RESET ROLE;
