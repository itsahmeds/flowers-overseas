-- Rollback of 0067_customer_user_linked_at (spec 018 S.4; TASK-416): the column goes. The links
-- themselves (`user_id`) stay; "Your emails" then shows added addresses without a date.

SET LOCAL ROLE app_owner;

ALTER TABLE public.customer DROP COLUMN IF EXISTS user_linked_at;

RESET ROLE;
