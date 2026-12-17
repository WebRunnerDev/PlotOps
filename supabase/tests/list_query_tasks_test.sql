-- TASK-327: list_query_tasks, the List page's one RPC. Every condition field,
-- the archive and Epic defaults, column match by name across Boards, text
-- search with Russian word forms, sort, paging and total count, and who may
-- read. The caller is a Viewer throughout: the List is visible to every Role.
-- STORY-333: text search in Comments when asked, and the snippet that shows
-- why a Comment matched.
-- STORY-342: Assignee "none" stands for no Assignee, as Sprint "backlog"
-- stands for no Sprint.
-- STORY-336: a row found by a Comment names that Comment (id, author, date).
-- TASK-337: a search in Comments hands back the Tasks it found through a
-- Comment, and a next page given them reads no other Comments.
-- STORY-330: conditions and the text joined by OR and grouped in brackets
-- (p_where); the Guest twin's cases are in guest-list.seam.test.ts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(90);

select set_config('test.owner', 'f3270000-0000-0000-0000-000000000001', true);
select set_config('test.viewer', 'f3270000-0000-0000-0000-000000000002', true);
select set_config('test.outsider', 'f3270000-0000-0000-0000-000000000003', true);
select set_config('test.author', 'f3270000-0000-0000-0000-000000000004', true);
select set_config('test.team', 'f3270000-0000-0000-0000-000000000010', true);
select set_config('test.project', 'f3270000-0000-0000-0000-000000000020', true);
select set_config('test.second_board', 'f3270000-0000-0000-0000-000000000030', true);
select set_config('test.sprint', 'f3270000-0000-0000-0000-000000000040', true);
select set_config('test.label', 'f3270000-0000-0000-0000-000000000050', true);
select set_config('test.repository', 'f3270000-0000-0000-0000-000000000060', true);
select set_config('test.field', 'f3270000-0000-0000-0000-000000000070', true);
select set_config('test.epic', 'f3270000-0000-0000-0000-000000000101', true);
select set_config('test.alpha', 'f3270000-0000-0000-0000-000000000102', true);
select set_config('test.beta', 'f3270000-0000-0000-0000-000000000103', true);
select set_config('test.gamma', 'f3270000-0000-0000-0000-000000000104', true);
select set_config('test.delta', 'f3270000-0000-0000-0000-000000000105', true);
select set_config('test.epsilon', 'f3270000-0000-0000-0000-000000000106', true);
select set_config('test.zeta', 'f3270000-0000-0000-0000-000000000107', true);
select set_config('test.eta', 'f3270000-0000-0000-0000-000000000108', true);
-- The Viewer, the caller throughout, is also Alpha's Assignee.
select set_config('test.alpha_assignee', current_setting('test.viewer'), true);

