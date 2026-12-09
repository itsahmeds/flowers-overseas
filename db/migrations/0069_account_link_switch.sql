-- 0069_account_link_switch: the `link.account` switch row for the site link spec 018 §5.3 "Chrome"
-- and §14 C.13 add (TASK-555): the header's Account and the footer's "Your account".
--
--   flag row            one `link.account` row, as 0068 seeds one `link.{id}` row per site link,
--                       with the file value (`published: true`) as its default. Whether the
--                       chrome draws the link in a locale is still the `account.open` flag's
--                       answer; this switch is spec 012b's permission over it. A data row only:
--                       no table, column or policy changes. `tests/unit/cms-overlays.test.ts`
--                       pins it beside 0068's rows.

SET LOCAL ROLE app_owner;

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('link.account', 'The site may link to "account" (spec 018): off, no page draws the link (spec 012b). On only while its page exists.', true);

RESET ROLE;
