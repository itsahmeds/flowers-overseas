-- The data flips of the express checkout origin (TASK-422, tests/e2e/express-layout-shift.spec.ts).
-- A throwaway CI or scratch database only, never a real one: the same flips an admin makes in
-- /admin/flags. `checkout.open` for PL is the e2e job's own flip (ci.yml, TASK-208).
UPDATE public.feature_flag SET enabled_default = true, updated_at = now()
 WHERE key IN ('payments.stripe', 'payments.method.card',
               'payments.method.google_pay', 'payments.method.link');
INSERT INTO public.feature_flag_scope (flag_key, scope, scope_ref, enabled) VALUES
  ('checkout.open', 'country', 'PL', true),
  ('checkout.express_checkout', 'locale', 'en-gb', true),
  ('checkout.express_checkout', 'country', 'PL', true)
ON CONFLICT (flag_key, scope, scope_ref) DO UPDATE SET enabled = true, updated_at = now();
