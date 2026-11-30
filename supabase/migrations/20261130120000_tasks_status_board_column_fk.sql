-- #418: a Task's status must name a column on its own Board.
--
-- Before this, `delete_board_column` moved Tasks only when the client passed a
-- target, and the client decided by the column's *visible* cards (sprint scope,
-- filters, search). Hidden and archived Tasks kept the deleted column's id and
-- vanished from the Board. Nothing stopped `persist_task_moves` or
-- `update_task_details` from writing an unknown status either.
--
-- 1. Backfill Tasks whose status names no column on their Board.
-- 2. FK tasks(board_id, status) → board_columns(board_id, id).
-- 3. `delete_board_column` moves every Task on the column, archived included,
--    to the given target or the Board's first remaining column.

-- 1a. A Board that holds Tasks but no columns gets the default set, so the
--     backfill below always has a target.
insert into public.board_columns (id, board_id, project_id, name, position, is_done)
select d.id, b.id, b.project_id, d.name, d.position, d.is_done
from public.boards as b
cross join (
  values
    ('todo', 'To Do', 0, false),
    ('in_progress', 'In Progress', 1, false),
    ('in_review', 'In Review', 2, false),
    ('done', 'Done', 3, true)
) as d (id, name, position, is_done)
where exists (
    select 1 from public.tasks as t where t.board_id = b.id
  )
  and not exists (
    select 1 from public.board_columns as bc where bc.board_id = b.id
  );

-- 1b. Orphaned Tasks go to their Board's first column. The archive guard would
--     refuse a status change on an archived Task without a signed-in Manager,
--     and the Done gate is a UI rule, not a data repair rule.
alter table public.tasks disable trigger tasks_archive_guard;
alter table public.tasks disable trigger tasks_parent_done_guard;

update public.tasks as t
set status = (
  select bc.id
  from public.board_columns as bc
  where bc.board_id = t.board_id
  order by bc.position, bc.id
  limit 1
)
where not exists (
  select 1
  from public.board_columns as bc
  where bc.board_id = t.board_id
    and bc.id = t.status
);

alter table public.tasks enable trigger tasks_archive_guard;
alter table public.tasks enable trigger tasks_parent_done_guard;

-- 2. Deleting a column that still holds Tasks now fails instead of orphaning
--    them; `tasks_board_status_position_idx` covers the referencing side.
alter table public.tasks
  drop constraint if exists tasks_board_column_fkey;

alter table public.tasks
  add constraint tasks_board_column_fkey
  foreign key (board_id, status)
  references public.board_columns (board_id, id);

-- 3. Return type changes (void → integer), so drop and recreate.
drop function if exists public.delete_board_column(uuid, text, text);

create function public.delete_board_column(
  p_board_id uuid,
  p_column_id text,
  p_move_tasks_to text default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  board_project uuid;
  column_exists boolean;
  target_column text;
  remaining_count integer;
  moved_count integer := 0;
begin
  select b.project_id into board_project
  from public.boards as b
  where b.id = p_board_id;

  if board_project is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_manage_board(board_project) then
    raise exception 'Only managers can delete columns'
      using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id = p_column_id
  ) into column_exists;

  if not column_exists then
    raise exception 'Column not found'
      using errcode = 'P0002';
  end if;

  select count(*)::integer into remaining_count
  from public.board_columns as bc
  where bc.board_id = p_board_id;

  if remaining_count <= 1 then
    raise exception 'Cannot delete the last column'
      using errcode = 'P0001';
  end if;

  if p_move_tasks_to is not null then
    if p_move_tasks_to = p_column_id then
      raise exception 'Cannot move tasks onto the column being deleted'
        using errcode = 'P0001';
    end if;

    select bc.id into target_column
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id = p_move_tasks_to;

    if target_column is null then
      raise exception 'Target column not found'
        using errcode = 'P0002';
    end if;
  else
    select bc.id into target_column
    from public.board_columns as bc
    where bc.board_id = p_board_id
      and bc.id <> p_column_id
    order by bc.position, bc.id
    limit 1;
  end if;

  -- Every Task on the column, whatever the caller can see: hidden by filters,
  -- outside the Sprint scope, or archived.
  update public.tasks as t
  set status = target_column
  where t.board_id = p_board_id
    and t.status = p_column_id;

  get diagnostics moved_count = row_count;

  delete from public.board_columns as bc
  where bc.board_id = p_board_id
    and bc.id = p_column_id;

  return moved_count;
end;
$$;

revoke all on function public.delete_board_column(uuid, text, text) from public, anon;
grant execute on function public.delete_board_column(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
