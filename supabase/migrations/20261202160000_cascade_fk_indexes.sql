-- #442 DB-11: indexes on two foreign keys that have a delete action.
--
-- Deleting a referenced row makes Postgres find the referencing rows. Without an
-- index on the referencing column that is a sequential scan per deleted row:
--   * sprint_events.task_id -> tasks (on delete set null): every deleted Task
--     scans sprint_events. Deleting a Project deletes all its Tasks;
--   * task_comments.parent_id -> task_comments (on delete cascade): every
--     deleted Comment scans task_comments for its replies.
-- task_comments_task_parent_created_idx starts with task_id, so it does not
-- serve a lookup by parent_id alone. Most rows have no Task or no parent, so
-- the indexes are partial.

create index if not exists sprint_events_task_id_idx
  on public.sprint_events (task_id)
  where task_id is not null;

create index if not exists task_comments_parent_id_idx
  on public.task_comments (parent_id)
  where parent_id is not null;
