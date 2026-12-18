-- TASK-225: the Notification search reads a stored tsvector instead of
-- computing to_tsvector three times per row.
--
-- list_notifications_for_recipient (20261122120000) scans the recipient's
-- Notifications newest first and tests each row against the text: ilike,
-- word and title similarity, and full-text search over
--   to_tsvector('russian', doc) || to_tsvector('english', doc)
--     || to_tsvector('simple', doc)
-- where doc is notification_search_document(key, title, Kind, metadata,
-- Project name). The three to_tsvector calls over the metadata JSON were most
-- of the cost of a search that matches few rows.
--
-- notifications.search_vector stores that vector for everything in doc but
-- the Project name, which lives in projects and can change; the search adds
-- the Project name's vector at query time. Both vectors come from one
-- function, notification_search_vector(text). Same answers: plainto_tsquery
-- joins words with & only (no phrase operators) and `||` of tsqueries is OR,
-- so a match depends only on the set of lexemes, and the lexemes of
-- `a || ' ' || b` are those of a plus those of b.
--
-- A trigger fills the column, not `generated always as ... stored`: Postgres
-- recomputes a stored generated column on every UPDATE of the row, so marking
-- Notifications read (read_at only) would pay three to_tsvector calls per row.
-- The trigger runs on INSERT and on an UPDATE that names a column of the
-- text; naming search_vector itself recomputes it too, so a client cannot
-- store a vector of its own.
--
-- No GIN or trigram index: every branch of the search is ORed with the others
-- and two of them (the whole doc ilike, word similarity) read the Project
-- name from a join, so no index on notifications can answer the WHERE and
-- the planner keeps notifications_recipient_created_at_idx. The scan is one
-- recipient's Notifications, which retention bounds (read: 30 days, unread:
-- 90). An unused index would only slow every fan-out insert.
--
-- notification_search_document, notification_kind_search_text or
-- notification_search_vector changing their output leaves stored vectors
-- stale: recompute them in the same migration with
-- `update public.notifications set search_vector = null`. The comment on
-- each of those functions says so, for the next migration that redefines
-- one; notification_search_vector_test checks every stored vector against
-- a fresh one.

alter table public.notifications
  add column if not exists search_vector tsvector;

comment on column public.notifications.search_vector is
  'Full-text vector of the Notification''s own search text (notification_search_document without the Project name), filled by notifications_set_search_vector. list_notifications_for_recipient adds the Project name''s vector. A migration that changes notification_search_document, notification_kind_search_text or notification_search_vector must recompute it in the same migration with `update public.notifications set search_vector = null`.';

-- The full-text vector of a search text: Russian, English and simple
-- lexemes. The stored vector and the Project name's vector at query time
-- both come from here, so they cannot drift apart.
create or replace function public.notification_search_vector(p_text text)
returns tsvector
language sql
immutable
parallel safe
security invoker
set search_path = ''
as $$
  select to_tsvector('russian', p_text)
    || to_tsvector('english', p_text)
    || to_tsvector('simple', p_text);
$$;

revoke all on function public.notification_search_vector(text) from public;
revoke all on function public.notification_search_vector(text) from anon;
grant execute on function public.notification_search_vector(text) to authenticated;

comment on function public.notification_search_vector(text) is
  'Full-text vector of a Notification search text (russian || english || simple). notifications.search_vector stores it: a migration that changes this function must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

comment on function public.notification_search_document(text, text, text, jsonb, text) is
  'Search text of a Notification. notifications.search_vector stores its vector: a migration that changes this function''s output must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

comment on function public.notification_kind_search_text(text) is
  'Words a search finds a Notification Kind by. notifications.search_vector stores them: a migration that changes this function''s output must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

create or replace function public.notifications_set_search_vector()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.search_vector := public.notification_search_vector(
    public.notification_search_document(
      new.task_key,
      new.task_title,
      new.kind,
      new.metadata,
      null
    )
  );
  return new;
end;
$$;

-- Trigger only: no client calls it.
revoke all on function public.notifications_set_search_vector() from public, anon, authenticated;

