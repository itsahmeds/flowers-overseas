-- 0072_locale_de_pl_shown: the `locale.de` and `locale.pl` switch rows follow their file value
-- (spec 003 §14 A-orchestrator-2026-12-10c item 5; TASK-636).
--
--   flag rows           `src/config/locales.data.ts` now shows `de` and `pl`, so the switch
--                       defaults 0068 seeded (false, the file value of its day) become true, as
--                       0068 seeds "each switch with its file value, so it changes nothing until
--                       turned". Neither switch makes a locale indexable: that stays spec 012b's
--                       review gate (machine drafts: noindex, out of hreflang and the sitemaps).
--                       A data row change only: no table, column or policy changes, and a scope
--                       row an admin wrote on either switch is left as it is.
--
-- Rollback: `0072_locale_de_pl_shown.down.sql`.

SET LOCAL ROLE app_owner;

UPDATE public.feature_flag f
   SET enabled_default = v.enabled_default
  FROM (VALUES
  ('locale.de', 'German is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.', true),
  ('locale.pl', 'Polish is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.', true)
  ) AS v(key, description, enabled_default)
 WHERE f.key = v.key;

RESET ROLE;