set local role postgres;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  u.id, 'authenticated', 'authenticated', u.email,
  crypt('x', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
from (
  values
    (current_setting('test.owner')::uuid, 'list-owner@test.com'),
    (current_setting('test.viewer')::uuid, 'list-viewer@test.com'),
    (current_setting('test.outsider')::uuid, 'list-outsider@test.com'),
    (current_setting('test.author')::uuid, 'list-author@test.com')
) as u(id, email)
on conflict (id) do nothing;

insert into public.profiles (id, username, first_name, last_name)
values
  (current_setting('test.owner')::uuid, 'list-owner', 'Olga', 'Owner'),
  (current_setting('test.viewer')::uuid, 'list-viewer', 'Viktor', 'Viewer'),
  (current_setting('test.outsider')::uuid, 'list-outsider', null, null),
  (current_setting('test.author')::uuid, 'list-author', 'Anna', 'Author')
-- The auth.users trigger already made each profile: write the names over it.
on conflict (id) do update
  set username = excluded.username,
      first_name = excluded.first_name,
      last_name = excluded.last_name;

insert into public.teams (id, owner_id, name)
values (
  current_setting('test.team')::uuid,
  current_setting('test.owner')::uuid,
  'List Fixture Team'
);

insert into public.team_members (team_id, user_id, role)
values
  (current_setting('test.team')::uuid, current_setting('test.viewer')::uuid, 'viewer'),
  (current_setting('test.team')::uuid, current_setting('test.author')::uuid, 'contributor');

-- The Project trigger gives it a "Main" Board with To Do / In Progress /
-- In Review / Done.
insert into public.projects (id, team_id, name, slug)
values (
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  'List Fixture',
  'list-fixture'
);

select set_config(
  'test.main_board',
  (select b.id::text from public.boards as b where b.project_id = current_setting('test.project')::uuid),
  true
);

-- A second Board whose "in progress" column has another id and another
-- spelling: the column condition must still find its Tasks by name.
insert into public.boards (id, project_id, name, position)
values (
  current_setting('test.second_board')::uuid,
  current_setting('test.project')::uuid,
  'Second',
  1
);

insert into public.board_columns (id, board_id, project_id, name, position, is_done)
values
  ('todo', current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, 'To Do', 0, false),
  ('wip', current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, ' in progress ', 1, false),
  ('shipped', current_setting('test.second_board')::uuid, current_setting('test.project')::uuid, 'Shipped', 2, true);

insert into public.sprints (id, board_id, project_id, name, state)
values (
  current_setting('test.sprint')::uuid,
  current_setting('test.second_board')::uuid,
  current_setting('test.project')::uuid,
  'Sprint 1',
  'draft'
);

insert into public.labels (id, project_id, name, color)
values (
  current_setting('test.label')::uuid,
  current_setting('test.project')::uuid,
  'frontend',
  'blue'
);

-- Applies to Tasks only: a Bug or Story value is hidden, as after a type change.
insert into public.custom_field_definitions (id, project_id, name, position, applies_to)
values (
  current_setting('test.field')::uuid,
  current_setting('test.project')::uuid,
  'Test plan',
  5,
  array['task']::public.task_type[]
);

insert into public.project_repositories (
  id, project_id, team_id, github_repo_id, github_full_name, github_html_url
)
values (
  current_setting('test.repository')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.team')::uuid,
  932701,
  'o/list-fixture',
  'https://github.com/o/list-fixture'
);

insert into public.tasks (
  id, project_id, board_id, title, status, position, author_id, task_type,
  priority, created_at
)
values (
  current_setting('test.epic')::uuid,
  current_setting('test.project')::uuid,
  current_setting('test.main_board')::uuid,
  'Epic checkout', 'todo', 0, current_setting('test.owner')::uuid, 'epic',
  'medium', '2026-10-01T10:00:00Z'
);

-- Alpha: Main / To Do, high, assigned to the Viewer, Label, overdue, 3 points, in the Epic.
-- Beta: Main / In Progress, urgent bug, unassigned, Deadline later, 8 points, Russian Description.
-- Gamma: Main / Done, low story, Deadline passed but Done, written by another Author,
--   a hidden Custom field value.
-- Delta: Second / " in progress ", in the Sprint, blocked by Alpha, merged PR.
-- Epsilon: Subtask of Alpha (its Epic is Alpha's), its Description names Eta's key.
-- Zeta: archived.
-- Eta: Second / To Do, open PR, Custom field value.
insert into public.tasks (
  id, project_id, board_id, title, description, status, position, author_id,
  assignee_id, task_type, priority, deadline, estimate, epic_id, sprint_id,
  created_at, archived_at
)
values
  (
    current_setting('test.alpha')::uuid, current_setting('test.project')::uuid,
    current_setting('test.main_board')::uuid, 'Alpha checkout', null, 'todo', 1,
    current_setting('test.owner')::uuid, current_setting('test.alpha_assignee')::uuid,
    'task', 'high', '2026-12-01', 3, current_setting('test.epic')::uuid, null,
    '2026-11-01T10:00:00Z', null
  ),
  (
    current_setting('test.beta')::uuid, current_setting('test.project')::uuid,
    current_setting('test.main_board')::uuid, 'Beta payments',
    '<p>Платежи проходят через <strong>шлюз</strong> банка</p>', 'in_progress', 2,
    current_setting('test.owner')::uuid, null,
    'bug', 'urgent', '2026-12-20', 8, null, null,
    '2026-11-05T10:00:00Z', null
  ),
  (
    current_setting('test.gamma')::uuid, current_setting('test.project')::uuid,
    current_setting('test.main_board')::uuid, 'Gamma release notes', null, 'done', 3,
    current_setting('test.author')::uuid, null,
    'story', 'low', '2026-11-01', null, null, null,
    '2026-11-10T10:00:00Z', null
  ),
  (
    current_setting('test.delta')::uuid, current_setting('test.project')::uuid,
    current_setting('test.second_board')::uuid, 'Delta second board', null, 'wip', 0,
    current_setting('test.owner')::uuid, null,
    'task', 'medium', null, null, null, current_setting('test.sprint')::uuid,
    '2026-11-15T10:00:00Z', null
  ),
  (
    current_setting('test.zeta')::uuid, current_setting('test.project')::uuid,
    current_setting('test.main_board')::uuid, 'Zeta archived', null, 'todo', 5,
    current_setting('test.owner')::uuid, null,
    'task', 'medium', null, null, null, null,
    '2026-11-22T10:00:00Z', '2026-11-23T10:00:00Z'
  ),
  (
    current_setting('test.eta')::uuid, current_setting('test.project')::uuid,
    current_setting('test.second_board')::uuid, 'Eta open review', null, 'todo', 1,
    current_setting('test.owner')::uuid, null,
    'task', 'medium', null, null, null, null,
    '2026-11-25T10:00:00Z', null
  );

insert into public.tasks (
  id, project_id, board_id, title, description, status, position, author_id,
  task_type, priority, parent_id, created_at
)
values (
  current_setting('test.epsilon')::uuid, current_setting('test.project')::uuid,
  current_setting('test.main_board')::uuid, 'Epsilon subtask',
  (select '<p>Follows ' || t.task_key || '</p>' from public.tasks as t where t.id = current_setting('test.eta')::uuid),
  'todo', 4,
  current_setting('test.owner')::uuid, 'task', 'medium',
  current_setting('test.alpha')::uuid, '2026-11-20T10:00:00Z'
);

insert into public.task_labels (task_id, label_id)
values (current_setting('test.alpha')::uuid, current_setting('test.label')::uuid);

insert into public.task_links (project_id, source_task_id, target_task_id, kind)
values (
  current_setting('test.project')::uuid,
  current_setting('test.alpha')::uuid,
  current_setting('test.delta')::uuid,
  'blocks'
);

insert into public.task_git_links (project_id, repository_id, task_id, branch_name, pr_number, pr_state, pr_url)
values
  (
    current_setting('test.project')::uuid, current_setting('test.repository')::uuid,
    current_setting('test.delta')::uuid, 'feat/delta', 11, 'merged',
    'https://github.com/o/list-fixture/pull/11'
  ),
  (
    current_setting('test.project')::uuid, current_setting('test.repository')::uuid,
    current_setting('test.eta')::uuid, 'feat/eta', 12, 'open',
    'https://github.com/o/list-fixture/pull/12'
  );

insert into public.task_custom_field_values (task_id, field_id, value)
values
  (current_setting('test.eta')::uuid, current_setting('test.field')::uuid, 'Click the red button'),
  (current_setting('test.gamma')::uuid, current_setting('test.field')::uuid, 'Red herring');

-- Comments. Gamma: a root Comment with entities. Delta: an older root and a
-- newer reply, both naming the invoice. Alpha: a Comment naming Eta's key.
-- Beta: a long Comment, cut around its hit, whose author was deleted.
insert into public.task_comments (id, task_id, project_id, author_id, parent_id, body, created_at)
values
  (
    'f3270000-0000-0000-0000-000000000201', current_setting('test.gamma')::uuid,
    current_setting('test.project')::uuid, current_setting('test.owner')::uuid, null,
    '<p>Релиз ждёт &amp; подписи <strong>юриста</strong></p>', '2026-11-11T10:00:00Z'
  ),
  (
    'f3270000-0000-0000-0000-000000000202', current_setting('test.delta')::uuid,
    current_setting('test.project')::uuid, current_setting('test.owner')::uuid, null,
    '<p>First invoice draft</p>', '2026-11-16T10:00:00Z'
  ),
  (
    'f3270000-0000-0000-0000-000000000204', current_setting('test.beta')::uuid,
    current_setting('test.project')::uuid, null, null,
    '<p>' || repeat('lorem ', 20) || 'ledger ' || repeat('ipsum ', 40) || '</p>', '2026-11-06T10:00:00Z'
  );

insert into public.task_comments (id, task_id, project_id, author_id, parent_id, body, created_at)
values
  (
    'f3270000-0000-0000-0000-000000000203', current_setting('test.delta')::uuid,
    current_setting('test.project')::uuid, current_setting('test.owner')::uuid,
    'f3270000-0000-0000-0000-000000000202',
    '<p>The invoice is paid</p>', '2026-11-17T10:00:00Z'
  ),
  (
    'f3270000-0000-0000-0000-000000000205', current_setting('test.alpha')::uuid,
    current_setting('test.project')::uuid, current_setting('test.owner')::uuid, null,
    (select '<p>Blocked on ' || t.task_key || '</p>' from public.tasks as t where t.id = current_setting('test.eta')::uuid),
    '2026-11-02T10:00:00Z'
  );

-- Eta's key, searched in Comments, finds Alpha through its Comment and
-- Epsilon and Eta by their own text.
select set_config(
  'test.eta_key',
  (select t.task_key from public.tasks as t where t.id = current_setting('test.eta')::uuid),
  true
);
select set_config('test.found_by_comment', current_setting('test.alpha'), true);

-- Alpha was edited on 5 December: its Activity, not its creation, is "updated".
insert into public.activity_log (project_id, task_id, action, metadata, created_at)
values (
  current_setting('test.project')::uuid,
  current_setting('test.alpha')::uuid,
  'task_updated',
  '{"changes": []}'::jsonb,
  '2026-12-05T09:00:00Z'
);

create or replace function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid::text, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

-- Titles of the Tasks the List finds for these conditions (and text), A→Z.
create or replace function pg_temp.titles_found(
  p_conditions jsonb,
  p_text text default null,
  p_search_comments boolean default false
)
returns text[]
language sql
as $$
  select coalesce(array_agg(r.title order by r.title), '{}'::text[])
  from public.list_query_tasks(
    current_setting('test.project')::uuid,
    p_conditions,
    p_text,
    'title',
    false,
    '2026-12-10'::date,
    200,
    0,
    p_search_comments
  ) as r;
$$;

-- "Title: snippet" of each Task a text search finds (Comments too when
-- asked), A→Z; "Title: -" for a row without a snippet.
create or replace function pg_temp.snippets_found(
  p_text text,
  p_search_comments boolean
)
returns text[]
language sql
as $$
  select coalesce(
    array_agg(r.title || ': ' || coalesce(r.comment_snippet, '-') order by r.title),
    '{}'::text[]
  )
  from public.list_query_tasks(
    current_setting('test.project')::uuid,
    '[]'::jsonb,
    p_text,
    'title',
    false,
    '2026-12-10'::date,
    200,
    0,
    p_search_comments
  ) as r;
$$;

-- Titles in the order the List returns them for this sort.
create or replace function pg_temp.titles_sorted(
  p_sort text,
  p_descending boolean
)
returns text[]
language sql
as $$
  select coalesce(array_agg(r.title), '{}'::text[])
  from public.list_query_tasks(
    current_setting('test.project')::uuid,
    '[]'::jsonb,
    null,
    p_sort,
    p_descending,
    '2026-12-10'::date,
    200,
    0
  ) as r;
$$;

-- Titles found for conditions in a grouping (and a text), A→Z.
create or replace function pg_temp.titles_where(
  p_conditions jsonb,
  p_where jsonb,
  p_text text default null,
  p_search_comments boolean default false
)
returns text[]
language sql
as $$
  select coalesce(array_agg(r.title order by r.title), '{}'::text[])
  from public.list_query_tasks(
    current_setting('test.project')::uuid,
    p_conditions,
    p_text,
    'title',
    false,
    '2026-12-10'::date,
    200,
    0,
    p_search_comments,
    null,
    p_where
  ) as r;
$$;

select pg_temp.as_user(current_setting('test.viewer')::uuid);

-- ---------------------------------------------------------------------------
-- Defaults: archived Tasks and Epics stay out
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[]'),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'a Viewer with no conditions gets every Task but the archived one and the Epic'
);

select is(
  pg_temp.titles_found('[{"field": "archived", "op": "include"}]'),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes', 'Zeta archived'],
  'the include-archive condition adds archived Tasks'
);

select is(
  pg_temp.titles_found('[{"field": "type", "op": "is", "values": ["epic"]}]'),
  array['Epic checkout'],
  'Task type = Epic finds the Epic'
);

select is(
  pg_temp.titles_found('[{"field": "type", "op": "isNot", "values": ["bug"]}]'),
  array['Alpha checkout', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Task type is not Bug leaves out Bugs and still no Epic'
);

-- ---------------------------------------------------------------------------
-- Board, column, Done
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found(format('[{"field": "board", "op": "is", "values": ["%s"]}]', current_setting('test.second_board'))::jsonb),
  array['Delta second board', 'Eta open review'],
  'Board is Second finds only that Board''s Tasks'
);

select is(
  pg_temp.titles_found('[{"field": "column", "op": "is", "values": ["In Progress"]}]'),
  array['Beta payments', 'Delta second board'],
  'column In Progress finds the column of that name on every Board, whatever its id and spelling'
);

select is(
  pg_temp.titles_found(format(
    '[{"field": "board", "op": "is", "values": ["%s"]}, {"field": "column", "op": "is", "values": ["in progress"]}]',
    current_setting('test.second_board')
  )::jsonb),
  array['Delta second board'],
  'Board and column together find one Board''s column'
);

select is(
  pg_temp.titles_found('[{"field": "column", "op": "isNot", "values": ["To Do"]}]'),
  array['Beta payments', 'Delta second board', 'Gamma release notes'],
  'column is not To Do leaves out every To Do column'
);

select is(
  pg_temp.titles_found('[{"field": "done", "op": "isNot"}]'),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review'],
  'not Done leaves out the Task in its Board''s Done column'
);

select is(
  pg_temp.titles_found('[{"field": "done", "op": "is"}]'),
  array['Gamma release notes'],
  'Done finds the Task in its Board''s Done column'
);

-- ---------------------------------------------------------------------------
-- Priority, people, Labels
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[{"field": "priority", "op": "is", "values": ["high", "urgent"]}]'),
  array['Alpha checkout', 'Beta payments'],
  'Priority high, urgent finds Tasks with either'
);

