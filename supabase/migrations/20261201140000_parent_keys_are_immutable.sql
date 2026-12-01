-- BUG-168 (SEC-4): the keys that place a row under its parent cannot change.
--
-- UPDATE policies check the caller's rights on the row, but nothing stopped
-- the caller from rewriting the key that decides where the row lives:
--
--   * `projects.team_id` — `projects_update_managers` checks
--     `can_manage_project_settings(id)`, which reads `team_id` of the row
--     before the update. An Admin of Team A could move a Project with all its
--     Tasks into any Team B: B's Members saw it, B's 10-Project cap (checked
--     on INSERT only) was bypassed, and `project_repositories.team_id` kept
--     the old Team.
--   * `sprints.board_id`, `board_columns.board_id / project_id`,
--     `task_comments.task_id / project_id`, and the other keys below — a
--     row could be detached from its parent or attached to another one.
--
-- A Project stays in its Team, a Board in its Project, a Comment on its
-- Task, and so on. Moving work between them is a separate operation (a Task
-- moves by `board_id`; a Label moves by `move_project_label`), never a key
-- rewrite.
--
--   * `reject_parent_key_change` (before update) rejects a new value in any
--     column named in the trigger arguments. It fires for every role, so it
--     also covers security definer code. Writing the same value is allowed,
--     so whole-row upserts (`task_watchers`, `task_custom_field_values`,
--     `task_git_links`) keep working.
--   * Keys a before trigger always derives from another key are not listed:
--     `board_repositories.project_id` and `task_git_links.project_id` come
--     from the Board / Task. `board_columns` and `sprints` derive
--     `project_id` only when `board_id` is in the SET list, so both are listed.
--   * `task_comments.author_id` is not listed: the UPDATE policy already pins
--     it to the caller, and `ON DELETE SET NULL` must still clear it.
--   * `labels.project_id` changes only through `move_project_label`, which
--     also drops the Label's links to Tasks of the old Project. Clients lose
--     the UPDATE grant on the column, and the RPC becomes security definer
--     with the same Owner checks as before.

create or replace function public.reject_parent_key_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_column text;
begin
  foreach v_column in array tg_argv loop
    if v_new -> v_column is distinct from v_old -> v_column then
      raise exception '%.% cannot be changed', tg_table_name, v_column
        using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function public.reject_parent_key_change() from public, anon, authenticated;

-- Trigger names sort before the `*_sync_project_id` triggers, so the guard
-- sees the value the caller sent, not the derived one.

drop trigger if exists projects_keys_immutable on public.projects;
create trigger projects_keys_immutable
  before update of team_id on public.projects
  for each row
  execute function public.reject_parent_key_change('team_id');

drop trigger if exists boards_keys_immutable on public.boards;
create trigger boards_keys_immutable
  before update of project_id on public.boards
  for each row
  execute function public.reject_parent_key_change('project_id');

drop trigger if exists board_columns_keys_immutable on public.board_columns;
create trigger board_columns_keys_immutable
  before update of board_id, project_id on public.board_columns
  for each row
  execute function public.reject_parent_key_change('board_id', 'project_id');

drop trigger if exists board_repositories_keys_immutable on public.board_repositories;
create trigger board_repositories_keys_immutable
  before update of board_id, repository_id on public.board_repositories
  for each row
  execute function public.reject_parent_key_change('board_id', 'repository_id');

drop trigger if exists custom_field_definitions_keys_immutable on public.custom_field_definitions;
create trigger custom_field_definitions_keys_immutable
  before update of project_id on public.custom_field_definitions
  for each row
  execute function public.reject_parent_key_change('project_id');

drop trigger if exists sprints_keys_immutable on public.sprints;
create trigger sprints_keys_immutable
  before update of board_id, project_id on public.sprints
  for each row
  execute function public.reject_parent_key_change('board_id', 'project_id');

drop trigger if exists task_comments_keys_immutable on public.task_comments;
create trigger task_comments_keys_immutable
  before update of task_id, project_id, parent_id on public.task_comments
  for each row
  execute function public.reject_parent_key_change('task_id', 'project_id', 'parent_id');

drop trigger if exists task_custom_field_values_keys_immutable on public.task_custom_field_values;
create trigger task_custom_field_values_keys_immutable
  before update of task_id, field_id on public.task_custom_field_values
  for each row
  execute function public.reject_parent_key_change('task_id', 'field_id');

drop trigger if exists task_git_links_keys_immutable on public.task_git_links;
create trigger task_git_links_keys_immutable
  before update of task_id, repository_id on public.task_git_links
  for each row
  execute function public.reject_parent_key_change('task_id', 'repository_id');

drop trigger if exists task_watchers_keys_immutable on public.task_watchers;
create trigger task_watchers_keys_immutable
  before update of task_id, project_id, user_id on public.task_watchers
  for each row
  execute function public.reject_parent_key_change('task_id', 'project_id', 'user_id');

drop trigger if exists notifications_keys_immutable on public.notifications;
create trigger notifications_keys_immutable
  before update of recipient_id, project_id, task_id, actor_id on public.notifications
  for each row
  execute function public.reject_parent_key_change('recipient_id', 'project_id', 'task_id', 'actor_id');

drop trigger if exists team_invites_keys_immutable on public.team_invites;
create trigger team_invites_keys_immutable
  before update of team_id on public.team_invites
  for each row
  execute function public.reject_parent_key_change('team_id');

-- ---------------------------------------------------------------------------
-- labels.project_id: only `move_project_label` moves a Label
-- ---------------------------------------------------------------------------

revoke update on public.labels from anon, authenticated;
grant update (name, color, custom_color) on public.labels to authenticated;

-- Body from 20261130140000_task_labels_archive_guard_allows_label_removal.sql.
-- Security definer, because clients no longer UPDATE `labels.project_id`; a
-- Label the caller cannot see is still "not found".
create or replace function public.move_project_label(
  p_label_id uuid,
  p_target_project_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_project uuid;
  label_name text;
begin
  select l.project_id, l.name into source_project, label_name
  from public.labels as l
  where l.id = p_label_id;

  if source_project is null or not public.can_view_project(source_project) then
    raise exception 'Label not found'
      using errcode = 'P0002';
  end if;

  if source_project = p_target_project_id then
    return;
  end if;

  if not public.is_project_owner(source_project) then
    raise exception 'Only project owners can move labels'
      using errcode = '42501';
  end if;

  if not public.is_project_owner(p_target_project_id) then
    raise exception 'Only project owners can move labels into a project'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.projects as p
    where p.id = p_target_project_id
  ) is not true then
    raise exception 'Target project not found'
      using errcode = 'P0002';
  end if;

  update public.labels as l
  set project_id = p_target_project_id
  where l.id = p_label_id;

  delete from public.task_labels
  where label_id = p_label_id;
end;
$$;

revoke all on function public.move_project_label(uuid, uuid) from public, anon;
grant execute on function public.move_project_label(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
