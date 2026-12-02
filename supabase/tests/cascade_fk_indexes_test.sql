-- #442 DB-11: foreign keys with a delete action have an index on the
-- referencing column, so deleting a Task or a Comment does not scan the table.
begin;
create extension if not exists pgtap with schema extensions;

select plan(2);

select has_index(
  'public',
  'sprint_events',
  'sprint_events_task_id_idx',
  array['task_id'],
  'sprint_events.task_id (on delete set null) has an index'
);

select has_index(
  'public',
  'task_comments',
  'task_comments_parent_id_idx',
  array['parent_id'],
  'task_comments.parent_id (on delete cascade) has an index'
);

select * from finish();
rollback;