select is(
  pg_temp.titles_found(format('[{"field": "assignee", "op": "is", "values": ["%s"]}]', current_setting('test.alpha_assignee'))::jsonb),
  array['Alpha checkout'],
  'Assignee is a person finds that person''s Tasks'
);

select is(
  pg_temp.titles_found('[{"field": "assignee", "op": "isEmpty"}]'),
  array['Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Assignee is empty finds unassigned Tasks'
);

select is(
  pg_temp.titles_found('[{"field": "assignee", "op": "is", "values": ["none"]}]'),
  array['Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Assignee is no one finds unassigned Tasks'
);

select is(
  pg_temp.titles_found(format('[{"field": "assignee", "op": "is", "values": ["%s", "none"]}]', current_setting('test.alpha_assignee'))::jsonb),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Assignee is a person or no one finds that person''s Tasks and unassigned ones'
);

select is(
  pg_temp.titles_found('[{"field": "assignee", "op": "isNot", "values": ["none"]}]'),
  array['Alpha checkout'],
  'Assignee is not no one finds assigned Tasks'
);

select is(
  pg_temp.titles_found(format('[{"field": "author", "op": "is", "values": ["%s"]}]', current_setting('test.author'))::jsonb),
  array['Gamma release notes'],
  'Author is a person finds the Tasks that person wrote'
);

select is(
  pg_temp.titles_found(format('[{"field": "author", "op": "isNot", "values": ["%s"]}]', current_setting('test.owner'))::jsonb),
  array['Gamma release notes'],
  'Author is not the Owner leaves out the Owner''s Tasks'
);

select is(
  pg_temp.titles_found(format('[{"field": "label", "op": "is", "values": ["%s"]}]', current_setting('test.label'))::jsonb),
  array['Alpha checkout'],
  'Label is frontend finds the labelled Task'
);

select is(
  pg_temp.titles_found('[{"field": "label", "op": "isEmpty"}]'),
  array['Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Label is empty finds Tasks without Labels'
);

-- ---------------------------------------------------------------------------
-- Epic, Sprint, Parent Task
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found(format('[{"field": "epic", "op": "is", "values": ["%s"]}]', current_setting('test.epic'))::jsonb),
  array['Alpha checkout', 'Epsilon subtask'],
  'Epic is Checkout finds its Task and that Task''s Subtask'
);

select is(
  pg_temp.titles_found(format('[{"field": "sprint", "op": "is", "values": ["%s"]}]', current_setting('test.sprint'))::jsonb),
  array['Delta second board'],
  'Sprint is Sprint 1 finds its member'
);

select is(
  pg_temp.titles_found('[{"field": "sprint", "op": "is", "values": ["backlog"]}]'),
  array['Alpha checkout', 'Beta payments', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'Sprint is Backlog finds Tasks in no Sprint'
);

select is(
  pg_temp.titles_found('[{"field": "parent", "op": "isEmpty"}]'),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Eta open review', 'Gamma release notes'],
  'only root Tasks leaves out Subtasks'
);

select is(
  pg_temp.titles_found(format('[{"field": "parent", "op": "is", "values": ["%s"]}]', current_setting('test.alpha'))::jsonb),
  array['Epsilon subtask'],
  'Parent Task is Alpha finds its Subtask'
);

-- ---------------------------------------------------------------------------
-- Dates and Estimate
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[{"field": "deadline", "op": "overdue"}]'),
  array['Alpha checkout'],
  'overdue finds a Deadline before today, not a Done Task with one'
);

select is(
  pg_temp.titles_found('[{"field": "deadline", "op": "between", "from": "2026-12-15", "to": "2026-12-31"}]'),
  array['Beta payments'],
  'Deadline between two days finds the Task due inside them'
);

select is(
  pg_temp.titles_found('[{"field": "deadline", "op": "isEmpty"}]'),
  array['Delta second board', 'Epsilon subtask', 'Eta open review'],
  'Deadline is empty finds Tasks without one'
);

select is(
  pg_temp.titles_found('[{"field": "created", "op": "between", "from": "2026-11-04T00:00:00Z", "to": "2026-11-11T00:00:00Z"}]'),
  array['Beta payments', 'Gamma release notes'],
  'created between two instants finds Tasks created inside them'
);

select is(
  pg_temp.titles_found('[{"field": "updated", "op": "between", "from": "2026-12-01T00:00:00Z"}]'),
  array['Alpha checkout'],
  'updated since a day counts the last Activity, not only creation'
);

select is(
  pg_temp.titles_found('[{"field": "estimate", "op": "between", "from": "5", "to": "13"}]'),
  array['Beta payments'],
  'Estimate between 5 and 13 finds the 8-point Task'
);

select is(
  pg_temp.titles_found('[{"field": "estimate", "op": "isNotEmpty"}]'),
  array['Alpha checkout', 'Beta payments'],
  'Estimate is not empty finds estimated Tasks'
);

-- ---------------------------------------------------------------------------
-- Blockers, PRs, Custom fields
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[{"field": "blocked", "op": "is"}]'),
  array['Delta second board'],
  'blocked by an open Task finds the blocked Task'
);

select is(
  pg_temp.titles_found('[{"field": "hasPr", "op": "is"}]'),
  array['Delta second board', 'Eta open review'],
  'has a PR finds Tasks with any PR'
);

select is(
  pg_temp.titles_found('[{"field": "prMerged", "op": "is"}]'),
  array['Delta second board'],
  'PR merged finds the Task whose PR is merged, not the open one'
);

select is(
  pg_temp.titles_found(format('[{"field": "custom", "op": "contains", "field_id": "%s", "text": "RED"}]', current_setting('test.field'))::jsonb),
  array['Eta open review'],
  'a Custom field containing a word finds it in any case, not in a value hidden by the Task''s type'
);

select is(
  pg_temp.titles_found(jsonb_build_array(jsonb_build_object(
    'field', 'custom', 'op', 'contains', 'field_id', current_setting('test.field'), 'text', E'\tred'
  ))),
  '{}'::text[],
  'a Custom field "contains" keeps a tab around its text: btrim cuts only spaces'
);

select is(
  pg_temp.titles_found(format('[{"field": "custom", "op": "isEmpty", "field_id": "%s"}]', current_setting('test.field'))::jsonb),
  array['Alpha checkout', 'Delta second board', 'Epsilon subtask'],
  'a Custom field is empty finds Tasks of its types without a value'
);

select is(
  pg_temp.titles_found(format('[{"field": "custom", "op": "isNotEmpty", "field_id": "%s"}]', current_setting('test.field'))::jsonb),
  array['Eta open review'],
  'a Custom field is not empty finds Tasks of its types with a value, not a hidden one'
);

-- ---------------------------------------------------------------------------
-- Text
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[]', 'шлюзы'),
  array['Beta payments'],
  'text finds another Russian word form in the Description'
);

