-- #442 DB-7, DB-12: a Task stays in its Project, and the rows hanging off it
-- carry its Project.
--
-- DB-7. A Task moves only between Boards of the same Project (CONTEXT.md,
-- Task). `tasks_protect_system_columns` rejects a client-sent `project_id`,
-- but it sorts before `tasks_sync_board_project`, which then rewrote
-- `project_id` from a Board of any other Project the caller can edit. The
-- Labels, Epic, Links and Custom field values stayed in the old Project, and
-- `task_key` could collide in the new one. The sync trigger now rejects a
-- Board of another Project on UPDATE.
--
-- DB-12. `task_comments.project_id` and `activity_log.project_id` were taken
-- from the client when it sent one, and nothing tied them to the Task. Both
-- are now always derived from the Task on INSERT, and a composite FK
-- `(task_id, project_id) -> tasks (id, project_id)` holds them together, as
-- `task_watchers` already does. A `task_comments` key cannot change after
-- INSERT (20261201140000_parent_keys_are_immutable.sql); `activity_log` has
-- no UPDATE policy.

-- ---------------------------------------------------------------------------
-- DB-7: no Board move into another Project
-- ---------------------------------------------------------------------------

create or replace function public.sync_task_board_project_id()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  board_project uuid;
begin
  select b.project_id into board_project
  from public.boards as b
  where b.id = new.board_id;

  if board_project is null then
    raise exception 'tasks.board_id must reference an existing board';
  end if;

  if tg_op = 'UPDATE' and board_project is distinct from old.project_id then
    raise exception 'A Task can move only to a Board of its own Project'
      using errcode = '23514';
  end if;

  if new.project_id is distinct from board_project then
    new.project_id := board_project;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- DB-12: Comment and Activity rows carry their Task's Project
-- ---------------------------------------------------------------------------

create or replace function public.set_task_comment_project_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select t.project_id
  into new.project_id
  from public.tasks as t
  where t.id = new.task_id;

  return new;
end;
$$;

create or replace function public.set_activity_log_project_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.task_id is not null then
    select t.project_id
    into new.project_id
    from public.tasks as t
    where t.id = new.task_id;
  end if;

  return new;
end;
$$;

-- Rows written before this migration may point at another Project. The
-- repair bypasses the key guard, the archived-Task guard and `updated_at`.
alter table public.task_comments disable trigger user;

update public.task_comments as c
set project_id = t.project_id
from public.tasks as t
where t.id = c.task_id
  and c.project_id is distinct from t.project_id;

alter table public.task_comments enable trigger user;

update public.activity_log as a
set project_id = t.project_id
from public.tasks as t
where t.id = a.task_id
  and a.project_id is distinct from t.project_id;

alter table public.task_comments
  drop constraint if exists task_comments_task_project_fkey;
alter table public.task_comments
  add constraint task_comments_task_project_fkey
  foreign key (task_id, project_id)
  references public.tasks (id, project_id)
  on delete cascade;

alter table public.activity_log
  drop constraint if exists activity_log_task_project_fkey;
alter table public.activity_log
  add constraint activity_log_task_project_fkey
  foreign key (task_id, project_id)
  references public.tasks (id, project_id)
  on delete cascade;
