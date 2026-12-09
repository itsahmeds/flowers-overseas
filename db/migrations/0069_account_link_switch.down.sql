-- Rollback of 0069_account_link_switch (spec 018 §14 C.13; TASK-555): delete any scope row an
-- admin wrote on the `link.account` switch, then the switch row itself.

SET LOCAL ROLE app_owner;

DELETE FROM public.feature_flag_scope WHERE flag_key = 'link.account';
DELETE FROM public.feature_flag WHERE key = 'link.account';

RESET ROLE;