select is(
  pg_temp.titles_found('[]', 'платежами'),
  array['Beta payments'],
  'text finds a Russian word form that is no substring of the Description'
);

select is(
  pg_temp.titles_found('[]', (select t.task_key from public.tasks as t where t.id = current_setting('test.eta')::uuid)),
  array['Epsilon subtask', 'Eta open review'],
  'text shaped like a key finds that Task and Tasks whose title or Description contain it, nothing fuzzy'
);

select is(
  pg_temp.titles_found('[{"field": "done", "op": "isNot"}]', 'gamma'),
  '{}'::text[],
  'text and conditions are joined by AND'
);

-- ---------------------------------------------------------------------------
-- Text in Comments
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_found('[]', 'юриста'),
  '{}'::text[],
  'text alone does not look in Comments'
);

select is(
  pg_temp.snippets_found('юриста', true),
  array['Gamma release notes: Релиз ждёт & подписи юриста'],
  'text in Comments shows the matching Comment as plain text'
);

select is(
  public.list_comment_plain_text('<p>Tom &amp; Jerry</p>'),
  'Tom & Jerry',
  'a Comment''s &amp; reads as &'
);

select is(
  public.list_comment_plain_text('<p>a &lt; b</p>'),
  'a < b',
  'a Comment''s &lt; reads as <'
);

