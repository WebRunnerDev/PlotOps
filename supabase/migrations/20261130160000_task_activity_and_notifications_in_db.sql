-- Task Activity and Notification fan-out are written by the database (ADR 0039, #422).
--
-- Until now the app's React hook diffed each Task write, inserted the
-- `activity_log` row and called the `create_*notifications*` RPCs after the
-- write, and the GitHub webhook repeated part of it. Every other write path —
-- MCP (`change_task_status`, `update_task_details`, `create_task`,
-- `add_task_comment`), a closed tab mid-mutation — wrote neither.
--
-- Now, the same pattern as `task_status_changes` (ADR 0037):
-- 1. `tasks_record_activity` (after insert / update on `tasks`) writes the
--    Activity row and fans out Watcher, always-on and Mention Notifications.
-- 2. `task_comments_notify` (after insert / body update on `task_comments`)
--    fans out `comment` and `mention`.
-- 3. `update_task_details` / `replace_task_labels` add the Labels and Git link
--    (branch / PR) changes they make to the same Activity row.
-- 4. The client fan-out RPCs are dropped: the database is the only writer of
--    Notifications. The `activity_log` insert policy stays for the invoker
--    RPCs that log their own rows (Subtask, Task Link, archive).
--
-- Writes without a signed-in user are recorded only for the service role
-- (GitHub webhook, `source: github_webhook`); migrations and SQL-console
-- maintenance stay silent.

-- ---------------------------------------------------------------------------
-- Helpers (internal: no execute for API roles)
-- ---------------------------------------------------------------------------

-- 'app' for a signed-in user, 'github_webhook' for the service role,
-- null for anything else (migrations, maintenance): record nothing.
create or replace function public.task_change_source()
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when (select auth.uid()) is not null then 'app'
    when coalesce((select auth.role()), '') = 'service_role' then 'github_webhook'
    else null
  end;
$$;

-- `{ id, name }` snapshot of a person (display name as in the app), or null.
create or replace function public.task_person_reference(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_user_id is null then null
    else jsonb_build_object(
      'id', p_user_id,
      'name', coalesce(
        (
          select coalesce(
            nullif(
              trim(
                concat_ws(
                  ' ',
                  nullif(trim(p.first_name), ''),
                  nullif(trim(p.last_name), '')
                )
              ),
              ''
            ),
            nullif(trim(p.username), '')
          )
          from public.profiles as p
          where p.id = p_user_id
        ),
        ''
      )
    )
  end;
$$;

-- `{ id, name }` snapshot of a Board column (name falls back to the id).
create or replace function public.task_status_reference(
  p_board_id uuid,
  p_status text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_status,
    'name', coalesce(
      (
        select bc.name
        from public.board_columns as bc
        where bc.board_id = p_board_id
          and bc.id = p_status
      ),
      p_status
    )
  );
$$;

-- Distinct Mentionee ids of the structured Mention nodes in rich-text HTML
-- (`<span data-type="mention" data-id="…">`, any attribute order). Free-text
-- `@Name` is not a Mention; a data-id that is not a uuid is ignored.
create or replace function public.extract_mentionee_ids(p_html text)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct mention.id), '{}'::uuid[])
  from (
    select (
      regexp_match(
        span.match[1],
        '\mdata-id=["'']([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})["'']'
      )
    )[1]::uuid as id
    from regexp_matches(
      coalesce(p_html, ''),
      '(<span\M[^>]*\mdata-type=["'']mention["''][^>]*>)',
      'gi'
    ) as span(match)
  ) as mention
  where mention.id is not null;
$$;

