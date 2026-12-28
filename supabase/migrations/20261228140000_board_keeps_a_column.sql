-- TASK-305: a Board cannot be left without columns.
--
-- `create_board_with_columns` adds the columns and `delete_board_column` refuses
-- the last one, but both are `security invoker` and rest on RLS policies that
-- also let a Manager DELETE any column, or INSERT a bare Board, straight through
-- PostgREST. The rule now sits on the tables, so it holds for every writer and
-- the policies, grants and RPCs stay as they are:
--   * deleting the last column of a Board is refused, unless the Board or its
--     Project is being deleted;
--   * a new Board is checked when its transaction ends (deferred): the RPC and
--     the default Board of a new Project insert the columns after the Board, and
--     a direct insert is a transaction of its own.
-- A column cannot leave its Board otherwise: `board_columns_keys_immutable`.

-- ---------------------------------------------------------------------------
-- The Board lock
-- ---------------------------------------------------------------------------

-- Two columns of one Board deleted at once: the second waits, then counts. The
-- Board row, not the Project's as in 20261228130000: `delete_board_column` moves
-- Tasks after taking it, and a Parent change holds its Task while it waits for
-- the Project, so the Project lock would deadlock the two. Security definer for
-- the reason given there.
create or replace function public.lock_board_for_guard(p_board_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.boards as b
  where b.id = p_board_id
  for no key update;
end;
$$;

revoke all on function public.lock_board_for_guard(uuid) from public, anon;
grant execute on function public.lock_board_for_guard(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The last column stays
-- ---------------------------------------------------------------------------

create or replace function public.guard_last_board_column()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- CASCADE from boards or projects DELETE: that row is already gone. A Project
  -- cascades to its columns directly too, maybe before its Boards.
  if not exists (
    select 1
    from public.boards as b
    inner join public.projects as p on p.id = b.project_id
    where b.id = old.board_id
  ) then
    return old;
  end if;

  -- Wait for another column of this Board being deleted, then count.
  perform public.lock_board_for_guard(old.board_id);

  if (
    select count(*)::integer
    from public.board_columns as bc
    where bc.board_id = old.board_id
  ) <= 1 then
    raise exception 'Cannot delete the last column'
      using errcode = 'P0001';
  end if;

  return old;
end;
$$;

revoke all on function public.guard_last_board_column() from public, anon, authenticated;

create trigger board_columns_guard_delete
  before delete on public.board_columns
  for each row
  execute function public.guard_last_board_column();

-- ---------------------------------------------------------------------------
-- A new Board has a column
-- ---------------------------------------------------------------------------

-- Security definer: a deferred trigger runs at commit, and the answer must not
-- depend on what the role of that moment can see.
create or replace function public.assert_board_has_a_column()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The Board may be gone again by the end of the transaction.
  if exists (select 1 from public.boards as b where b.id = new.id)
     and not exists (
       select 1 from public.board_columns as bc where bc.board_id = new.id
     ) then
    raise exception 'A Board must have at least one column'
      using errcode = 'P0001';
  end if;

  return null;
end;
$$;

revoke all on function public.assert_board_has_a_column() from public, anon, authenticated;

create constraint trigger boards_have_a_column
  after insert on public.boards
  deferrable initially deferred
  for each row
  execute function public.assert_board_has_a_column();

-- ---------------------------------------------------------------------------
-- delete_board_column (body of 20261210120000) locks before it reads
-- ---------------------------------------------------------------------------

create or replace function public.delete_board_column(p_board_id uuid, p_column_id text, p_move_tasks_to text DEFAULT NULL::text)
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
    raise exception 'Only Manager+ can delete columns'
      using errcode = '42501';
  end if;

  -- Wait for another column of this Board being deleted before reading the
  -- columns or moving Tasks. `guard_last_board_column` takes the same lock, but
  -- only after the Tasks have moved.
  perform public.lock_board_for_guard(p_board_id);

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
