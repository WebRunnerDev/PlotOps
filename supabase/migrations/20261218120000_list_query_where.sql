-- STORY-330: the List's query language joins conditions by OR and groups
-- them in brackets (CONTEXT.md, List).
--
-- list_query_tasks takes p_where: how the conditions of p_conditions and the
-- text join when an OR is among them. A group is {"join": "and" | "or",
-- "items": [...]} with at least two items; an item is a condition's index in
-- p_conditions (from 0), the string "text" for p_text, or a group.
-- - Null (every call before this one): every condition and the text joined
--   by AND, as before.
-- - It names each condition exactly once and "text" at most once, and only
--   with a text; a text it leaves out is joined to it by AND. Anything else
--   is refused (22023), as a malformed condition is.
-- - list_where_sql turns it into a boolean SQL expression over the row's
--   condition results (leaf.hits[n], computed once per row by the same CASE
--   as before) and the text match. Only integers it parsed and fixed words go
--   into that SQL; no text from the caller does.
-- - Archive and Epics stay out unless a condition asks for them, wherever the
--   condition stands (the query language keeps `archived = include` out of
--   an OR).
-- - Nested at most 16 groups deep.
-- The rest of the function is 20261217120000_list_comment_hit_focus.sql
-- unchanged; the Guest twin (src/features/list/lib/run-list-query.ts) reads
-- the grouping the same way.
--
-- saved_filter_query_is_valid takes the key `w`: a Saved filter stores the
-- grouping as the List URL writes it (src/features/list/lib/list-query.ts).
--
-- A new parameter changes the signature, so the old function is dropped
-- first: two overloads would make PostgREST's call by name ambiguous.

