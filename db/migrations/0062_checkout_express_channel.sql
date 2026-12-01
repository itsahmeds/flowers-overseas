-- 0062_checkout_express_channel: the order's checkout channel and the express checkout flags
-- (spec 013 §14 A-founder-2026-10-25a X.6, X.10, AC-63; spec 002 §14 "Checkout express";
-- TASK-421).
--
-- Numbered 0062, the next free number after main's 0061 (orchestrator, 2026-12-01). X.10 places
-- it after spec 010's `NNNN_express_entry` (product page express, E6), which is not planned yet,
-- so `"order".checkout_channel` does not exist on main. As the brief's escalation default says,
-- this migration writes the column with every value present now: `checkout` (every order placed
-- through the four steps) and `checkout_express` (the wallet on step 3). E6's migration adds
-- `express` to the CHECK when it lands.
--
--   A. `"order".checkout_channel`, `checkout` by default, so every existing order reads as a
--      checkout order and placement writes `checkout_express` only from `payExpress`.
--   B. Flags, all off: `checkout.express_checkout` (locale and country scopes; its scope rows
--      are written in admin, never here) and the four method flags `payments.method.card`,
--      `.apple_pay`, `.google_pay` and `.link` (global). No earlier migration seeds any of them;
--      `ON CONFLICT DO NOTHING` keeps "where absent" exact.
--
-- Rollback: `0062_checkout_express_channel.down.sql` (pre-production only, X.10).

SET LOCAL ROLE app_owner;

/* ---------------------------------------------------------------------------
 * A. "order".checkout_channel
 * ------------------------------------------------------------------------ */

ALTER TABLE public."order" ADD COLUMN checkout_channel text NOT NULL DEFAULT 'checkout';
ALTER TABLE public."order"
  ADD CONSTRAINT order_checkout_channel_check
  CHECK (checkout_channel IN ('checkout', 'checkout_express'));

COMMENT ON COLUMN public."order".checkout_channel IS
  'Spec 013 X.10: checkout for an order placed through the checkout steps; checkout_express for one paid with a wallet on step 3.';

/* ---------------------------------------------------------------------------
 * B. Flags, all off
 * ------------------------------------------------------------------------ */

INSERT INTO public.feature_flag (key, description, enabled_default) VALUES
  ('checkout.express_checkout', 'Express checkout (Apple Pay, Google Pay, Link) on step 3 "Your details", per locale and per destination (spec 013 X.2). A live locale stays off until the lawyer confirms the buttons with the block above them.', false),
  ('payments.method.card', 'Card payments in the Payment Element (spec 013 §5.2).', false),
  ('payments.method.apple_pay', 'Apple Pay on step 4 and in express checkout (spec 013 X.6).', false),
  ('payments.method.google_pay', 'Google Pay on step 4 and in express checkout (spec 013 X.6).', false),
  ('payments.method.link', 'Link on step 4 and in express checkout (spec 013 X.5, X.6).', false)
ON CONFLICT (key) DO NOTHING;

RESET ROLE;
