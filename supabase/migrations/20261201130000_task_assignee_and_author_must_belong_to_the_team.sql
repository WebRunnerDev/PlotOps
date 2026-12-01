-- BUG-171 (SEC-7): an Assignee or Author must be the Team Owner or a Member
-- of the Task's Team, so a Task cannot be used to notify a user outside it.
--
-- `update_task_details` (MCP), a direct `tasks` write and `create_task` took
-- any user UUID for `assignee_id` / `author_id`. The security definer
-- `task_watchers_on_task_*` triggers then enrolled that user as a Watcher,
-- and Watcher fan-out sent them Notifications with the Task key and title.
--
--   * `tasks_validate_people` (before insert / update) rejects an
--     Assignee or Author who is not the Team Owner or a Member. It checks a
--     value that is being set, and both values when the Task moves to a
--     board of another Project. A user who later left the Team stays on the
--     Tasks they already hold until someone changes the field.
--     Before triggers fire in name order, so it runs after
--     `tasks_sync_board_project` and sees the Project of the Task's board,
--     not a client-supplied `project_id`.
--   * `fan_out_task_notifications` pass 2 (Watcher fan-out) sends only to
--     the Team Owner and current Members, like the always-on and Mention
--     passes.

create or replace function public.tasks_validate_people()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_project boolean :=
    tg_op = 'INSERT' or new.project_id is distinct from old.project_id;
begin
  if new.assignee_id is not null
     and (v_new_project or new.assignee_id is distinct from old.assignee_id)
     and not public.is_project_participant(new.project_id, new.assignee_id) then
    raise exception 'Assignee must be the Team Owner or a Member'
      using errcode = '23514';
  end if;

  if new.author_id is not null
     and (v_new_project or new.author_id is distinct from old.author_id)
     and not public.is_project_participant(new.project_id, new.author_id) then
    raise exception 'Author must be the Team Owner or a Member'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_validate_people on public.tasks;
create trigger tasks_validate_people
  before insert or update of assignee_id, author_id, board_id, project_id
  on public.tasks
  for each row
  execute function public.tasks_validate_people();

revoke all on function public.tasks_validate_people() from public, anon, authenticated;

-- Multi-kind fan-out for one Task (was `create_task_notifications`).
-- Events: `{ kind, metadata, recipient_id?, exclude_recipient_ids? }`.
-- With `recipient_id` an always-on row, else Watcher fan-out. The actor is
-- never notified; an always-on recipient gets no Watcher row of the same
-- person-field kind (ADR 0027).
create or replace function public.fan_out_task_notifications(
  p_task_id uuid,
  p_events jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  v_project_id uuid;
  v_task_key text;
  v_task_title text;
  ev jsonb;
  v_kind text;
  v_metadata jsonb;
  v_recipient uuid;
  always_on_assignment_recipients uuid[] := '{}'::uuid[];
  always_on_assignee_change_recipients uuid[] := '{}'::uuid[];
  always_on_author_recipients uuid[] := '{}'::uuid[];
  event_exclude_ids uuid[];
  exclude_ids uuid[];
begin
  if p_events is null
     or jsonb_typeof(p_events) <> 'array'
     or jsonb_array_length(p_events) = 0 then
    return;
  end if;

  select t.project_id, t.task_key, t.title
    into v_project_id, v_task_key, v_task_title
  from public.tasks as t
  where t.id = p_task_id;

  if v_project_id is null or v_task_key is null or v_task_title is null then
    return;
  end if;

  -- Pass 1: always-on rows (recipient_id set).
  for ev in select value from jsonb_array_elements(p_events) as e(value)
  loop
    v_kind := ev ->> 'kind';
    v_metadata := coalesce(ev -> 'metadata', '{}'::jsonb);
    v_recipient := nullif(ev ->> 'recipient_id', '')::uuid;

    if v_recipient is null
       or v_kind is null
       or v_kind = 'mention'
       or not (v_kind = any (public.notification_always_on_kinds())) then
      continue;
    end if;

    if actor is not null and actor = v_recipient then
      continue;
    end if;

    if not public.is_project_participant(v_project_id, v_recipient) then
      continue;
    end if;

    insert into public.notifications (
      recipient_id, project_id, task_id, kind, task_key, task_title, metadata
    )
    values (
      v_recipient, v_project_id, p_task_id, v_kind, v_task_key, v_task_title, v_metadata
    );

    if v_kind = 'assignment' then
      always_on_assignment_recipients :=
        array_append(always_on_assignment_recipients, v_recipient);
    elsif v_kind = 'assignee_change' then
      always_on_assignee_change_recipients :=
        array_append(always_on_assignee_change_recipients, v_recipient);
    elsif v_kind = 'author_change' then
      always_on_author_recipients :=
        array_append(always_on_author_recipients, v_recipient);
    end if;
  end loop;

  -- Pass 2: Watcher fan-out (no recipient_id), the Team Owner and current
  -- Members only.
  for ev in select value from jsonb_array_elements(p_events) as e(value)
  loop
    v_kind := ev ->> 'kind';
    v_metadata := coalesce(ev -> 'metadata', '{}'::jsonb);

    if nullif(ev ->> 'recipient_id', '') is not null
       or v_kind is null
       or not (v_kind = any (public.notification_watcher_kinds())) then
      continue;
    end if;

    exclude_ids := case
      when v_kind = 'assignee_change' then
        always_on_assignment_recipients || always_on_assignee_change_recipients
      when v_kind = 'author_change' then always_on_author_recipients
      else '{}'::uuid[]
    end;

    select coalesce(
      array_agg(distinct x.exclude_id::uuid),
      '{}'::uuid[]
    )
      into event_exclude_ids
    from jsonb_array_elements_text(
      coalesce(ev -> 'exclude_recipient_ids', '[]'::jsonb)
    ) as x(exclude_id)
    where nullif(x.exclude_id, '') is not null;

    exclude_ids := exclude_ids || event_exclude_ids;

    insert into public.notifications (
      recipient_id, project_id, task_id, kind, task_key, task_title, metadata
    )
    select
      w.user_id, v_project_id, p_task_id, v_kind, v_task_key, v_task_title, v_metadata
    from public.task_watchers as w
    where w.task_id = p_task_id
      and w.project_id = v_project_id
      and (actor is null or w.user_id <> actor)
      and not (w.user_id = any (exclude_ids))
      and public.is_project_participant(v_project_id, w.user_id);
  end loop;
end;
$$;

revoke all on function public.fan_out_task_notifications(uuid, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
