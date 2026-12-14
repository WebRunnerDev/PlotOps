-- TASK-231: `task_status_changes` (ADR 0037) keeps the real time of each
-- change and outlives the Board it was recorded on.
--
-- 1. `changed_at` defaults to `clock_timestamp()`. `now()` is the start of
--    the transaction, so every change one transaction makes (a Task moved
--    with its Subtasks, a column delete) got the same time, and two changes
--    of one Task in one transaction lost their order.
-- 2. `board_id` is set null when its Board is deleted, instead of deleting
--    the row. A Board can only be deleted once no Task is on it
--    (`guard_last_board`, `tasks.board_id on delete restrict`), so the rows
--    it took with it were the history of Tasks that had moved off it, and
--    their Cycle time lost its start. `task_id on delete cascade` stays: a
--    deleted Task (or Project) takes its history with it.
--
-- No reader filters on `task_status_changes.board_id`:
-- `get_board_flow_history` picks rows by the Task's current Board.

alter table public.task_status_changes
  alter column changed_at set default clock_timestamp();

alter table public.task_status_changes
  alter column board_id drop not null;

alter table public.task_status_changes
  drop constraint if exists task_status_changes_board_id_fkey;

alter table public.task_status_changes
  add constraint task_status_changes_board_id_fkey
  foreign key (board_id) references public.boards (id) on delete set null;

comment on column public.task_status_changes.board_id is
  'Board the Task was on after the change; null once that Board is deleted.';

comment on column public.task_status_changes.changed_at is
  'Wall-clock time of the change (clock_timestamp), so changes in one transaction keep their order.';
