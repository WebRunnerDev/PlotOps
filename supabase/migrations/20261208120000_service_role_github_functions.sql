-- BUG-201 / TASK-295: the service role gets what the GitHub Edge Functions
-- (`github-webhook`, `github-backfill`) need to write Tasks, granted here.
--
-- Both functions run their writes with the service_role key: they read a
-- Repository's Tasks, move a Task to its merge target column, and log the
-- change. Prod has these privileges from the legacy default ACLs (every new
-- table and function exposed to service_role), so this migration changes
-- nothing there. A fresh stack (CI, `supabase/config.toml` leaves
-- `auto_expose_new_tables` unset) grants service_role only what migrations
-- grant, and the functions' integration tests failed there.
--
-- Already granted elsewhere: project_repositories, task_git_links,
-- board_repositories (20261105120000), task_git_link_dismissals
-- (20261106120000), task_status_changes (20261124120000), the rate limiter
-- `consume_edge_rate_limit` (20261016120000) and `is_trusted_system_call`
-- (20261203120000). The functions read no Team or Project row, and Activity,
-- Notifications and status history come from security definer triggers.
--
-- Least privilege, by what the code does (`github-webhook/sync.ts`,
-- `git-links.ts`):
-- - tasks: select (candidate Tasks, the merge target column's last
--   position; the `activity_log` trigger reads the Task's Project), update
--   of status and position only (the merge move);
-- - boards, board_columns: select (merge target mode and columns);
-- - activity_log: insert (the PR / branch change);
-- - task_links and the Done guards: a Task entering a Done column passes
--   the security invoker trigger `tasks_parent_done_guard`, which calls
--   `assert_task_may_enter_done` (open blockers from task_links) and
--   `assert_parent_task_may_enter_done` (Subtasks not Done) with the
--   caller's privileges.

grant select, update (status, position) on public.tasks to service_role;
grant select on public.boards, public.board_columns, public.task_links
  to service_role;
grant insert on public.activity_log to service_role;
grant execute on function
  public.assert_task_may_enter_done(uuid),
  public.assert_parent_task_may_enter_done(uuid)
to service_role;