create or replace function public.saved_filter_query_is_valid(p_query jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select jsonb_typeof(p_query) = 'object'
    and (p_query - array['c', 'cols', 'comments', 'sort', 'text', 'w']) = '{}'::jsonb
    and not exists (
      select 1
      from jsonb_each(p_query) as entry
      where jsonb_typeof(entry.value) <> 'string'
    );
$$;

-- p_where as a boolean SQL expression: condition n (from 0) is
-- leaf.hits[n + 1], "text" is the marker {text} the caller replaces.
create or replace function public.list_where_sql(p_node jsonb, p_depth integer default 0)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_join text;
  v_item jsonb;
  v_parts text[] := array[]::text[];
begin
  if p_depth > 16 then
    raise exception 'List where is nested too deep'
      using errcode = '22023';
  end if;

  case jsonb_typeof(p_node)
    when 'number' then
      if (p_node #>> '{}') ~ '^\d{1,4}$' then
        return format('leaf.hits[%s]', (p_node #>> '{}')::integer + 1);
      end if;
    when 'string' then
      if (p_node #>> '{}') = 'text' then
        return '{text}';
      end if;
    when 'object' then
      v_join := p_node->>'join';
      if v_join in ('and', 'or')
         and (p_node - array['join', 'items']) = '{}'::jsonb
         and jsonb_typeof(p_node->'items') = 'array'
         and jsonb_array_length(p_node->'items') >= 2 then
        for v_item in select value from jsonb_array_elements(p_node->'items')
        loop
          v_parts := v_parts || public.list_where_sql(v_item, p_depth + 1);
        end loop;
        return '(' || array_to_string(v_parts, ' ' || v_join || ' ') || ')';
      end if;
    else
      null;
  end case;

  raise exception 'Malformed List where: %', left(p_node::text, 80)
    using errcode = '22023';
end;
$$;

revoke all on function public.list_where_sql(jsonb, integer) from public;
revoke all on function public.list_where_sql(jsonb, integer) from anon;
grant execute on function public.list_where_sql(jsonb, integer) to authenticated;

drop function if exists public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[]);

create or replace function public.list_query_tasks(
  p_project_id uuid,
  p_conditions jsonb default '[]'::jsonb,
  p_text text default null,
  p_sort text default 'created',
  p_descending boolean default true,
  p_today date default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_search_comments boolean default false,
  p_comment_task_ids uuid[] default null,
  p_where jsonb default null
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
  total_count bigint,
  comment_snippet text,
  comment_id uuid,
  comment_author_name text,
  comment_created_at timestamptz,
  comment_task_ids uuid[]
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
  v_search_comments boolean;
  v_count integer;
  v_where text;
  v_text_sql text;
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

  v_search_comments := coalesce(p_search_comments, false) and v_q is not null;

  -- Key, title, Description or (when asked) a Comment holds the text; the
  -- parameters are those of the query below.
  v_text_sql := $text$(
        -- A key-shaped query (TASK-12) finds that key exactly, plus titles
        -- and Descriptions holding it: fuzzy matches on "task" would bring
        -- back the whole Project.
        ($11 and upper(r.task_key) = upper($5))
        or (not $11 and r.task_key ilike $6 escape '\')
        or r.title ilike $6 escape '\'
        or r.plain_description ilike $6 escape '\'
        -- Uncorrelated, so Postgres hashes the set once instead of
        -- scanning it per Task.
        or ($12 and $13::uuid[] is null and r.id in (select h.task_id from comment_hits as h))
        -- A set, not = any: Postgres hashes it once instead of reading the
        -- whole array for each Task.
        or ($12 and r.id in (select unnest($13::uuid[])))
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
      )$text$;

  v_count := jsonb_array_length(v_conditions);
  if p_where is null then
    v_where := coalesce(
      (select string_agg(format('leaf.hits[%s]', n), ' and ' order by n) from generate_series(1, v_count) as n),
      'true'
    );
  else
    v_where := public.list_where_sql(p_where);
    if (
      select coalesce(array_agg(m.hit[1]::integer order by m.hit[1]::integer), array[]::integer[])
      from regexp_matches(v_where, 'leaf\.hits\[(\d+)\]', 'g') as m(hit)
    ) is distinct from (
      select coalesce(array_agg(n order by n), array[]::integer[])
      from generate_series(1, v_count) as n
    ) then
      raise exception 'List where must name each condition once'
        using errcode = '22023';
    end if;
    if (select count(*) from regexp_matches(v_where, '\{text\}', 'g')) > 1 then
      raise exception 'List where names the text more than once'
        using errcode = '22023';
    end if;
    if position('{text}' in v_where) > 0 and v_q is null then
      raise exception 'List where names the text, but there is none'
        using errcode = '22023';
    end if;
  end if;

  if position('{text}' in v_where) > 0 then
    v_where := replace(v_where, '{text}', v_text_sql);
  elsif v_q is not null then
    v_where := format('(%s) and %s', v_where, v_text_sql);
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
    -- The one definition of "a Comment holds the text", for the search
    -- below and for the snippet's Comment. Not materialized: each use is
    -- inlined with its own filter, so the search reads the Project's
    -- Comments only when asked to, and the snippet reads only the page's
    -- rows' Comments through the (task_id, created_at) index.
    matching_comments as not materialized (
      select cm.id, cm.task_id, cm.author_id, cm.created_at, cm.search_text
      from public.task_comments as cm
      where $12
        and cm.project_id = $1
        and (
          cm.search_text ilike $6 escape '\'
          or (not $11 and cm.search_vector @@ $7)
        )
    ),
    -- Tasks with a Comment that holds the text; empty unless asked for and
    -- no list of them was passed ($13). Read once: every Task below looks
    -- its id up in this set.
    comment_hits as materialized (
      select distinct mc.task_id
      from matching_comments as mc
      where $13::uuid[] is null
    ),
    matched as (
      select r.*
      from rows as r
      -- Each condition's result for this row, in p_conditions' order: the
      -- grouping below reads them as leaf.hits[n].
      cross join lateral (
        select array(
          select coalesce(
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
                else (
                  coalesce(r.assignee_id::text = any (v.vals), false)
                  or (r.assignee_id is null and 'none' = any (v.vals))
                ) = (v.op = 'is')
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
          from jsonb_array_elements($2) with ordinality as c(cond, n)
          cross join lateral (
            select
              c.cond->>'field' as field,
              c.cond->>'op' as op,
              coalesce(
                array(select jsonb_array_elements_text(c.cond->'values')),
                array[]::text[]
              ) as vals
          ) as v
          order by c.n
        ) as hits
      ) as leaf
      where %2$s
    ),
    -- What a next page passes back as $13: the matching Tasks found
    -- through a Comment.
    found_by_comment as (
      select array(
        select m.id
        from matched as m
        where m.id in (select h.task_id from comment_hits as h)
        order by m.id
      ) as ids
    ),
    -- The page, before its snippets: only these rows read a Comment again.
    page as (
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
        count(*) over () as total_count,
        row_number() over (order by %1$s, m.created_at desc, m.id) as place
      from matched as m
      order by place
      limit $9
      offset $10
    )
    select
      p.id,
      p.task_key,
      p.title,
      p.task_type,
      p.priority,
      p.status,
      p.column_name,
      p.is_done,
      p.board_id,
      p.board_name,
      p.assignee_id,
      p.assignee_name,
      p.assignee_avatar_url,
      p.author_id,
      p.author_name,
      p.deadline,
      p.estimate,
      p.epic_id,
      p.epic_key,
      p.epic_title,
      p.epic_color,
      p.sprint_id,
      p.sprint_name,
      p.parent_id,
      p.parent_key,
      p.label_ids,
      p.created_at,
      p.updated_at,
      p.archived_at,
      p.has_open_blocker,
      p.has_pr,
      p.pr_merged,
      p.total_count,
      case
        when newest.plain_body is not null then public.list_comment_snippet(
          newest.plain_body,
          coalesce(
            nullif(strpos(lower(newest.plain_body), lower($5)), 0),
            nullif(strpos(
              ts_headline(
                'russian',
                newest.plain_body,
                $7,
                format('StartSel=%%s, StopSel=%%s, HighlightAll=true', chr(1), chr(2))
              ),
              chr(1)
            ), 0),
            1
          )
        )
      end as comment_snippet,
      newest.id as comment_id,
      coalesce(
        nullif(btrim(concat_ws(' ', nullif(btrim(comment_author.first_name), ''), nullif(btrim(comment_author.last_name), ''))), ''),
        nullif(btrim(comment_author.username), '')
      ) as comment_author_name,
      newest.created_at as comment_created_at,
      case
        when $12 and $13::uuid[] is null and p.place = $10 + 1
          then (select f.ids from found_by_comment as f)
      end as comment_task_ids
    from page as p
    left join lateral (
      select mc.id, mc.author_id, mc.created_at, mc.search_text as plain_body
      from matching_comments as mc
      where mc.task_id = p.id
      order by mc.created_at desc, mc.id
      limit 1
    ) as newest on true
    left join public.profiles as comment_author on comment_author.id = newest.author_id
    order by p.place
    $query$,
    v_order,
    v_where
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
    coalesce(v_q ~* '^[a-z]+-\d+$', false),
    v_search_comments,
    p_comment_task_ids;
end;
$$;

comment on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb) is
  'List page: the Tasks of one Project matching every condition and the text (in Comments too when asked), sorted and paged; total_count = all matches; comment_snippet = why a Comment matched; comment_id, comment_author_name, comment_created_at = that Comment; comment_task_ids (first row, when Comments were searched) = pass back as p_comment_task_ids for the next pages; p_where = how the conditions and the text join when an OR is among them (null: all by AND).';

revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb) from public;
revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb) from anon;
grant execute on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb) to authenticated;