select is(
  public.list_comment_plain_text('<p>a &gt; b</p>'),
  'a > b',
  'a Comment''s &gt; reads as >'
);

select is(
  public.list_comment_plain_text('<p>say &quot;hi&quot;</p>'),
  'say "hi"',
  'a Comment''s &quot; reads as a double quote'
);

select is(
  public.list_comment_plain_text('<p>it&#39;s</p>'),
  'it''s',
  'a Comment''s &#39; reads as an apostrophe'
);

select is(
  public.list_comment_plain_text('<p>a&nbsp;b</p>'),
  'a b',
  'a Comment''s &nbsp; reads as a space'
);

select is(
  pg_temp.titles_found('[]', 'юристу', true),
  array['Gamma release notes'],
  'text in Comments finds another Russian word form'
);

select is(
  pg_temp.snippets_found('invoice', true),
  array['Delta second board: The invoice is paid'],
  'text in Comments searches replies and shows the newest matching Comment'
);

select results_eq(
  $$select r.comment_id, r.comment_author_name, r.comment_created_at
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, 'invoice', 'title', false,
      '2026-12-10'::date, 200, 0, true
    ) as r$$,
  $$values (
    'f3270000-0000-0000-0000-000000000203'::uuid,
    'Olga Owner'::text,
    '2026-11-17T10:00:00Z'::timestamptz
  )$$,
  'a row found by a Comment names that Comment: its id, its author and when it was written'
);

