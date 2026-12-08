-- BUG-201 / TASK-295: the service role holds what the GitHub Edge Functions
-- (`github-webhook`, `github-backfill`) need to read and move Tasks, on a
-- fresh stack too (migration 20261208120000).
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select ok(
  has_table_privilege('service_role', 'public.tasks', 'SELECT'),
  'service_role can SELECT tasks (candidate Tasks)'
);

select ok(
  has_column_privilege('service_role', 'public.tasks', c, 'UPDATE'),
  format('service_role can UPDATE tasks.%s (merge move)', c)
)
from unnest(array['status', 'position']) as c;

select ok(
  has_table_privilege('service_role', 'public.boards', 'SELECT'),
  'service_role can SELECT boards (merge target mode)'
);
select ok(
  has_table_privilege('service_role', 'public.board_columns', 'SELECT'),
  'service_role can SELECT board_columns (merge target column)'
);
select ok(
  has_table_privilege('service_role', 'public.task_links', 'SELECT'),
  'service_role can SELECT task_links (Done guard: open blockers)'
);
select ok(
  has_table_privilege('service_role', 'public.activity_log', 'INSERT'),
  'service_role can INSERT activity_log (PR and branch changes)'
);

select ok(
  has_function_privilege(
    'service_role', 'public.assert_task_may_enter_done(uuid)', 'EXECUTE'
  ),
  'service_role can EXECUTE assert_task_may_enter_done (Done guard)'
);
select ok(
  has_function_privilege(
    'service_role', 'public.assert_parent_task_may_enter_done(uuid)', 'EXECUTE'
  ),
  'service_role can EXECUTE assert_parent_task_may_enter_done (Done guard)'
);

select * from finish();
rollback;
