# Split tasks god-module along glossary seams

`src/features/tasks` held Board, Label, Sprint, and Task in one shallow module. We split into sibling features — `boards`, `labels`, `sprints`, `tasks` — matching CONTEXT.md and ADR-0006/0008. Dependency graph is acyclic: `labels` and `boards` are leaves; `tasks` → boards + labels; `sprints` → boards + tasks. Each module owns its React Query cache and Realtime table subscription (no shared `ProjectBoard` bag, no god `BoardProvider`). Composition lives in the board page / `widgets/kanban-board` (DnD + wiring); features do not import the widget. UI store is split the same way (selection/filters in tasks, sprint scope in sprints). Migration is incremental, leaves first, with temporary re-exports from `@/features/tasks` until callers move — then shims die.

**Rejected:** keep one aggregate cache owned by boards (faster migrate, re-glues modules); big-bang rewrite (longer red); Labels under Board (fights ADR-0006).

## Amendment (#423): layers enforced in ESLint

The graph drifted into one cycle of 8 features (`sprints/model/invalidate-sprint-board` → `@/features/tasks` → `use-board-tasks` → `sprints/model`). Fixed and locked down:

- **Feature layers.** `FEATURE_LAYERS` in `eslint.config.js` orders the features; a feature imports only features on a lower layer (`import-x/no-restricted-paths`). Labels sit above Projects (their settings UI reads Projects), so "leaves" now means "no feature-level dependents below them", not "no imports". `import-x/no-cycle` runs on all of `src`.
- **`entities/task`.** `Task` and its types, `BoardTasksCache`, `taskKeys`, Estimates, and the Task selection / Peek stores live below every feature, so `labels`, `projects`, `git-integration`, `notifications` and `sprints` read them without importing `tasks`.
- **Callbacks instead of back-edges.** `tasks` reaches Sprints through `TaskSprintsPort` (implemented by `sprints`, wired by `app/app-router.tsx`); `teams` refreshes Project caches through `onMembershipChanged` from the Team settings route. Team Role capabilities (`access.ts`) moved to `teams` (ADR 0017); Home and Team Projects pages moved to `projects`.
- **Public API.** Another slice is imported only through `@/features/x` (model, api, lib — no React UI), `@/features/x/ui` (components) or `@/entities/x`; a slice never imports its own entry points. The split keeps pure code from loading another slice's UI: `build-sprint-kpis` went from 318 transitively imported modules to 6. Tests are exempt from the layer and public-API rules.

## Amendment (TASK-204): reading a Board and writing Tasks are separate hooks

`useBoardTasks` had grown into one hook that loaded the Board, held its Realtime channel and returned every write, so a form that only creates a Task subscribed to all of it.

- **`useBoardTasks` only reads:** the Board's Tasks and the Project's Realtime channel (`useTasksRealtime`, one channel per Project however many mounts). Columns and Labels still come from their own features.
- **Each write is its own hook:** `useCreateTask`, `useUpdateTask`, `useMoveTasks`, `useMoveTaskToBoard`, `useArchiveTasks`, `useDeleteTasks`, `useSubtaskMutations`, `useTaskLinkMutations`. None of them loads a Board or subscribes; they edit the caches and ask `tasks-realtime-channel` for the refresh, which merges it with the Realtime echo when a channel is live.
- **A page that needs live Tasks mounts `useBoardTasks` itself.** The command palette does so without reading it: on a Project page without a Board it is the only mount.

## Amendment (TASK-202): Board, Project, Team and User entities

`entities/{board,project,team,user}` join `entities/task` and `entities/board-column`. What describes the thing itself, with no request, hook, storage or UI, lives in the entity; what a user does with it stays in the feature.

- **`entities/board`**: `BoardColumn`, `ProjectBoardRecord` and their parts, `boardKeys`, the default columns.
- **`entities/project`**: `Project`, `ProjectRepository`, `projectKeys`, the Project and Repository caps.
- **`entities/team`**: `TeamRow`, Roles and their capabilities (`access.ts`, before in `features/teams`), `teamKeys`, the Team caps.
- **`entities/user`**: a person's display name, initials, avatar and GitHub login.
- **Entity to entity.** An entity may import another through its index (`board` reads `task` and `board-column`); `import-x/no-cycle` keeps that acyclic.
- **No shims.** The features no longer re-export these: import them from the entity. Form inputs and patches (`CreateBoardInput`, `UpdateBoardPatch`, `CreateProjectInput`), API rows only one feature reads, and invite lifetimes stay in their feature.