-- Add changes to the Task's Activity row of this statement and actor, or
-- start one. One save (row update + Labels + Git link in one RPC call) stays
-- one row.
-- Callable by the invoker RPCs (`update_task_details`, `replace_task_labels`):
-- a signed-in actor must be an editor of the Task's Project, exactly what the
-- dropped `activity_log` insert policy allowed.
create or replace function public.record_task_activity(
  p_task_id uuid,
  p_changes jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_source text := public.task_change_source();
  v_project_id uuid;
  v_row_id uuid;
begin
  if v_source is null
     or p_changes is null
     or jsonb_typeof(p_changes) <> 'array'
     or jsonb_array_length(p_changes) = 0 then
    return;
  end if;

  select t.project_id into v_project_id
  from public.tasks as t
  where t.id = p_task_id;

  if v_project_id is null
     or (v_actor is not null and not public.can_edit_tasks(v_project_id)) then
    return;
  end if;

  select a.id
    into v_row_id
  from public.activity_log as a
  where a.task_id = p_task_id
    and a.created_at = statement_timestamp()
    and a.action = 'task_updated'
    and a.user_id is not distinct from v_actor
  order by a.id
  limit 1;

  if v_row_id is not null then
    update public.activity_log as a
    set metadata = jsonb_set(
      a.metadata,
      '{changes}',
      coalesce(a.metadata -> 'changes', '[]'::jsonb) || p_changes
    )
    where a.id = v_row_id;
    return;
  end if;

  insert into public.activity_log (task_id, project_id, user_id, action, metadata, created_at)
  values (
    p_task_id,
    v_project_id,
    v_actor,
    'task_updated',
    jsonb_build_object('changes', p_changes)
      || case
        when v_source = 'github_webhook'
          then jsonb_build_object('source', 'github_webhook')
        else '{}'::jsonb
      end,
    statement_timestamp()
  );
end;
$$;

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

  -- Pass 2: Watcher fan-out (no recipient_id).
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
      and not (w.user_id = any (exclude_ids));
  end loop;
end;
$$;

-- Always-on `mention` rows (was `create_notifications_for_mentions`, ADR 0014):
-- current Project participants only, never the actor, one row per Mentionee.
create or replace function public.fan_out_task_mentions(
  p_task_id uuid,
  p_mentionee_ids uuid[],
  p_source text,
  p_comment_id uuid default null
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
  v_metadata jsonb;
begin
  if actor is null
     or p_mentionee_ids is null
     or cardinality(p_mentionee_ids) = 0
     or p_source not in ('description', 'comment') then
    return;
  end if;

  select t.project_id, t.task_key, t.title
    into v_project_id, v_task_key, v_task_title
  from public.tasks as t
  where t.id = p_task_id;

  if v_project_id is null or v_task_key is null or v_task_title is null then
    return;
  end if;

  v_metadata := jsonb_build_object(
    'source', p_source,
    'actor', jsonb_build_object(
      'id', actor,
      'name', coalesce(
        nullif(public.task_person_reference(actor) ->> 'name', ''),
        actor::text
      )
    )
  );

  if p_source = 'comment' and p_comment_id is not null then
    v_metadata := v_metadata || jsonb_build_object('commentId', p_comment_id);
  end if;

  insert into public.notifications (
    recipient_id, project_id, task_id, kind, task_key, task_title, metadata
  )
  select
    mentionee_id, v_project_id, p_task_id, 'mention', v_task_key, v_task_title, v_metadata
  from (select distinct unnest(p_mentionee_ids) as mentionee_id) as mentionees
  where mentionee_id is not null
    and mentionee_id <> actor
    and public.is_project_participant(v_project_id, mentionee_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Task row trigger: Activity + Notifications
-- ---------------------------------------------------------------------------

create or replace function public.tasks_record_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source text := public.task_change_source();
  v_changes jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
  v_metadata jsonb;
  v_board_moved boolean;
  v_status_changed boolean;
  v_from_status jsonb;
  v_to_status jsonb;
  v_from_person jsonb;
  v_to_person jsonb;
  v_from_board jsonb;
  v_to_board jsonb;
  v_new_mentionees uuid[];
  v_from_done boolean;
  v_to_done boolean;
begin
  if v_source is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- Subtask created on a Parent Task (create_subtask, create_task).
    if new.parent_id is not null then
      perform public.fan_out_task_notifications(
        new.parent_id,
        jsonb_build_array(jsonb_build_object(
          'kind', 'subtask_change',
          'metadata', jsonb_build_object(
            'action', 'created',
            'source', v_source,
            'subtaskKey', new.task_key
          )
        ))
      );
    end if;

    -- Created already assigned to someone else: always-on `assignment`.
    if new.assignee_id is not null then
      perform public.fan_out_task_notifications(
        new.id,
        jsonb_build_array(jsonb_build_object(
          'kind', 'assignment',
          'recipient_id', new.assignee_id,
          'metadata', jsonb_build_object(
            'assignee', public.task_person_reference(new.assignee_id),
            'previousAssignee', null,
            'source', v_source
          )
        ))
      );
    end if;

    return null;
  end if;

  -- Archive is logged by `archive_tasks`; an archived row has nothing else.
  if new.archived_at is not null then
    return null;
  end if;

  if old.archived_at is not null then
    perform public.record_task_activity(
      new.id,
      jsonb_build_array(
        jsonb_build_object('field', 'archived', 'from', true, 'to', false)
      )
    );
    return null;
  end if;

  if new.title is distinct from old.title then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'title', 'from', old.title, 'to', new.title
    ));
    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'title_change',
      'metadata', jsonb_build_object(
        'from', coalesce(old.title, ''),
        'source', v_source,
        'to', coalesce(new.title, '')
      )
    ));
  end if;

  if new.task_type is distinct from old.task_type then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'type', 'from', old.task_type, 'to', new.task_type
    ));
  end if;

  if new.priority is distinct from old.priority then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'priority', 'from', old.priority, 'to', new.priority
    ));
    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'priority_change',
      'metadata', jsonb_build_object(
        'from', coalesce(nullif(old.priority, ''), 'none'),
        'source', v_source,
        'to', coalesce(nullif(new.priority, ''), 'none')
      )
    ));
  end if;

  if new.deadline is distinct from old.deadline then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'deadline', 'from', old.deadline, 'to', new.deadline
    ));
    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'deadline_change',
      'metadata', jsonb_build_object(
        'from', old.deadline,
        'source', v_source,
        'to', new.deadline
      )
    ));
  end if;

  -- The Activity change carries no body (SPEC — Task activity feed).
  if coalesce(new.description, '') is distinct from coalesce(old.description, '') then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'description', 'from', null, 'to', null
    ));

    -- New Mentionees get `mention` only, other Watchers `description_change`.
    v_new_mentionees := array(
      select unnest(public.extract_mentionee_ids(new.description))
      except
      select unnest(public.extract_mentionee_ids(old.description))
    );

    perform public.fan_out_task_mentions(new.id, v_new_mentionees, 'description');

    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'description_change',
      'metadata', jsonb_build_object('source', v_source),
      'exclude_recipient_ids', to_jsonb(v_new_mentionees)
    ));
  end if;

  if new.estimate is distinct from old.estimate then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'estimate', 'from', old.estimate, 'to', new.estimate
    ));
  end if;

  if new.epic_id is distinct from old.epic_id then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'epic',
      'from', (
        select jsonb_build_object('key', e.task_key, 'title', e.title)
        from public.tasks as e
        where e.id = old.epic_id
      ),
      'to', (
        select jsonb_build_object('key', e.task_key, 'title', e.title)
        from public.tasks as e
        where e.id = new.epic_id
      )
    ));
  end if;

  v_board_moved := new.board_id is distinct from old.board_id;
  v_status_changed := new.status is distinct from old.status;

  if v_status_changed then
    v_from_status := public.task_status_reference(old.board_id, old.status);
    v_to_status := public.task_status_reference(new.board_id, new.status);

    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'status', 'from', v_from_status, 'to', v_to_status
    ));
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    v_from_person := public.task_person_reference(old.assignee_id);
    v_to_person := public.task_person_reference(new.assignee_id);

    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'assignee', 'from', v_from_person, 'to', v_to_person
    ));

    v_metadata := jsonb_build_object(
      'assignee', v_to_person,
      'previousAssignee', v_from_person,
      'source', v_source
    );

    if v_to_person is not null then
      v_events := v_events || jsonb_build_array(jsonb_build_object(
        'kind', 'assignment',
        'recipient_id', new.assignee_id,
        'metadata', v_metadata
      ));
    end if;

    -- Reassign or clear: the previous Assignee always hears about it.
    if v_from_person is not null then
      v_events := v_events || jsonb_build_array(jsonb_build_object(
        'kind', 'assignee_change',
        'recipient_id', old.assignee_id,
        'metadata', v_metadata || jsonb_build_object('audience', 'previous_assignee')
      ));
    end if;

    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'assignee_change',
      'metadata', v_metadata
    ));
  end if;

  -- Author is not an Activity field (SPEC); a transfer still notifies.
  if new.author_id is distinct from old.author_id and new.author_id is not null then
    v_metadata := jsonb_build_object(
      'author', public.task_person_reference(new.author_id),
      'previousAuthor', public.task_person_reference(old.author_id),
      'source', v_source
    );
    v_events := v_events || jsonb_build_array(
      jsonb_build_object(
        'kind', 'author_change',
        'recipient_id', new.author_id,
        'metadata', v_metadata
      ),
      jsonb_build_object('kind', 'author_change', 'metadata', v_metadata)
    );
  end if;

  if v_board_moved then
    v_from_board := jsonb_build_object(
      'id', old.board_id,
      'name', coalesce(
        (select b.name from public.boards as b where b.id = old.board_id),
        old.board_id::text
      )
    );
    v_to_board := jsonb_build_object(
      'id', new.board_id,
      'name', coalesce(
        (select b.name from public.boards as b where b.id = new.board_id),
        new.board_id::text
      )
    );

    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'board', 'from', v_from_board, 'to', v_to_board
    ));

    -- One `board_move` carries the remapped column too (ADR 0013).
    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'board_move',
      'metadata', jsonb_build_object(
        'fromBoard', v_from_board,
        'source', v_source,
        'toBoard', v_to_board
      ) || case
        when v_status_changed then jsonb_build_object(
          'fromStatus', v_from_status,
          'toStatus', v_to_status
        )
        else '{}'::jsonb
      end
    ));
  elsif v_status_changed then
    v_events := v_events || jsonb_build_array(jsonb_build_object(
      'kind', 'status_change',
      'metadata', jsonb_build_object(
        'from', v_from_status,
        'source', v_source,
        'to', v_to_status
      )
    ));
  end if;

  perform public.record_task_activity(new.id, v_changes);
  perform public.fan_out_task_notifications(new.id, v_events);

  -- A Subtask closes when it enters a Done column (from outside Done).
  if v_status_changed and new.parent_id is not null then
    select coalesce(bool_or(bc.is_done), false)
      into v_from_done
    from public.board_columns as bc
    where bc.board_id = old.board_id and bc.id = old.status;

    select coalesce(bool_or(bc.is_done), false)
      into v_to_done
    from public.board_columns as bc
    where bc.board_id = new.board_id and bc.id = new.status;

    if v_to_done and not v_from_done then
      perform public.fan_out_task_notifications(
        new.parent_id,
        jsonb_build_array(jsonb_build_object(
          'kind', 'subtask_change',
          'metadata', jsonb_build_object(
            'action', 'closed',
            'source', v_source,
            'subtaskKey', new.task_key
          )
        ))
      );
    end if;
  end if;

  -- Became a Subtask (set_task_parent): the new Parent's Watchers hear of it.
  if new.parent_id is not null and new.parent_id is distinct from old.parent_id then
    perform public.fan_out_task_notifications(
      new.parent_id,
      jsonb_build_array(jsonb_build_object(
        'kind', 'subtask_change',
        'metadata', jsonb_build_object(
          'action', 'created',
          'source', v_source,
          'subtaskKey', new.task_key
        )
      ))
    );
  end if;

  return null;
