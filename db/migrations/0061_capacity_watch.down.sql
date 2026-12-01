-- Rollback of 0061_capacity_watch (spec 024 §5.2; TASK-499): the table (its policy goes with it).

SET LOCAL ROLE app_owner;

DROP TABLE IF EXISTS public.capacity_watch;

RESET ROLE;