select results_eq(
  $$select r.comment_id, r.comment_author_name
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, 'ledger', 'title', false,
      '2026-12-10'::date, 200, 0, true
    ) as r$$,
  $$values ('f3270000-0000-0000-0000-000000000204'::uuid, null::text)$$,
  'a row found by the Comment of a deleted author names the Comment and no author'
);

select is(
  pg_temp.snippets_found('ledger', true),
  array['Beta payments: …lorem lorem lorem lorem lorem lorem ledger ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum ipsum…'],
  'a long Comment shows a window around the hit, cut at words, with … where text was cut'
);

select is(
  pg_temp.titles_found('[]', (select t.task_key from public.tasks as t where t.id = current_setting('test.eta')::uuid), true),
  array['Alpha checkout', 'Epsilon subtask', 'Eta open review'],
  'text shaped like a key, in Comments too, adds the Task whose Comment contains it'
);

select is(
  pg_temp.snippets_found('gamma', true),
  array['Gamma release notes: -'],
  'a Task found by its title alone has no snippet'
);

select is(
  pg_temp.titles_found('[{"field": "done", "op": "isNot"}]', 'юриста', true),
  '{}'::text[],
  'text in Comments and conditions are joined by AND'
);

select is(
  pg_temp.titles_found('[]', null, true),
  array['Alpha checkout', 'Beta payments', 'Delta second board', 'Epsilon subtask', 'Eta open review', 'Gamma release notes'],
  'searching Comments with no text filters nothing'
);