comment on function public.notifications_set_search_vector() is
  'Fills notifications.search_vector from notification_search_document and notification_search_vector. A migration that changes either of those, notification_kind_search_text, or the columns this trigger reads must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

drop trigger if exists notifications_search_vector on public.notifications;
create trigger notifications_search_vector
  before insert or update of task_key, task_title, kind, metadata, search_vector
  on public.notifications
  for each row
  execute function public.notifications_set_search_vector();

-- Backfill: naming search_vector fires the trigger.
update public.notifications
set search_vector = null;

-- Body of 20261122120000 but for the full-text branch, which reads
-- search_vector plus the Project name's vector.
create or replace function public.list_notifications_for_recipient(
  p_q text default null,
  p_project_id uuid default null,
  p_limit int default 30,
  p_offset int default 0,
  p_matched_kinds text[] default null,
  p_extra_patterns text[] default null
)
returns table (
  id uuid,
  recipient_id uuid,
  project_id uuid,
  task_id uuid,
  kind text,
  task_key text,
  task_title text,
  metadata jsonb,
  read_at timestamptz,
  created_at timestamptz,
  actor_id uuid,
  actor_first_name text,
  actor_last_name text,
  actor_username text,
  actor_avatar_url text
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  actor uuid := (select auth.uid());
  v_q text;
  v_pattern text;
  v_limit int;
  v_offset int;
  v_kinds text[];
  v_extra text[];
  v_tsquery tsquery;
begin
  if actor is null then
    return;
  end if;

  v_limit := greatest(1, coalesce(p_limit, 30));
  v_offset := greatest(0, coalesce(p_offset, 0));
  v_q := nullif(btrim(coalesce(p_q, '')), '');
  v_kinds := nullif(p_matched_kinds, '{}'::text[]);
  v_extra := nullif(p_extra_patterns, '{}'::text[]);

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

  return query
  select
    matched.id,
    matched.recipient_id,
    matched.project_id,
    matched.task_id,
    matched.kind,
    matched.task_key,
    matched.task_title,
    matched.metadata,
    matched.read_at,
    matched.created_at,
    matched.actor_id,
    actor_profile.first_name,
    actor_profile.last_name,
    actor_profile.username,
    actor_profile.avatar_url
  from (
    select
      n.*,
      p.name as project_name,
      public.notification_search_document(
        n.task_key,
        n.task_title,
        n.kind,
        n.metadata,
        p.name
      ) as search_doc
    from public.notifications as n
    left join public.projects as p on p.id = n.project_id
    where n.recipient_id = actor
      and (p_project_id is null or n.project_id = p_project_id)
  ) as matched
  -- Profiles RLS: only teammates' profiles resolve; others stay null.
  left join public.profiles as actor_profile
    on actor_profile.id = matched.actor_id
  where
    v_q is null
    or matched.task_key ilike v_pattern escape '\'
    or matched.task_title ilike v_pattern escape '\'
    or matched.kind ilike v_pattern escape '\'
    or matched.metadata::text ilike v_pattern escape '\'
    or matched.search_doc ilike v_pattern escape '\'
    or (v_kinds is not null and matched.kind = any (v_kinds))
    or (
      v_extra is not null
      and exists (
        select 1
        from unnest(v_extra) as extra(token)
        where matched.metadata::text ilike
          (
            '%'
            || replace(
              replace(replace(extra.token, '\', '\\'), '%', '\%'),
              '_',
              '\_'
            )
            || '%'
          ) escape '\'
      )
    )
    or (
      v_q is not null
      and (
        (
          matched.search_vector
          || public.notification_search_vector(
            coalesce(matched.project_name, '')
          )
        ) @@ coalesce(v_tsquery, ''::tsquery)
        or extensions.word_similarity(lower(v_q), lower(matched.search_doc))
          >= 0.4
        or extensions.similarity(
          lower(coalesce(matched.task_title, '')),
          lower(v_q)
        ) >= 0.3
        or extensions.similarity(
          lower(coalesce(matched.task_key, '')),
          lower(v_q)
        ) >= 0.4
      )
    )
  order by matched.created_at desc, matched.id desc
  limit v_limit
  offset v_offset;
end;
$$;
