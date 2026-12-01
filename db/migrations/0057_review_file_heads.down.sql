-- Rollback of 0057_review_file_heads (spec 012b §2.9; TASK-302): the function and its grants.

SET LOCAL ROLE app_owner;

DROP FUNCTION IF EXISTS public.review_file_heads();

RESET ROLE;