end;
$$;

drop trigger if exists tasks_record_activity on public.tasks;

-- Named after `task_watchers_on_task_*`, so stake auto-enroll (ADR 0028) has
-- already run when the fan-out reads `task_watchers`.
create trigger tasks_record_activity
  after insert or update of
    title, task_type, priority, deadline, description, estimate, epic_id,
    status, board_id, assignee_id, author_id, parent_id, archived_at
  on public.tasks
  for each row
  execute function public.tasks_record_activity();

-- ---------------------------------------------------------------------------
-- Comment trigger: `comment` + `mention` (ADR 0014, 0029)
-- ---------------------------------------------------------------------------

create or replace function public.task_comments_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mentionees uuid[] := public.extract_mentionee_ids(new.body);
begin
  if (select auth.uid()) is null then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    -- Edit: newly added Mentionees only; no Watcher Notification.
    if new.body is not distinct from old.body then
      return null;
    end if;

    perform public.fan_out_task_mentions(
      new.task_id,
      array(
        select unnest(v_mentionees)
        except
        select unnest(public.extract_mentionee_ids(old.body))
      ),
      'comment',
      new.id
    );
    return null;
  end if;

  perform public.fan_out_task_mentions(new.task_id, v_mentionees, 'comment', new.id);

  -- Mentionees get `mention` only, other Watchers `comment`.
  perform public.fan_out_task_notifications(
    new.task_id,
    jsonb_build_array(jsonb_build_object(
      'kind', 'comment',
      'metadata', jsonb_build_object('commentId', new.id, 'source', 'app'),
      'exclude_recipient_ids', to_jsonb(v_mentionees)
    ))
  );

  return null;
