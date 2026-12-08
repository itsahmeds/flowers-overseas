-- 0067_customer_user_linked_at: when an added address joined the account (spec 018 §14
-- A-founder-2026-10-25a S.4; AC-68; TASK-416).
--
-- "Your emails" shows "Added {date}" under each added address. `buyer_email_claim` rows are swept
-- a day after they expire (S.7) and `customer.created_at` is the guest's first order, so neither
-- records the link. `confirmEmailClaim` sets this column in the transaction that sets `user_id`;
-- "Remove" clears it with `user_id`, and erasure clears it when it pseudonymises the row. It is
-- read only beside a `user_id` that matches the account, and a new link overwrites it.
--
-- No backfill: an address linked before this migration keeps NULL and renders without a date,
-- never a made-up one. No RLS change: the table's policies already scope the column, and only
-- the `system` context writes it.
--
-- Rollback: `0067_customer_user_linked_at.down.sql`.

SET LOCAL ROLE app_owner;

ALTER TABLE public.customer ADD COLUMN user_linked_at timestamptz NULL;

COMMENT ON COLUMN public.customer.user_linked_at IS
  'spec 018 S.4: when an added address was linked to the account; NULL for a primary, a guest, or a link made before 0067.';

RESET ROLE;
