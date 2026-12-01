-- 0062_capacity_watch: what `capacity.watch` last recorded for each destination date
-- (spec 024 §5.2 "Jobs", AC-21, AC-25; TASK-499).
--
-- Numbered 0062 by the orchestrator (work order of 2026-12-01: 0059 TASK-413, 0060 reserved,
-- 0061 TASK-490). Spec 024 §5.1's one migration (`0053_calendar_capacity`) had no place for the
-- watch's memory, and the 80 % and 100 % alerts now go through spec 025's `raiseAlert` (TASK-488),
-- whose open-row deduplication forgets a threshold once the founder resolves its alert; so the
-- watch keeps its own record.
--
--   A. `capacity_watch`: per (destination, date, mode), the capacity state the watch last saw
--      (`open`, `full`, `noFlorists`: a change purges `delivery:{iso2}` once) and the thresholds it
--      has alerted (each once per date). Counts and states only: no order, florist or person.
--      Machine-written telemetry, so spec 012's audit trigger is not attached; the watch deletes a
--      destination's rows a week after their date.
--   B. RLS: read and written only by the watch's system transactions.
--
-- Rollback: `0062_capacity_watch.down.sql`.

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. capacity_watch
 * ------------------------------------------------------------------------ */

CREATE TABLE public.capacity_watch (
  country_id uuid        NOT NULL,
  date       date        NOT NULL,
  mode       text        NOT NULL,
  state      text        NOT NULL,
  alerted    smallint[]  NOT NULL DEFAULT '{}'::smallint[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT capacity_watch_pkey PRIMARY KEY (country_id, date, mode),
  CONSTRAINT capacity_watch_country_id_country_id_fk FOREIGN KEY (country_id)
    REFERENCES public.country (id) ON DELETE RESTRICT,
  CONSTRAINT capacity_watch_mode_check CHECK (mode IN ('live', 'test')),
  CONSTRAINT capacity_watch_state_check CHECK (state IN ('open', 'full', 'noFlorists')),
  CONSTRAINT capacity_watch_alerted_check CHECK (alerted <@ ARRAY[80, 100]::smallint[])
);

COMMENT ON TABLE public.capacity_watch IS
  'Spec 024 §5.2: the capacity state and alerted thresholds capacity.watch last recorded for one destination date. Counts and states only, no personal data.';

/* ---------------------------------------------------------------------------
 * B. RLS
 * ------------------------------------------------------------------------ */

ALTER TABLE public.capacity_watch ENABLE ROW LEVEL SECURITY;

CREATE POLICY capacity_watch_system ON public.capacity_watch FOR ALL TO app_web
  USING (public.app_current_role() = 'system')
  WITH CHECK (public.app_current_role() = 'system');

RESET ROLE;