-- ---------------------------------------------------------------------------
-- Next pages of a search in Comments
-- ---------------------------------------------------------------------------

select results_eq(
  $$select r.title, r.comment_task_ids
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, current_setting('test.eta_key'),
      'title', false, '2026-12-10'::date, 200, 0, true
    ) as r$$,
  $$values
    ('Alpha checkout'::text, array[current_setting('test.found_by_comment')::uuid]),
    ('Epsilon subtask'::text, null::uuid[]),
    ('Eta open review'::text, null::uuid[])$$,
  'a search in Comments hands back, on the page''s first row only, the Tasks it found through a Comment'
);

select results_eq(
  $$select r.title, r.total_count, r.comment_id, r.comment_task_ids
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, current_setting('test.eta_key'),
      'title', false, '2026-12-10'::date, 1, 0, true,
      array[current_setting('test.found_by_comment')::uuid]
    ) as r$$,
  $$values (
    'Alpha checkout'::text,
    3::bigint,
    'f3270000-0000-0000-0000-000000000205'::uuid,
    null::uuid[]
  )$$,
  'a next page given the Tasks found through a Comment returns those Tasks with their Comment and the full total'
);

select is(
  (
    select coalesce(array_agg(r.title order by r.title), '{}'::text[])
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, 'юриста',
      'title', false, '2026-12-10'::date, 200, 0, true,
      '{}'::uuid[]
    ) as r
  ),
  '{}'::text[],
  'a next page given no Task found through a Comment reads no Comment to find one'
);

select is(
  (
    select coalesce(array_agg(r.title order by r.title), '{}'::text[])
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, 'юриста',
      'title', false, '2026-12-10'::date, 200, 0, false,
      array[current_setting('test.gamma')::uuid]
    ) as r
  ),
  '{}'::text[],
  'Tasks found through a Comment are ignored when Comments are not searched'
);

-- ---------------------------------------------------------------------------
-- Sort, paging, total
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_sorted('created', true),
  array['Eta open review', 'Epsilon subtask', 'Delta second board', 'Gamma release notes', 'Beta payments', 'Alpha checkout'],
  'created, newest first'
);

select is(
  (pg_temp.titles_sorted('priority', true))[1:2],
  array['Beta payments', 'Alpha checkout'],
  'Priority descending puts urgent, then high, first'
);

select is(
  (pg_temp.titles_sorted('updated', true))[1],
  'Alpha checkout',
  'updated, newest first, puts the Task edited last first'
);

select is(
  (pg_temp.titles_sorted('labels', false))[1],
  'Alpha checkout',
  'Labels, A to Z, puts the labelled Task before the unlabelled ones'
);

select results_eq(
  $$select r.title, r.total_count
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, null, 'created', true,
      '2026-12-10'::date, 2, 2
    ) as r$$,
  $$values ('Delta second board'::text, 6::bigint), ('Gamma release notes'::text, 6::bigint)$$,
  'a page returns its rows with the total of every match'
);

-- ---------------------------------------------------------------------------
-- STORY-330: OR and brackets (p_where)
-- ---------------------------------------------------------------------------

select is(
  pg_temp.titles_where(
    jsonb_build_array(
      jsonb_build_object('field', 'priority', 'op', 'is', 'values', jsonb_build_array('urgent')),
      jsonb_build_object('field', 'assignee', 'op', 'is', 'values', jsonb_build_array(current_setting('test.viewer')))
    ),
    '{"join": "or", "items": [0, 1]}'
  ),
  array['Alpha checkout', 'Beta payments'],
  'an OR finds the Tasks that meet either condition'
);

select is(
  pg_temp.titles_where(
    '[{"field": "type", "op": "is", "values": ["bug"]}, {"field": "type", "op": "is", "values": ["story"]}, {"field": "done", "op": "isNot"}]',
    '{"join": "and", "items": [{"join": "or", "items": [0, 1]}, 2]}'
  ),
  array['Beta payments'],
  'a bracketed OR is joined with the rest by AND'
);

