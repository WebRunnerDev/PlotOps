-- #424 BUG-186: a drop renumbers whole columns (positions are integers), so
-- `persist_task_moves` also gets Tasks the drag only reordered. The client
-- sent them with the status its Board showed, and the RPC always wrote that
-- status: if another Member moved such a Task meanwhile, the drop moved it
-- back, with Activity and a status_change notification in the dragging
-- user's name.
--
-- Now an item may carry `"keep_status": true`. Its `status` is then the
-- status the client expects the Task to have: the Task takes the new position
-- only while it still has that status (otherwise it is skipped), and its
-- status is never written, so no Done gate applies. Items without the flag
-- behave exactly as before (MCP `change_task_status` among them).
--
-- Same signature, same attributes (security invoker, empty search_path) and
-- grants as 20260814094923_task_links_blocks.sql.

create or replace function public.persist_task_moves(
  p_board_id uuid,
  p_updates jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  board_project uuid;
  item jsonb;
  v_task_id uuid;
  v_position integer;
  v_status text;
  v_keep_status boolean;
  v_task_board uuid;
  v_old_status text;
begin
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    raise exception 'p_updates must be a JSON array'
      using errcode = 'P0001';
  end if;

  select b.project_id into board_project
  from public.boards as b
  where b.id = p_board_id;

  if board_project is null then
    raise exception 'Board not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(board_project) then
    raise exception 'Only editors can move tasks'
      using errcode = '42501';
  end if;

  for item in select * from jsonb_array_elements(p_updates)
  loop
    v_task_id := (item ->> 'id')::uuid;
    v_position := (item ->> 'position')::integer;
    v_status := item ->> 'status';
    v_keep_status := coalesce((item ->> 'keep_status')::boolean, false);

    if v_task_id is null or v_position is null or v_status is null then
      raise exception 'Each update requires id, position, and status'
        using errcode = 'P0001';
    end if;

    select t.board_id, t.status
      into v_task_board, v_old_status
    from public.tasks as t
    where t.id = v_task_id;

    if v_task_board is null then
      raise exception 'Task not found'
        using errcode = 'P0002';
    end if;

    if v_task_board <> p_board_id then
      raise exception 'Task does not belong to board'
        using errcode = 'P0001';
    end if;

    if v_keep_status then
      -- Only renumbered: a status changed meanwhile stays, and so does the
      -- position (it belongs to the column the Task left).
      update public.tasks as t
      set position = v_position
      where t.id = v_task_id
        and t.board_id = p_board_id
        and t.status = v_status;

      continue;
    end if;

    if v_old_status is distinct from v_status
       and exists (
         select 1
         from public.board_columns as bc
         where bc.board_id = p_board_id
           and bc.id = v_status
           and bc.is_done
       )
    then
      perform public.assert_task_may_enter_done(v_task_id);
    end if;

    update public.tasks as t
    set
      position = v_position,
      status = v_status
    where t.id = v_task_id
      and t.board_id = p_board_id;
  end loop;
end;
$$;

revoke all on function public.persist_task_moves(uuid, jsonb) from public;
grant execute on function public.persist_task_moves(uuid, jsonb) to authenticated;
