-- TASK-327: the List page — one RPC filters, sorts and pages every Task of a
-- Project across its Boards.
--
-- list_query_tasks(p_project_id, p_conditions, p_text, p_sort, p_descending,
--                  p_today, p_limit, p_offset)
--
-- - Security invoker: the caller's RLS on tasks, boards, columns, Labels,
--   Sprints, Git links and Custom field definitions and values decides what it reads, so any
--   Team Role (Viewer included) gets the Project's Tasks and a non-member gets
--   no rows.
-- - p_conditions is the List query's condition set, joined by AND. Each
--   element is {"field", "op", "values"?, "from"?, "to"?, "field_id"?,
--   "text"?}; the shape is the client's ListCondition
--   (src/features/list/lib/list-query.ts). An unknown field or operator, or a
--   malformed value, is refused (22023) instead of matching nothing.
-- - Archived Tasks are left out unless a condition {"field": "archived",
--   "op": "include"} is present. Epics are left out unless a Task type
--   condition with op "is" lists "epic".
-- - Column conditions match by column name, trimmed and case-folded, on every
--   Board — as Cumulative flow matches columns across Boards.
-- - A Subtask's Epic is its Parent Task's Epic (CONTEXT.md, Subtask).
-- - Updated = the Task's last Activity row, else its creation.
-- - Custom field conditions (contains, empty, not empty) see only Tasks whose
--   type the field's applies_to lists: a value of another type is hidden
--   (CONTEXT.md, Custom field), so it neither matches nor counts as filled,
--   and such a Task is not "empty" either.
-- - p_text searches key, title and Description (tags stripped) the way
--   Notifications search does: substring, russian + english + simple
--   full-text stems, and trigram similarity on the title. A key-shaped
--   query (TASK-12) finds the Task with that key and Tasks whose title or
--   Description contain that text, with no stems or similarity: keys share
--   their prefix, so fuzzy matching on them brings back almost every Task.
-- - Texts are trimmed with btrim (spaces only); the Guest twin
--   (src/features/list/lib/run-list-query.ts) trims the same way.
-- - p_today is the caller's calendar day, for "overdue" (Deadline before
--   today, not Done).
-- - total_count on every row is the number of matches before paging.

