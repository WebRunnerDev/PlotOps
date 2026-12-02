# Split tasks god-module along glossary seams

`src/features/tasks` held Board, Label, Sprint, and Task in one shallow module. We split into sibling features — `boards`, `labels`, `sprints`, `tasks` — matching CONTEXT.md and ADR-0006/0008. Dependency graph is acyclic: `labels` and `boards` are leaves; `tasks` → boards + labels; `sprints` → boards + tasks. Each module owns its React Query cache and Realtime table subscription (no shared `ProjectBoard` bag, no god `BoardProvider`). Composition lives in the board page / `widgets/kanban-board` (DnD + wiring); features do not import the widget. UI store is split the same way (selection/filters in tasks, sprint scope in sprints). Migration is incremental, leaves first, with temporary re-exports from `@/features/tasks` until callers move — then shims die.

**Rejected:** keep one aggregate cache owned by boards (faster migrate, re-glues modules); big-bang rewrite (longer red); Labels under Board (fights ADR-0006).

## Amendment (#423): layers enforced in ESLint

The graph drifted into one cycle of 8 features (`sprints/model/invalidate-sprint-board` → `@/features/tasks` → `use-board-tasks` → `sprints/model`). Fixed and locked down:

- **Feature layers.** `FEATURE_LAYERS` in `eslint.config.js` orders the features; a feature imports only features on a lower layer (`import-x/no-restricted-paths`). Labels sit above Projects (their settings UI reads Projects), so "leaves" now means "no feature-level dependents below them", not "no imports". `import-x/no-cycle` runs on all of `src`.
- **`entities/task`.** `Task` and its types, `BoardTasksCache`, `taskKeys`, Estimates, and the Task selection / Peek stores live below every feature, so `labels`, `projects`, `git-integration`, `notifications` and `sprints` read them without importing `tasks`.
- **Callbacks instead of back-edges.** `tasks` reaches Sprints through `TaskSprintsPort` (implemented by `sprints`, wired by `app/app-router.tsx`); `teams` refreshes Project caches through `onMembershipChanged` from the Team settings route. Team Role capabilities (`access.ts`) moved to `teams` (ADR 0017); Home and Team Projects pages moved to `projects`.
- **Public API.** Another slice is imported only through `@/features/x` (model, api, lib — no React UI), `@/features/x/ui` (components) or `@/entities/x`; a slice never imports its own entry points. The split keeps pure code from loading another slice's UI: `build-sprint-kpis` went from 318 transitively imported modules to 6. Tests are exempt from the layer and public-API rules.
