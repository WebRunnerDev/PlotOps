-- TASK-228: tasks.priority and labels.color were free text; only the app and
-- the MCP worker limited them, so a direct PostgREST write could store anything.
--
-- The values mirror TASK_PRIORITIES (src/entities/task/model/constants.ts) and
-- LABEL_COLORS (src/features/labels/model/constants.ts); the MCP worker keeps
-- the same lists in workers/mcp/src. A new value goes here and there.
-- A Task may have no Priority (null). Production held no other value on
-- 2026-12-28, so adding the constraints rewrites nothing.

alter table public.tasks
  add constraint tasks_priority_known
  check (priority is null or priority in ('low', 'medium', 'high', 'urgent'));

alter table public.labels
  add constraint labels_color_known
  check (color in ('red', 'orange', 'amber', 'green', 'cyan', 'blue', 'purple', 'pink', 'gray'));