select is(
  pg_temp.titles_where(
    jsonb_build_array(
      jsonb_build_object('field', 'label', 'op', 'is', 'values', jsonb_build_array(current_setting('test.label')))
    ),
    '{"join": "or", "items": ["text", 0]}',
    'шлюз'
  ),
  array['Alpha checkout', 'Beta payments'],
  'the text inside an OR finds Tasks the condition does not'
);

select is(
  pg_temp.titles_where(
    '[{"field": "priority", "op": "is", "values": ["urgent"]}]',
    '{"join": "or", "items": ["text", 0]}',
    'юриста',
    true
  ),
  array['Beta payments', 'Gamma release notes'],
  'a Comment holding the text inside an OR finds its Task when Comments are searched'
);

select is(
  pg_temp.titles_where(
    jsonb_build_array(
      jsonb_build_object('field', 'priority', 'op', 'is', 'values', jsonb_build_array('urgent')),
      jsonb_build_object('field', 'assignee', 'op', 'is', 'values', jsonb_build_array(current_setting('test.viewer')))
    ),
    '{"join": "or", "items": [0, 1]}',
    'Alpha'
  ),
  array['Alpha checkout'],
  'a text the grouping leaves out is joined with it by AND'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}, {"field": "blocked", "op": "is"}]', '{"join": "or", "items": [0, 0, 1]}')$$,
  '22023',
  'List where must name each condition once',
  'a grouping that names a condition twice is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}]', '{"join": "or", "items": [0, 1]}')$$,
  '22023',
  null,
  'a grouping that names a condition the query does not hold is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}, {"field": "blocked", "op": "is"}]', '{"join": "or", "items": [0, "text"]}', 'alpha')$$,
  '22023',
  null,
  'a grouping that leaves a condition out is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}, {"field": "blocked", "op": "is"}]', '{"join": "xor", "items": [0, 1]}')$$,
  '22023',
  null,
  'a grouping joined by something other than AND or OR is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}, {"field": "blocked", "op": "is"}]', '{"join": "or", "items": [0, {"join": "and", "items": [1]}]}')$$,
  '22023',
  null,
  'a group of one item is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}, {"field": "blocked", "op": "is"}]', '{"join": "or", "items": [0, "1"]}')$$,
  '22023',
  null,
  'a grouping item that is no index, text or group is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}]', '{"join": "or", "items": ["text", 0, "text"]}', 'alpha')$$,
  '22023',
  null,
  'a grouping that names the text twice is refused'
);

select throws_ok(
  $$select pg_temp.titles_where('[{"field": "done", "op": "isNot"}]', '{"join": "or", "items": ["text", 0]}')$$,
  '22023',
  null,
  'a grouping that names the text when there is none is refused'
);

-- ---------------------------------------------------------------------------
-- Refusals and access
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select pg_temp.titles_found('[{"field": "mood", "op": "is", "values": ["happy"]}]')$$,
  '22023',
  null,
  'an unknown condition is refused'
);

select throws_ok(
  $$select pg_temp.titles_found('[{"field": "deadline", "op": "between", "from": "tomorrow"}]')$$,
  '22023',
  null,
  'a date bound that is not YYYY-MM-DD is refused'
);

select throws_ok(
  $$select pg_temp.titles_sorted('mood', true)$$,
  '22023',
  null,
  'an unknown sort is refused'
);

select pg_temp.as_user(current_setting('test.outsider')::uuid);

select is(
  pg_temp.titles_found('[{"field": "archived", "op": "include"}]'),
  '{}'::text[],
  'a user outside the Team gets no Tasks'
);

select is(
  pg_temp.titles_found('[]', 'юриста', true),
  '{}'::text[],
  'a user outside the Team finds no Task by a Comment'
);

select is(
  (
    select coalesce(array_agg(r.title order by r.title), '{}'::text[])
    from public.list_query_tasks(
      current_setting('test.project')::uuid, '[]'::jsonb, 'юриста',
      'title', false, '2026-12-10'::date, 200, 0, true,
      array[current_setting('test.gamma')::uuid]
    ) as r
  ),
  '{}'::text[],
  'a user outside the Team who names a Task as found through a Comment still gets nothing'
);

reset role;

select ok(
  not has_function_privilege(
    'anon',
    'public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb)',
    'execute'
  ),
  'anon cannot call list_query_tasks'
);

select ok(
  not (
    select p.prosecdef
    from pg_proc as p
    where p.oid = 'public.list_query_tasks(uuid, jsonb, text, text, boolean, date, integer, integer, boolean, uuid[], jsonb)'::regprocedure
  ),
  'list_query_tasks runs as the caller, so the caller''s RLS decides which Comments it reads'
);

select * from finish();
rollback;