end;
$$;

drop trigger if exists task_comments_notify on public.task_comments;

create trigger task_comments_notify
  after insert or update of body
  on public.task_comments
  for each row
  execute function public.task_comments_notify();


-- ---------------------------------------------------------------------------
-- Labels and Git link changes join the save's Activity row
-- ---------------------------------------------------------------------------

-- The Task's Label names, sorted (Activity compares them as a set).
-- Invoker: the caller's RLS applies.
create or replace function public.task_label_names(p_task_id uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(l.name order by l.name), '{}'::text[])
  from public.task_labels as tl
  inner join public.labels as l on l.id = tl.label_id
  where tl.task_id = p_task_id;
$$;

CREATE OR REPLACE FUNCTION public.update_task_details(p_task_id uuid, p_patch jsonb DEFAULT '{}'::jsonb, p_label_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  task_project uuid;
  patch jsonb := coalesce(p_patch, '{}'::jsonb);
  label_ids uuid[];
  distinct_count integer;
  matched_count integer;
  v_link_id uuid;
  v_repository_id uuid;
  v_repo_count integer;
  v_link_count integer;
  v_link public.task_git_links;
  v_found boolean := false;
  v_branch text;
  v_pr_number integer;
  v_pr_state text;
  v_pr_url text;
  v_changes jsonb := '[]'::jsonb;
  v_label_names_before text[];
  v_label_names_after text[];
begin
  select t.project_id into task_project
  from public.tasks as t
  where t.id = p_task_id;

  if task_project is null then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(task_project) then
    raise exception 'Only editors can update tasks'
      using errcode = '42501';
  end if;

  if patch ? 'estimate' and not public.can_manage_board(task_project) then
    raise exception 'Only managers can edit task estimate'
      using errcode = '42501';
  end if;

  update public.tasks as t
  set
    title = case
      when patch ? 'title' then nullif(btrim(patch ->> 'title'), '')
      else t.title
    end,
    description = case
      when patch ? 'description' then patch ->> 'description'
      else t.description
    end,
    priority = case
      when patch ? 'priority' then patch ->> 'priority'
      else t.priority
    end,
    deadline = case
      when patch ? 'deadline' then nullif(patch ->> 'deadline', '')::timestamptz
      else t.deadline
    end,
    linked_commit_sha = case
      when patch ? 'linked_commit_sha' then nullif(btrim(patch ->> 'linked_commit_sha'), '')
      else t.linked_commit_sha
    end,
    task_type = case
      when patch ? 'task_type' then (patch ->> 'task_type')::public.task_type
      else t.task_type
    end,
    epic_id = case
      when patch ? 'epic_id' then nullif(patch ->> 'epic_id', '')::uuid
      else t.epic_id
    end,
    epic_color = case
      when patch ? 'epic_color' then nullif(patch ->> 'epic_color', '')
      else t.epic_color
    end,
    assignee_id = case
      when patch ? 'assignee_id' then nullif(patch ->> 'assignee_id', '')::uuid
      else t.assignee_id
    end,
    author_id = case
      when patch ? 'author_id' then nullif(patch ->> 'author_id', '')::uuid
      else t.author_id
    end,
    status = case
      when patch ? 'status' then patch ->> 'status'
      else t.status
    end,
    position = case
      when patch ? 'position' then (patch ->> 'position')::integer
      else t.position
    end,
    board_id = case
      when patch ? 'board_id' then (patch ->> 'board_id')::uuid
      else t.board_id
    end,
    estimate = case
      when patch ? 'estimate' then
        case
          when patch ->> 'estimate' is null or patch ->> 'estimate' = '' then null
          else (patch ->> 'estimate')::integer
        end
      else t.estimate
    end
  where t.id = p_task_id;

  if patch ?| array['branch_name', 'pr_number', 'pr_state', 'pr_url'] then
    v_link_id := nullif(patch ->> 'git_link_id', '')::uuid;
    v_repository_id := nullif(patch ->> 'repository_id', '')::uuid;

    if v_link_id is not null then
      select * into v_link
      from public.task_git_links as l
      where l.id = v_link_id
        and l.task_id = p_task_id;
      v_found := found;

      if v_found then
        if v_repository_id is not null and v_repository_id <> v_link.repository_id then
          raise exception 'Git link belongs to another Repository'
            using errcode = '22023';
        end if;
        v_repository_id := v_link.repository_id;
      end if;
    end if;

    if v_repository_id is null then
      select count(*)::integer, (array_agg(r.id))[1]
      into v_repo_count, v_repository_id
      from public.project_repositories as r
      where r.project_id = task_project;

      if v_repo_count <> 1 then
        raise exception 'repository_id is required when the Project has % Repositories', v_repo_count
          using errcode = '22023';
      end if;
    end if;

    -- No id: the single Git link of this Repository, as before ADR 0036.
    if v_link_id is null then
      select count(*)::integer into v_link_count
      from public.task_git_links as l
      where l.task_id = p_task_id
        and l.repository_id = v_repository_id;

      if v_link_count > 1 then
        raise exception 'git_link_id is required when the Task has % Git links in this Repository', v_link_count
          using errcode = '22023';
      end if;

      select * into v_link
      from public.task_git_links as l
      where l.task_id = p_task_id
        and l.repository_id = v_repository_id;
      v_found := found;
    end if;

    v_branch := case when patch ? 'branch_name'
      then nullif(btrim(patch ->> 'branch_name'), '') else v_link.branch_name end;
    v_pr_number := case when patch ? 'pr_number'
      then nullif(patch ->> 'pr_number', '')::integer else v_link.pr_number end;
    v_pr_state := case when patch ? 'pr_state'
      then nullif(patch ->> 'pr_state', '') else v_link.pr_state end;
    v_pr_url := case when patch ? 'pr_url'
      then nullif(patch ->> 'pr_url', '') else v_link.pr_url end;

    -- Activity: branch / PR of this Git link, before → after.
    if v_found and v_link.branch_name is distinct from v_branch
       or not v_found and v_branch is not null then
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'field', 'branch',
        'from', case when v_found then v_link.branch_name end,
        'to', v_branch
      ));
    end if;

    if (case when v_found then v_link.pr_number end) is distinct from v_pr_number
       or (case when v_found and v_link.pr_number is not null then v_link.pr_state end)
          is distinct from (case when v_pr_number is not null then v_pr_state end) then
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'field', 'pr',
        'from', case
          when v_found and v_link.pr_number is not null then jsonb_build_object(
            'number', v_link.pr_number, 'state', v_link.pr_state
          )
        end,
        'to', case
          when v_pr_number is not null then jsonb_build_object(
            'number', v_pr_number, 'state', v_pr_state
          )
        end
      ));
    end if;

    if v_branch is null and v_pr_number is null then
      if v_found then
        delete from public.task_git_links as l
        where l.id = v_link.id;
      end if;
    elsif v_found then
      update public.task_git_links as l
      set
        branch_name = v_branch,
        pr_number = v_pr_number,
        pr_state = v_pr_state,
        pr_url = v_pr_url
      where l.id = v_link.id;
    else
      insert into public.task_git_links (
        id, task_id, repository_id, project_id, branch_name, pr_number, pr_state, pr_url
      )
      values (
        coalesce(v_link_id, gen_random_uuid()),
        p_task_id, v_repository_id, task_project, v_branch, v_pr_number, v_pr_state, v_pr_url
      );
    end if;
  end if;

  if p_label_ids is null then
    perform public.record_task_activity(p_task_id, v_changes);
    return;
  end if;

  label_ids := coalesce(p_label_ids, '{}'::uuid[]);

  select count(*)::integer into distinct_count
  from (
    select distinct unnest(label_ids) as id
  ) as distinct_ids;

  if distinct_count <> coalesce(cardinality(label_ids), 0) then
    raise exception 'Label id list contains duplicates'
      using errcode = 'P0001';
  end if;

  select count(*)::integer into matched_count
  from unnest(label_ids) as lid(id)
  inner join public.labels as l
    on l.id = lid.id
    and l.project_id = task_project;

  if matched_count <> distinct_count then
    raise exception 'Label id list contains unknown labels'
      using errcode = 'P0001';
  end if;

  v_label_names_before := public.task_label_names(p_task_id);

  delete from public.task_labels
  where task_id = p_task_id;

  insert into public.task_labels (task_id, label_id)
  select p_task_id, lid.id
  from unnest(label_ids) as lid(id);

  v_label_names_after := public.task_label_names(p_task_id);
  if v_label_names_after is distinct from v_label_names_before then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'labels',
      'from', to_jsonb(v_label_names_before),
      'to', to_jsonb(v_label_names_after)
    ));
  end if;

  perform public.record_task_activity(p_task_id, v_changes);
