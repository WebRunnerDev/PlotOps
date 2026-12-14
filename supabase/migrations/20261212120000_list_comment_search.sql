-- STORY-333: the List's text search can also look in Comments.
--
-- list_query_tasks gains p_search_comments (default false) and returns
-- comment_snippet. The rest of the function is
-- 20261211120000_list_query_tasks.sql unchanged; read that header for
-- conditions, sort, paging and the key / title / Description search.
--
-- - p_search_comments with a text: a Task also matches when one of its
--   Comments (replies included) holds the text, by the Description's rules:
--   substring plus russian + english + simple full-text stems; a key-shaped
--   text (TASK-12) by substring only. No trigram similarity: that one is for
--   titles.
-- - Security invoker, as before: the caller's RLS on task_comments decides
--   which Comments are searched, so a Comment the caller cannot read neither
--   finds a Task nor shows in a snippet.
-- - A Comment's text is its body with tags cut, the entities TipTap writes
--   (&nbsp; &lt; &gt; &quot; &#39;) and &amp; decoded, and runs of white
--   space made one space (list_comment_plain_text). The Guest twin
--   (src/features/list/lib/run-list-query.ts) reads Comments the same way.
-- - comment_snippet, on each returned row: about 160 characters of the
--   newest matching Comment around the first hit (the substring, else the
--   first word full-text search highlights), cut at words, with "…" where
--   text was cut; null when no Comment matched or the flag is off. It is
--   computed for the page only, not for every match.
-- - Cost: task_comments stores that text (search_text) and its russian +
--   english + simple tsvector (search_vector) as generated columns, so a
--   search reads them instead of stripping and parsing every body again. On
--   20 000 Comments (~700 characters) in one Project, stripping and parsing
--   on the fly took 11-13 s a search, the stored columns 3-4 s; of that,
--   about 3 s is the task_comments RLS check, run on each of the Project's
--   rows, which every read of Comments pays. No GIN or trigram index: the
--   text matches by substring OR full text, and an index on one side cannot
--   answer the OR, so it would cost every Comment write and never be read. If an edit of list_comment_plain_text ever changes the
--   text, the migration must also rewrite the stored columns.
--
-- The new parameter changes the signature, so the old function is dropped
-- first: two overloads would make PostgREST's call by name ambiguous.

drop function if exists public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer);

-- A Comment body as the List searches it (see the header).
create or replace function public.list_comment_plain_text(p_body text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select btrim(regexp_replace(
    replace(replace(replace(replace(replace(replace(
      regexp_replace(coalesce(p_body, ''), '<[^>]*>', ' ', 'g'),
      '&nbsp;', ' '), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''),
      '&amp;', '&'),
    '\s+', ' ', 'g'
  ));
$$;

revoke all on function public.list_comment_plain_text(text) from public;
revoke all on function public.list_comment_plain_text(text) from anon;
grant execute on function public.list_comment_plain_text(text) to authenticated;

alter table public.task_comments
  add column if not exists search_text text
    generated always as (public.list_comment_plain_text(body)) stored;

alter table public.task_comments
  add column if not exists search_vector tsvector
    generated always as (
      to_tsvector('russian'::regconfig, public.list_comment_plain_text(body))
      || to_tsvector('english'::regconfig, public.list_comment_plain_text(body))
      || to_tsvector('simple'::regconfig, public.list_comment_plain_text(body))
    ) stored;

-- The snippet window of list_query_tasks: p_hit is the 1-based place of the
-- hit in p_text. Its Guest twin is `commentSnippet` in run-list-query.ts.
create or replace function public.list_comment_snippet(p_text text, p_hit integer)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_length integer := char_length(coalesce(p_text, ''));
  v_hit integer;
  v_start integer;
  v_lead text;
  v_snippet text;
  v_cut_end boolean;
begin
  if v_length = 0 then
    return null;
  end if;

  v_hit := least(greatest(coalesce(p_hit, 1), 1), v_length);
  v_start := greatest(1, v_hit - 40);

  -- Start at a word: drop the word the window cut into.
  if v_start > 1 and substr(p_text, v_start - 1, 1) <> ' ' then
    v_lead := substr(p_text, v_start, v_hit - v_start);
    if strpos(v_lead, ' ') > 0 then
      v_start := v_start + strpos(v_lead, ' ');
    end if;
  end if;

  v_snippet := substr(p_text, v_start, 160);
  v_cut_end := v_start + 160 <= v_length;

  -- End at a word, unless that word reaches back into the hit.
  if v_cut_end
     and char_length(regexp_replace(v_snippet, ' [^ ]*$', '')) > v_hit - v_start + 40 then
    v_snippet := regexp_replace(v_snippet, ' [^ ]*$', '');
  end if;

  return case when v_start > 1 then '…' else '' end
    || v_snippet
    || case when v_cut_end then '…' else '' end;
end;
$$;

revoke all on function public.list_comment_snippet(text, integer) from public;
revoke all on function public.list_comment_snippet(text, integer) from anon;
grant execute on function public.list_comment_snippet(text, integer) to authenticated;

create or replace function public.list_query_tasks(
  p_project_id uuid,
  p_conditions jsonb default '[]'::jsonb,
  p_text text default null,
  p_sort text default 'created',
  p_descending boolean default true,
  p_today date default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_search_comments boolean default false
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
  comment_snippet text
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
    -- Comments that hold the text, one row each; empty unless asked for.
    -- Read once: every Task below looks its id up in this set.
    comment_hits as materialized (
      select cm.id, cm.task_id, cm.created_at, cm.search_text as plain_body
      from public.task_comments as cm
      where $12
        and cm.project_id = $1
        and (
          cm.search_text ilike $6 escape '\'
          or (not $11 and cm.search_vector @@ $7)
        )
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
        -- Uncorrelated, so Postgres hashes the set once instead of
        -- scanning it per Task.
        or ($12 and r.id in (select h.task_id from comment_hits as h))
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
        row_number() over (order by %s, m.created_at desc, m.id) as place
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
      end as comment_snippet
    from page as p
    left join lateral (
      select h.plain_body
      from comment_hits as h
      where $12
        and h.task_id = p.id
      order by h.created_at desc, h.id
      limit 1
    ) as newest on true
    order by p.place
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
    coalesce(v_q ~* '^[a-z]+-\d+$', false),
    v_search_comments;
end;
$$;

comment on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean) is
  'List page: the Tasks of one Project matching every condition and the text (in Comments too when asked), sorted and paged; total_count = all matches; comment_snippet = why a Comment matched.';

revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean) from public;
revoke all on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean) from anon;
grant execute on function public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean) to authenticated;
