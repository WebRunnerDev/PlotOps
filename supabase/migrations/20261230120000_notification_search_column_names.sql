-- TASK-303: the Notification search finds a default column by the Russian name
-- the app shows for it.
--
-- The app shows a column that still has its default id and its exact default
-- English name in the interface language (columnDisplayName in
-- src/entities/board-column): "→ Done" reads "→ Готово". The search text held
-- only the stored English name, so «Готово» did not find that Notification.
--
-- notification_column_search_text gives the Russian names under the same rule,
-- for the two Kinds whose text shows columns. It is null when there is none,
-- and concat_ws skips it, so every other search text stays as it was.
-- list_notifications_for_recipient reads the text through
-- notification_search_document and does not change.

-- `->` and `->>` give null, not an error, for a key of a string, an array or
-- null: metadata of another shape (old rows hold `"to": "done"`) adds nothing
-- and never fails the insert of a Notification.
create or replace function public.notification_column_search_text(
  p_kind text,
  p_metadata jsonb
)
returns text
language sql
immutable
parallel safe
security invoker
set search_path = ''
as $$
  select string_agg(shown.name_ru, ' ' order by shown.position)
  from (
    values
      (0, 'todo', 'To Do', 'К выполнению'),
      (1, 'in_progress', 'In Progress', 'В работе'),
      (2, 'in_review', 'In Review', 'На ревью'),
      (3, 'done', 'Done', 'Готово')
  ) as shown (position, id, name, name_ru)
  where exists (
    select 1
    from (
      values
        ('status_change', 'from'),
        ('status_change', 'to'),
        ('board_move', 'fromStatus'),
        ('board_move', 'toStatus')
    ) as ref (kind, key)
    where ref.kind = p_kind
      and p_metadata -> ref.key ->> 'id' = shown.id
      and p_metadata -> ref.key ->> 'name' = shown.name
  );
$$;

revoke all on function public.notification_column_search_text(text, jsonb) from public;
revoke all on function public.notification_column_search_text(text, jsonb) from anon;
grant execute on function public.notification_column_search_text(text, jsonb) to authenticated;

comment on function public.notification_column_search_text(text, jsonb) is
  'Russian names of the default columns a Notification shows, null when there are none. Same rule and names as the app: DEFAULT_BOARD_COLUMNS and board:columns in the RU locale. notifications.search_vector stores them: a migration that changes this function''s output must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

-- Body of 20260728123735 plus the column names.
create or replace function public.notification_search_document(
  p_task_key text,
  p_task_title text,
  p_kind text,
  p_metadata jsonb,
  p_project_name text
)
returns text
language sql
immutable
parallel safe
security invoker
set search_path = ''
as $$
  select concat_ws(
    ' ',
    coalesce(p_task_key, ''),
    coalesce(p_task_title, ''),
    coalesce(p_kind, ''),
    coalesce(p_metadata::text, ''),
    coalesce(p_project_name, ''),
    public.notification_kind_search_text(p_kind),
    public.notification_column_search_text(p_kind, p_metadata)
  );
$$;

comment on column public.notifications.search_vector is
  'Full-text vector of the Notification''s own search text (notification_search_document without the Project name), filled by notifications_set_search_vector. list_notifications_for_recipient adds the Project name''s vector. A migration that changes notification_search_document, notification_kind_search_text, notification_column_search_text or notification_search_vector must recompute it in the same migration with `update public.notifications set search_vector = null`.';

comment on function public.notifications_set_search_vector() is
  'Fills notifications.search_vector from notification_search_document and notification_search_vector. A migration that changes either of those, notification_kind_search_text, notification_column_search_text, or the columns this trigger reads must recompute the stored vectors in the same migration with `update public.notifications set search_vector = null`.';

-- Recompute the stored vectors: naming search_vector fires the trigger.
update public.notifications
set search_vector = null;