create or replace function public.list_query_tasks(
  p_project_id uuid,
  p_conditions jsonb default '[]'::jsonb,
  p_text text default null,
  p_sort text default 'created',
  p_descending boolean default true,
  p_today date default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  task_key text,
  title text,
  task_type text,
  priority text,
  status text,
  column_name text,
  is_done boolean,
  board_id uuid,
  board_name text,
  assignee_id uuid,
  assignee_name text,
  assignee_avatar_url text,
  author_id uuid,
  author_name text,
  deadline date,
  estimate integer,
  epic_id uuid,
  epic_key text,
  epic_title text,
  epic_color text,
  sprint_id uuid,
  sprint_name text,
  parent_id uuid,
  parent_key text,
  label_ids uuid[],
  created_at timestamptz,
  updated_at timestamptz,
  archived_at timestamptz,
  has_open_blocker boolean,
  has_pr boolean,
  pr_merged boolean,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_conditions jsonb := coalesce(p_conditions, '[]'::jsonb);
  v_condition jsonb;
  v_field text;
  v_op text;
  v_value text;
  v_limit integer;
  v_offset integer;
  v_q text;
  v_pattern text;
  v_tsquery tsquery;
  v_include_archived boolean := false;
  v_show_epics boolean := false;
  v_direction text := case when coalesce(p_descending, true) then 'desc' else 'asc' end;
  v_order text;
begin
  if jsonb_typeof(v_conditions) <> 'array' then
    raise exception 'List conditions must be an array'
      using errcode = '22023';
  end if;

  v_limit := least(200, greatest(1, coalesce(p_limit, 50)));
  v_offset := greatest(0, coalesce(p_offset, 0));

  -- Validate every condition up front, so a malformed one is refused rather
  -- than silently matching nothing.
  for v_condition in select value from jsonb_array_elements(v_conditions)
  loop
    if jsonb_typeof(v_condition) <> 'object' then
      raise exception 'A List condition must be an object'
        using errcode = '22023';
    end if;

    v_field := v_condition->>'field';
    v_op := v_condition->>'op';

    if not (
      (v_field in ('board', 'column', 'type') and v_op in ('is', 'isNot'))
      or (v_field in ('priority', 'assignee', 'author', 'label', 'epic', 'parent')
          and v_op in ('is', 'isNot', 'isEmpty', 'isNotEmpty'))
      or (v_field = 'sprint' and v_op in ('is', 'isNot'))
      or (v_field in ('done', 'blocked', 'hasPr', 'prMerged') and v_op in ('is', 'isNot'))
      or (v_field = 'deadline' and v_op in ('between', 'isEmpty', 'isNotEmpty', 'overdue'))
      or (v_field in ('created', 'updated') and v_op = 'between')
      or (v_field = 'estimate' and v_op in ('between', 'isEmpty', 'isNotEmpty'))
      or (v_field = 'archived' and v_op = 'include')
      or (v_field = 'custom' and v_op in ('contains', 'isEmpty', 'isNotEmpty'))
    ) then
      raise exception 'Unknown List condition: % %', coalesce(v_field, 'null'), coalesce(v_op, 'null')
        using errcode = '22023';
    end if;

    if v_op in ('is', 'isNot')
       and v_field not in ('done', 'blocked', 'hasPr', 'prMerged') then
      if jsonb_typeof(v_condition->'values') is distinct from 'array'
         or jsonb_array_length(v_condition->'values') = 0
         or exists (
           select 1
           from jsonb_array_elements(v_condition->'values') as element(value)
           where jsonb_typeof(element.value) <> 'string'
         ) then
        raise exception 'List condition % needs a list of values', v_field
          using errcode = '22023';
      end if;
    end if;

    if v_op = 'between' then
      if v_condition->>'from' is null and v_condition->>'to' is null then
        raise exception 'List condition % needs a from or a to', v_field
          using errcode = '22023';
      end if;

      foreach v_value in array array[v_condition->>'from', v_condition->>'to']
      loop
        continue when v_value is null;
        -- Shapes are checked before casting: a bare ::date / ::timestamptz
        -- would also accept "tomorrow", "epoch" or "infinity".
        if (v_field = 'deadline' and v_value !~ '^\d{4}-\d{2}-\d{2}$')
           or (v_field in ('created', 'updated')
               and v_value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$')
           or (v_field = 'estimate' and v_value !~ '^\d{1,4}$') then
          raise exception 'List condition % has a malformed bound: %', v_field, v_value
            using errcode = '22023';
        end if;
      end loop;
    end if;

    if v_field = 'deadline' and v_op = 'overdue' and p_today is null then
      raise exception 'An overdue condition needs the caller''s today'
        using errcode = '22023';
    end if;

    if v_field = 'custom' then
      if coalesce(v_condition->>'field_id', '') !~ '^[0-9a-fA-F-]{36}$' then
        raise exception 'A Custom field condition needs a field_id'
          using errcode = '22023';
      end if;
      if v_op = 'contains' and nullif(btrim(coalesce(v_condition->>'text', '')), '') is null then
        raise exception 'A Custom field "contains" condition needs a text'
          using errcode = '22023';
      end if;
    end if;

    if v_field = 'archived' then
      v_include_archived := true;
    end if;

    if v_field = 'type' and v_op = 'is' and (v_condition->'values') ? 'epic' then
      v_show_epics := true;
    end if;
  end loop;

  v_order := case coalesce(p_sort, 'created')
    when 'created' then format('m.created_at %s', v_direction)
    when 'updated' then format('m.updated_at %s', v_direction)
    when 'key' then format(
      'split_part(m.task_key, ''-'', 1) %1$s, '
      || 'nullif(regexp_replace(split_part(m.task_key, ''-'', 2), ''\D'', '''', ''g''), '''')::bigint %1$s nulls last',
      v_direction
    )
    when 'title' then format('lower(m.title) %s', v_direction)
    when 'type' then format('m.task_type %s', v_direction)
    when 'priority' then format(
      'case m.priority when ''urgent'' then 4 when ''high'' then 3 '
      || 'when ''medium'' then 2 when ''low'' then 1 end %s nulls last',
      v_direction
    )
    when 'status' then format('lower(m.column_name) %s nulls last', v_direction)
    when 'board' then format('lower(m.board_name) %s', v_direction)
    when 'assignee' then format('lower(m.assignee_name) %s nulls last', v_direction)
    when 'author' then format('lower(m.author_name) %s nulls last', v_direction)
    when 'deadline' then format('m.deadline %s nulls last', v_direction)
    when 'estimate' then format('m.estimate %s nulls last', v_direction)
    when 'parent' then format(
      'nullif(regexp_replace(split_part(m.parent_key, ''-'', 2), ''\D'', '''', ''g''), '''')::bigint %s nulls last',
      v_direction
    )
    when 'epic' then format('lower(m.epic_title) %s nulls last', v_direction)
    when 'sprint' then format('lower(m.sprint_name) %s nulls last', v_direction)
    when 'labels' then format(
      '(select min(lower(l.name)) from public.labels as l where l.id = any (m.label_ids)) %s nulls last',
      v_direction
    )
    else null
  end;

  if v_order is null then
    raise exception 'Unknown List sort: %', p_sort
      using errcode = '22023';
  end if;

  v_q := nullif(btrim(coalesce(p_text, '')), '');
  if v_q is not null then
    v_pattern :=
      '%'
      || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_')
      || '%';

    begin
      v_tsquery :=
        coalesce(plainto_tsquery('russian', v_q), ''::tsquery)
        || coalesce(plainto_tsquery('english', v_q), ''::tsquery)
        || coalesce(plainto_tsquery('simple', v_q), ''::tsquery);
    exception
      when others then
        v_tsquery := ''::tsquery;
    end;
  end if;

  return query execute format(
    $query$
    with rows as (
      select
        t.id,
        t.task_key,
        t.title,
        regexp_replace(coalesce(t.description, ''), '<[^>]*>', ' ', 'g') as plain_description,
        t.task_type::text as task_type,
        t.priority,
        t.status,
        col.name as column_name,
        coalesce(col.is_done, false) as is_done,
        t.board_id,
        b.name as board_name,
        t.assignee_id,
        coalesce(
          nullif(btrim(concat_ws(' ', nullif(btrim(assignee.first_name), ''), nullif(btrim(assignee.last_name), ''))), ''),
          nullif(btrim(assignee.username), '')
        ) as assignee_name,
        assignee.avatar_url as assignee_avatar_url,
        t.author_id,
        coalesce(
          nullif(btrim(concat_ws(' ', nullif(btrim(author.first_name), ''), nullif(btrim(author.last_name), ''))), ''),
          nullif(btrim(author.username), '')
        ) as author_name,
        t.deadline,
        t.estimate,
        epic.id as epic_id,
        epic.task_key as epic_key,
        epic.title as epic_title,
        epic.epic_color,
        t.sprint_id,
        sprint.name as sprint_name,
        t.parent_id,
        parent.task_key as parent_key,
        array(
          select tl.label_id
          from public.task_labels as tl
          where tl.task_id = t.id
          order by tl.label_id
        ) as label_ids,
        t.created_at,
        greatest(
          t.created_at,
          (
            select max(a.created_at)
            from public.activity_log as a
            where a.task_id = t.id
          )
        ) as updated_at,
        t.archived_at,
        exists (
          select 1
          from public.task_links as link
          inner join public.tasks as blocker
            on blocker.id = link.source_task_id
          left join public.board_columns as blocker_col
            on blocker_col.board_id = blocker.board_id
           and blocker_col.id = blocker.status
          where link.target_task_id = t.id
            and link.kind = 'blocks'
            and blocker.archived_at is null
            and coalesce(blocker_col.is_done, false) is not true
        ) as has_open_blocker,
        exists (
          select 1
          from public.task_git_links as g
          where g.task_id = t.id
            and g.pr_number is not null
        ) as has_pr,
        exists (
          select 1
          from public.task_git_links as g
          where g.task_id = t.id
            and g.pr_state = 'merged'
        ) as pr_merged
      from public.tasks as t
      inner join public.boards as b on b.id = t.board_id
      left join public.board_columns as col
        on col.board_id = t.board_id
       and col.id = t.status
      left join public.profiles as assignee on assignee.id = t.assignee_id
      left join public.profiles as author on author.id = t.author_id
      left join public.tasks as parent on parent.id = t.parent_id
      left join public.tasks as epic on epic.id = coalesce(t.epic_id, parent.epic_id)
      left join public.sprints as sprint on sprint.id = t.sprint_id
      where t.project_id = $1
        and (t.archived_at is null or $3)
        and (t.task_type <> 'epic' or $4)
    ),
    matched as (
      select r.*
      from rows as r
      where not exists (
        select 1
        from jsonb_array_elements($2) as c(cond)
        cross join lateral (
          select
            c.cond->>'field' as field,
            c.cond->>'op' as op,
            coalesce(
              array(select jsonb_array_elements_text(c.cond->'values')),
              array[]::text[]
            ) as vals
        ) as v
        where not coalesce(
          case v.field
            when 'board' then
              (r.board_id::text = any (v.vals)) = (v.op = 'is')
            when 'column' then
              coalesce(
                lower(btrim(r.column_name)) = any (
                  array(select lower(btrim(x)) from unnest(v.vals) as x)
                ),
                false
              ) = (v.op = 'is')
            when 'type' then
              (r.task_type = any (v.vals)) = (v.op = 'is')
            when 'done' then
              r.is_done = (v.op = 'is')
            when 'blocked' then
              r.has_open_blocker = (v.op = 'is')
            when 'hasPr' then
              r.has_pr = (v.op = 'is')
            when 'prMerged' then
              r.pr_merged = (v.op = 'is')
            when 'archived' then
              true
            when 'priority' then
              case v.op
                when 'isEmpty' then r.priority is null
                when 'isNotEmpty' then r.priority is not null
                else coalesce(r.priority = any (v.vals), false) = (v.op = 'is')
              end
            when 'assignee' then
              case v.op
                when 'isEmpty' then r.assignee_id is null
                when 'isNotEmpty' then r.assignee_id is not null
                else coalesce(r.assignee_id::text = any (v.vals), false) = (v.op = 'is')
              end
            when 'author' then
              case v.op
                when 'isEmpty' then r.author_id is null
                when 'isNotEmpty' then r.author_id is not null
                else coalesce(r.author_id::text = any (v.vals), false) = (v.op = 'is')
              end
            when 'epic' then
              case v.op
                when 'isEmpty' then r.epic_id is null
                when 'isNotEmpty' then r.epic_id is not null
                else coalesce(r.epic_id::text = any (v.vals), false) = (v.op = 'is')
              end
            when 'parent' then
              case v.op
                when 'isEmpty' then r.parent_id is null
                when 'isNotEmpty' then r.parent_id is not null
                else coalesce(r.parent_id::text = any (v.vals), false) = (v.op = 'is')
              end
            when 'label' then
              case v.op
                when 'isEmpty' then cardinality(r.label_ids) = 0
                when 'isNotEmpty' then cardinality(r.label_ids) > 0
                else (r.label_ids::text[] && v.vals) = (v.op = 'is')
              end
            when 'sprint' then
              (
                coalesce(r.sprint_id::text = any (v.vals), false)
                or (r.sprint_id is null and 'backlog' = any (v.vals))
              ) = (v.op = 'is')
            when 'deadline' then
              case v.op
                when 'isEmpty' then r.deadline is null
                when 'isNotEmpty' then r.deadline is not null
                when 'overdue' then r.deadline < $8 and not r.is_done
                else
                  r.deadline is not null
                  and (c.cond->>'from' is null or r.deadline >= (c.cond->>'from')::date)
                  and (c.cond->>'to' is null or r.deadline <= (c.cond->>'to')::date)
              end
            when 'estimate' then
              case v.op
                when 'isEmpty' then r.estimate is null
                when 'isNotEmpty' then r.estimate is not null
                else
                  r.estimate is not null
                  and (c.cond->>'from' is null or r.estimate >= (c.cond->>'from')::integer)
                  and (c.cond->>'to' is null or r.estimate <= (c.cond->>'to')::integer)
              end
            when 'created' then
              (c.cond->>'from' is null or r.created_at >= (c.cond->>'from')::timestamptz)
              and (c.cond->>'to' is null or r.created_at < (c.cond->>'to')::timestamptz)
            when 'updated' then
              (c.cond->>'from' is null or r.updated_at >= (c.cond->>'from')::timestamptz)
              and (c.cond->>'to' is null or r.updated_at < (c.cond->>'to')::timestamptz)
            when 'custom' then
              exists (
                select 1
                from public.custom_field_definitions as d
                where d.id = (c.cond->>'field_id')::uuid
                  and r.task_type = any (d.applies_to::text[])
              )
              and case v.op
                when 'contains' then exists (
                  select 1
                  from public.task_custom_field_values as cv
                  where cv.task_id = r.id
                    and cv.field_id = (c.cond->>'field_id')::uuid
                    and cv.value ilike (
                      '%%'
                      || replace(replace(replace(btrim(c.cond->>'text'), '\', '\\'), '%%', '\%%'), '_', '\_')
                      || '%%'
                    ) escape '\'
                )
                else exists (
                  select 1
                  from public.task_custom_field_values as cv
                  where cv.task_id = r.id
                    and cv.field_id = (c.cond->>'field_id')::uuid
                    and btrim(cv.value) <> ''
                ) = (v.op = 'isNotEmpty')
              end
          end,
          false
        )
      )
      and (
        $5::text is null
        -- A key-shaped query (TASK-12) finds that key exactly, plus titles
        -- and Descriptions holding it: fuzzy matches on "task" would bring
        -- back the whole Project.
        or ($11 and upper(r.task_key) = upper($5))
        or (not $11 and r.task_key ilike $6 escape '\')
        or r.title ilike $6 escape '\'
        or r.plain_description ilike $6 escape '\'
        or (
          not $11
          and (
            (
              to_tsvector('russian', r.title || ' ' || r.plain_description)
              || to_tsvector('english', r.title || ' ' || r.plain_description)
              || to_tsvector('simple', r.title || ' ' || r.plain_description)
            ) @@ $7
            or extensions.word_similarity(lower($5), lower(r.title)) >= 0.4
            or extensions.similarity(lower(r.title), lower($5)) >= 0.3
          )
        )
      )
    )
    select
      m.id,
      m.task_key,
      m.title,
      m.task_type,
      m.priority,
      m.status,
      m.column_name,
      m.is_done,
      m.board_id,
      m.board_name,
      m.assignee_id,
      m.assignee_name,
      m.assignee_avatar_url,
      m.author_id,
      m.author_name,
      m.deadline,
      m.estimate,
      m.epic_id,
      m.epic_key,
      m.epic_title,
      m.epic_color,
      m.sprint_id,
      m.sprint_name,
      m.parent_id,
      m.parent_key,
      m.label_ids,
      m.created_at,
      m.updated_at,
      m.archived_at,
      m.has_open_blocker,
      m.has_pr,
      m.pr_merged,
      count(*) over () as total_count
    from matched as m
    order by %s, m.created_at desc, m.id
    limit $9
    offset $10
    $query$,
    v_order
  )
  using
    p_project_id,
    v_conditions,
    v_include_archived,
    v_show_epics,
    v_q,
    v_pattern,
    coalesce(v_tsquery, ''::tsquery),
    p_today,
    v_limit,
    v_offset,
    coalesce(v_q ~* '^[a-z]+-\d+$', false);
end;
$$;

comment on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer) is
  'List page (TASK-327): the Tasks of one Project matching every condition, sorted and paged; total_count = all matches.';

revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer) from public;
revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer) from anon;
grant execute on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer) to authenticated;