end;
$$;

CREATE OR REPLACE FUNCTION public.replace_task_labels(p_task_id uuid, p_label_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  task_project uuid;
  label_ids uuid[] := coalesce(p_label_ids, '{}'::uuid[]);
  distinct_count integer;
  matched_count integer;
  v_label_names_before text[];
  v_label_names_after text[];
begin
  select t.project_id into task_project
  from public.tasks as t
  where t.id = p_task_id;

  if task_project is null then
    raise exception 'Task not found'
      using errcode = 'P0002';
  end if;

  if not public.can_edit_tasks(task_project) then
    raise exception 'Only editors can replace task labels'
      using errcode = '42501';
  end if;

  select count(*)::integer into distinct_count
  from (
    select distinct unnest(label_ids) as id
  ) as distinct_ids;

  if distinct_count <> coalesce(cardinality(label_ids), 0) then
    raise exception 'Label id list contains duplicates'
      using errcode = 'P0001';
  end if;

  select count(*)::integer into matched_count
  from unnest(label_ids) as lid(id)
  inner join public.labels as l
    on l.id = lid.id
    and l.project_id = task_project;

  if matched_count <> distinct_count then
    raise exception 'Label id list contains unknown labels'
      using errcode = 'P0001';
  end if;

  v_label_names_before := public.task_label_names(p_task_id);

  delete from public.task_labels
  where task_id = p_task_id;

  insert into public.task_labels (task_id, label_id)
  select p_task_id, lid.id
  from unnest(label_ids) as lid(id);

  v_label_names_after := public.task_label_names(p_task_id);
  if v_label_names_after is distinct from v_label_names_before then
    perform public.record_task_activity(
      p_task_id,
      jsonb_build_array(jsonb_build_object(
        'field', 'labels',
        'from', to_jsonb(v_label_names_before),
        'to', to_jsonb(v_label_names_after)
      ))
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The database is the only writer of Activity and Notifications
-- ---------------------------------------------------------------------------

drop function if exists public.create_task_notifications(uuid, uuid, jsonb);
drop function if exists public.create_notifications_for_watchers(uuid, uuid, text, jsonb, uuid[]);
drop function if exists public.create_notifications_for_status_change(uuid, uuid, jsonb);
drop function if exists public.create_notifications_for_assignment_change(uuid, uuid, uuid, jsonb);
drop function if exists public.create_notifications_for_author_change(uuid, uuid, uuid, jsonb);
drop function if exists public.create_notifications_for_mentions(uuid, uuid[], text, uuid, text);

revoke all on function public.task_change_source() from public, anon, authenticated;
revoke all on function public.task_person_reference(uuid) from public, anon, authenticated;
revoke all on function public.task_status_reference(uuid, text) from public, anon, authenticated;
revoke all on function public.extract_mentionee_ids(text) from public, anon, authenticated;
revoke all on function public.record_task_activity(uuid, jsonb) from public, anon;
revoke all on function public.fan_out_task_notifications(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.fan_out_task_mentions(uuid, uuid[], text, uuid) from public, anon, authenticated;
revoke all on function public.task_label_names(uuid) from public, anon;
revoke all on function public.tasks_record_activity() from public, anon, authenticated;
revoke all on function public.task_comments_notify() from public, anon, authenticated;

-- Called from the invoker RPCs `update_task_details` / `replace_task_labels`.
grant execute on function public.record_task_activity(uuid, jsonb) to authenticated, service_role;
grant execute on function public.task_label_names(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
