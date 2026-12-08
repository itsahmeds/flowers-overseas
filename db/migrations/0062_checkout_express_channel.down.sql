-- Rollback of 0062_checkout_express_channel (spec 013 §14 A-founder-2026-10-25a X.10; TASK-421).
-- Pre-production only. The column did not exist before 0062, so restoring the CHECK as 0062
-- found it means dropping the column: no order holds `checkout_express` afterwards. The five flag
-- rows are 0062's own (no earlier migration seeds them), so their scope rows and rows go.

SET LOCAL ROLE app_owner;

DELETE FROM public.feature_flag_scope
 WHERE flag_key IN ('checkout.express_checkout', 'payments.method.card',
                    'payments.method.apple_pay', 'payments.method.google_pay',
                    'payments.method.link');
DELETE FROM public.feature_flag
 WHERE key IN ('checkout.express_checkout', 'payments.method.card',
               'payments.method.apple_pay', 'payments.method.google_pay',
               'payments.method.link');

ALTER TABLE public."order" DROP CONSTRAINT IF EXISTS order_checkout_channel_check;
ALTER TABLE public."order" DROP COLUMN IF EXISTS checkout_channel;

RESET ROLE;
