# PlotOps — Product & Technical Specification

> Git-native project tracker (Linear/Jira-style) with GitHub integration.
> Source of truth: this file + [Notion page](https://app.notion.com/p/39773411f401806b85b3d072b7bff6d9).

## At a glance

**PlotOps** (in development, open pet project) — a Jira/Linear-style task tracker built around GitHub.

|                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Shipped**     | Auth (GitHub + Google OAuth + email); local Guest Mode (“Try demo” → client sandbox, ADR 0018 — no shared remote demo); Team → Project with roles and invites; multi-board + branch mapping; Kanban (filters, comments, soft-archive, activity feed, rich text + media); board-scoped sprints and backlog; notifications (Jira-like Watch + Mentions, ADRs 0027–0029) and `@` mentions; command palette; CI/CD dashboard on GitHub Actions; PR-merge → Task column sync via `github-webhook` (per-Board merge target, ADR 0033); branch/PR link and in-app code diff; in-app Open PR + Merge + Close + Reopen + Approve + Request review (ADR 0022); PR checks rollup in task drawer (ADR 0025). |
| **In progress** | Deeper Git integration (commits/PR/diff polish).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Deferred**    | Palette/invite expansions and other parked items — see [Deferred / later](#deferred--later).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Stack**       | Vite + React 19 + TypeScript; TanStack Router + TanStack Query; Zustand (UI); Tailwind CSS 4 + shadcn/ui + lucide-react; i18next; TipTap; dnd-kit; Motion. Backend — Supabase (PostgreSQL, Auth, RLS, Realtime, Storage, Edge Functions) + GitHub API / Actions / App webhooks.                                                                                                                                                                                                                                                                                                                                                                                                                  |

Portfolio copy (RU) may mirror this section; keep it aligned with **Progress** below when features land or move to Deferred.

## Progress

> **Maintainers:** update this section when a roadmap item or stage is done. Agents: update after completing a feature in the same change set.

| Area                                                          | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project scaffold (Vite, FSD, ESLint)                          | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Routing (TanStack Router)                                     | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| i18n (i18next)                                                | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Auth (Supabase, GitHub + Google OAuth + email signup/confirm) | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Guest mode                                                    | ✅ Done (local Guest Session, ADR 0018 / #161–#168; “Try demo” → `sessionStorage` sandbox + providers; remote shared demo login retired)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Database schema + RLS (`projects`)                            | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| GitHub project import (home page)                             | ✅ Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Kanban board                                                  | ✅ Done (custom columns, labels/priority/deadline; board filters; comments + one-level replies; soft-archive + board archive dialog; header **+ New Task** CTA → first-column create #173; Make skin pass on board/cards/drawer — ADR 0007; DnD polish deferred; Subtask visibility toggle + Parent progress badge #199; Task Link `blocks` + Done-gate #201)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Task rich text + media (Storage)                              | ✅ Done (TipTap description editor; image upload via drag/paste/slash → private `task-media` bucket, shown through signed URLs; tables via paste from Notion/Jira + slash)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Task activity feed (`activity_log`)                           | ✅ Done (collapsible drawer section; app-level batched writes; Query on expand)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Git integration (PR, diff, branches)                          | ✅ Done (Git tab; branch generate/link/skip; link PR; in-app code diff; Open PR + Merge + Close + Reopen + Approve + Request review from task panel — ADR 0022; PR check runs rollup in drawer — ADR 0025)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| CI/CD dashboard (mock UI)                                     | ✅ Done (route + mock builds per branch; simulated streaming logs via `features/ci-cd` seam)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| CI/CD — real GitHub Actions                                   | ✅ Done (Actions REST behind `buildsProvider`; Linear-style summary/filters/runs list; infinite scroll for older runs; jobs + logs dialog; polling while in-flight)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Command palette                                               | ✅ Done (Ctrl/Cmd+K + TopBar; rules seam; search Tasks + Include archived; Search Members → Team settings; Create Task/story/bug/epic; navigate Board/Backlog/CI/CD/Settings; Switch Project → last Board; Toggle theme — #21–#26, #170–#172; jump Parent / open blockers — #202)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| GitHub webhooks + Edge Function                               | ✅ Done (`github-webhook`: PR merge → Board merge target column (default last; ADR 0033) on Board Base branch; GitHub App + HMAC; does **not** feed CI/CD — see `docs/github-webhook-setup.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Team & permissions (`project_members`, roles, invites)        | ✅ Done (Project-boundary MVP); ✅ Team above Project — domain ADR 0017; schema+RLS #155; Team settings #157 + invite redeem #158; UI gating #160; Home Teams shell #156 + optional All projects flat list #174; create Project under Team (GH connect + name-only #175); Git/CI empty-state gate #176; connect-later attach repo #177; open Team invite links ADR 0019 / wave 2.1; Resend `send-team-invite` EF / wave 2.2 (secrets optional); GitHub collaborator auto-suggest / wave 2.3; delete empty Team #159                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Multi-board + branch mapping                                  | ✅ Done (ADR 0006; Boards under Project; Development Board flag + Base branch + Allowed patterns; soft warn; default task type; auto-assign to creator on solo Team)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Sprints (Board-scoped)                                        | ✅ Done (ADR 0008 + ADR 0030 multi-Active Start #261 + Kanban union filter/create #262; schema+RPCs; Backlog UI; Start/Close/Cancel; board scope; report; owned by `features/sprints` — ADR 0009 / #5; Close Done column via `board_columns.is_done` — wave 3.1; per-task Close carryover — wave 3.2; Fibonacci Estimates — wave 3.3 / ADR 0020; burndown/burnup Line charts via Bklit — wave 3.4; Insights Velocity Bar + Commitment Ring via Bklit — wave 3.5; Closed retains completed members, Kanban hides them — ADR 0021; board-move dialog Sprint pick for Manager+). Active carryover to Active #263; multi live strips #264.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Feature modules (ADR 0009)                                    | ✅ Done (`features/labels` #4; `features/sprints` #5; `features/boards` #6; slim tasks + composition root #7 — no BoardProvider; cycle broken, layers + public API enforced in ESLint #423)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Top bar                                                       | ✅ Done (logo→/home, Team→Project breadcrumbs, project section tabs Board/Backlog/CI/CD/Settings, avatar menu; compact board-local toolbar)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Notifications (Watch + assignment)                            | ✅ Done (MVP + structural expansion #35–#39; Parent Task `subtask_change` #200; Jira-like Watch #240 / ADRs 0027–0029 — sticky Watch, broadened kinds, manage Watchers, Comment-create enroll)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Mentions (Description + Comment → always-on)                  | 🟡 Schema + RPC (#41) + editor/extract (#42) + inbox/deep-link (#43) done; polish/verify as needed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Epics & Jira-like Task types                                  | ✅ Done (ADR 0031) — `epic` / `story` / `task` / `bug` (`feature` → `story`); `tasks.epic_id` membership (root, same Project, any Board), `assert_task_epic_rules`, `project_epics` rollup RPC; Backlog Epics panel (progress, filter, drag-to-add, Manager+ create); Epic chip on cards/rows; Epic filter facet; Epic drawer (colour, rollup, members); Guest seed + rules mirror                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Custom text fields (Project-scoped)                           | ✅ Done (ADR 0024) — Project-scoped text defs ≤10 (+ built-in Description); `applies_to` Task types; Settings CRUD + copy transfer; drawer left column ordered by position; values kept on type change; Guest stub seed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Team Tasks (cross-Project list)                               | ✅ Done (#271) — Team-scoped read-first Task list at `/teams/$teamId/tasks`, chosen over multi-Project Boards; rows: key, title, Project, Board, status (column name), Assignee, Priority, Deadline; group by Project / Assignee / Deadline bucket / none; sort by Deadline / Priority / created; filters Project, Assignee (default: me), hide Done (`is_done`); per-viewer preferences persisted per Team; window-virtualized rows; row opens the Task on its own Board; New Task picks Project + Board (Manager+); one RLS-scoped query, no new RPC or migration; Guest Mode over the sandbox; entry from the Team page and the command palette                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| List (Project search page)                                    | ✅ Done (TASK-327) — `/projects/$projectId/list`, nav item next to Board; every Task of the Project across its Boards; AND-joined conditions on Board, column by name, Done, type, Priority, people, Label, Epic, Sprint / Backlog, Parent, dates, Estimate, blockers, PRs, archive, Custom fields; text over key, title, Description with Russian word forms, and over Comments when ticked (STORY-333: the row shows the matching Comment; STORY-336: with its author and date, and the row opens the Task on that Comment); query, sort, columns in the URL; one RPC `list_query_tasks` filters, sorts, pages; row opens the Task panel in place; all Roles; Guest Mode. Saved filters (STORY-329): a named query per Project, personal (any Role) or team (Contributor+ saves, author or Manager+ edits), table `saved_filters` under RLS; `?filter=<id>` shows it as last saved, a changed query marks it modified with Save; conditions naming deleted things are struck and not applied; Guest Mode. Pinned pickers (STORY-342): Assignee (Me, Unassigned), column, type, Priority, Labels under the search, each editing its field's first `is` condition |
| MCP connector (AI assistants)                                 | ✅ v1 — remote Streamable HTTP MCP on a Cloudflare Worker; Supabase Auth OAuth 2.1 + `/oauth/consent`; tools: list projects/boards/tasks, get task + comments, create/update task, change status, add comment; user JWT + publishable key (no service role); `create_task` RPC shared with the SPA; ADR 0034 / `docs/MCP.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Notifications (MVP → Jira-like Watch)

> Domain glossary: `CONTEXT.md` (Awareness + Priority). Decisions: `docs/adr/0010-notifications-fan-out.md`, **0027–0029** (Jira-like Watch), `0013-board-move-notification-coalesce.md`. Historical: `0011-expanded-structural-notifications.md` (**superseded by 0027**), `0012-auto-unwatch-without-stake.md` (**superseded by 0028**). Mentions: ADR 0014 (section below).

### Model

- **Watch** is a per-Task personal subscription for a **broadened Jira-like** set of Task events (field edits and Comment create included — not every Activity).
    - Watcher kinds: **status change**, **Board move**, **Priority change**, **deadline change**, **Assignee set/reassign/clear**, **Author change**, **Subtask created or closed** on a watched Parent Task (`subtask_change`, ADR 0023), **Comment create** (`comment`), **title change**, **description change**, **Labels change**, **Estimate change**, **Sprint membership change**.
    - **Not** Watcher kinds: archive/restore, git fields, custom fields, Task type, **Comment edit**. Mentions are **not** Watcher kinds (always-on — see Mentions).
    - `Author` is auto-enrolled as Watcher on create and when set via transfer; may Unwatch.
    - `Assignee` is auto-enrolled as Watcher when set; may Unwatch.
    - **Comment create** auto-enrolls the commenter as a Watcher (ADR 0029); Comment **edit** does not enroll and creates no Watcher Notification.
    - Mentionees are **not** auto-enrolled as Watchers by Mention alone.
    - **Sticky Watch (ADR 0028):** losing Author or Assignee does **not** remove Watch. Manual Unwatch (self or via Manage Watchers) sticks while the user remains Author/Assignee — auto-enroll runs again only when Author/Assignee is set onto them again (including transfer/reassign) or when they create a Comment.
    - **Manage Watchers (ADR 0029):** any Team Owner or Member who can view the Task (including Viewer) may Watch/Unwatch themselves. Owner, Admin, Manager, and Contributor may add or remove Watches for any other Team Member who can view the Task (including Viewer); Viewer may only manage their own. Guest Mode mirrors kinds and auto-enroll in the sandbox (no multi-user manage).
    - Leaving/removed from the Team deletes that user's Watches on the Team's Projects' Tasks.
- **Notification** is an in-app inbox row addressed to one user about a Task event.
    - **Always-on:** assignment → new Assignee; **Assignee reassign or clear → previous Assignee** (`assignee_change`); Author transfer → new Author; **Mention → Mentionee** (independent of Watch).
    - **Watchers** also get person-field kinds (including Assignee clear); **one row per recipient per change** if always-on and Watcher would both apply (dedupe).
    - **Comment / Description + Mentions (ADR 0029):** Comment create that also Mentions → Mentionees get `mention` only (no separate `comment`); other Watchers get `comment`. Description save that also adds Mentions → Mentionees get `mention` only; other Watchers get `description_change`.
    - **Board move (ADR 0013):** one `board_move` Notification including remapped status — no separate `status_change` for that remap. Same-Board column move → `status_change` only.
    - **Multi-field save:** one Notification **per changed kind** (not one summary row).
- **Self-notify is excluded**: never create Notifications for the actor of the change.
    - For GitHub webhook (automated, `user_id=null`), notify all Watchers of status change as today.
- **Free-tier posture (ADR 0027):** keep fan-out + Realtime; control volume via explicit exclusions, coalesce, always-on/Watcher and Mention/`comment`/`description_change` dedupe, and retention — no mute-per-kind or digest in this wave.

### Storage + fan-out

- Notifications are **fan-out rows** inserted at write time (instead of deriving the inbox from `activity_log`).
- Retention:
    - **Unread** notifications are kept up to **90 days**, then deleted.
    - **Read** notifications may be purged after **30 days**.
- Cleanup: the `/notifications` page (and the bell preview) performs best-effort cleanup for the current user via `cleanup_notifications_for_user()` before reading the list.

### UI

- **Bell** in `TopBar` opens a **Drawer preview** (“шторка”) with the latest unread-first notifications (soft cap ~20).
    - Clicking a notification marks it read and opens the corresponding Task drawer.
    - “Mark all read” marks all notifications in the current scope as read.
- **Full page**: `/notifications`
    - Global inbox with optional Project filter.
    - Search `q` by Task key/title (and show kind-specific context).
    - Pagination via query params (`limit` + `offset`).
- Kind-specific context copy must cover all Watcher + always-on kinds above (including `comment`, `title_change`, `description_change`, `labels_change`, `estimate_change`, `sprint_change`).
- Task drawer **Watchers** list: eligible Roles add/remove others (Member picker = Team Members who can view the Task); Viewer keeps self toggle only.

### Realtime

- Subscribe (Realtime) to `notifications` changes for the current user (`recipient_id = auth.uid()`), primarily to refresh unread badge + drawer contents.

### Implementation plan (structural expansion → Jira-like Watch)

1. **Schema + RPC primitives** — widen `notifications.kind`; Watcher fan-out by kind; Author always-on helper; prefer one round-trip that can insert multiple kinds for one Task save. ✅ (#35) _(auto-Unwatch on stake loss was later removed — ADR 0028)_
2. **Priority** — fan-out on Priority change to Watchers; inbox formatting + i18n. ✅ (#36)
3. **Board move** — fan-out `board_move` (coalesce status); stop double `status_change` on cross-Board moves; inbox formatting + i18n. ✅ (#37)
4. **Assignee** — Watchers get set/reassign; keep always-on to new Assignee with dedupe; always-on `assignee_change` to previous Assignee on reassign. ✅ (#38) _(clear Assignee + sticky Watch: #242 / ADR 0028)_
5. **Author** — always-on to new Author + Watchers; auto-enroll Watch on new Author; inbox formatting + i18n. ✅ (#39) _(sticky Watch: #241 / ADR 0028)_
6. **Jira-like broaden** — widen kinds (`comment`, `title_change`, `description_change`, `labels_change`, `estimate_change`, `sprint_change`); Assignee clear always-on + Watchers; Mention/`comment`/`description_change` dedupe. ✅ (#243, #245–#247 / ADR 0027)
7. **Sticky Watch** — remove auto-Unwatch on Author/Assignee stake loss; re-enroll only on role set again or Comment create. ✅ (#241 / ADR 0028)
8. **Manage Watchers + Comment enroll** — Role-gated add/remove others; Comment-create auto-enroll; Guest parity for kinds/enroll. ✅ (#244, #248, #249 / ADR 0029)
9. **SPEC + Progress** — align Notifications section with ADRs 0027–0029 and Awareness glossary. ✅ (#250)

MVP baseline (already shipped): `task_watchers`, status + assignment RPCs, app + webhook fan-out paths, bell + `/notifications`, Watchers list.

## Mentions (Description + Comment)

> Domain glossary: `CONTEXT.md` (Mention, Mentionee, Notification, Watch). Decision: `docs/adr/0014-mentions-always-on-structured.md`.

### Model

- **Mention** is a structured rich-text reference to a single Team Owner or Member (including Viewer), keyed by user id — inside Task **Description** or **Comment**.
- Free-text `@Name` without a structured node is **not** a Mention. Group Mentions (`@everyone`, whole Roles) are out of scope.
- **Always-on Notification** kind `mention` to each newly added Mentionee on create/edit (diff vs previous body). Unchanged Mentionees are not re-notified. Same Mentionee twice in one save → one row. Actor (including self-Mention) is never notified.
- Does **not** auto-enroll Watch. Plain Comment **create** is a Watcher kind (`comment`); Mentionees on that Comment receive `mention` only (no separate `comment` for them).
- Mentionee who left the Team: body may keep a stale Mention for display; further edits must **not** notify until they are Owner/Member again; existing inbox rows are not purged.
- Opening a `mention` Notification opens the Task; Comment Mentions also target that Comment (`commentId` in metadata). Metadata includes `source: "description" | "comment"`, actor, and optional `commentId`.

### Fan-out

- App extracts Mentionee ids from the saved body, computes new-only vs previous body, calls an RPC.
- RPC validates each Mentionee is a current Team Owner or Member, excludes the actor, inserts fan-out rows. No Postgres HTML-parse trigger.

### UI

- `@` suggestion picker in Description and Comment editors: current Team Owner + Members only.
- Stale Mentions render without resolving to a current Member (label snapshot / unknown).
- Inbox + bell: kind-specific copy for `mention`; search expansion includes mention terms (en/ru) like other kinds.

### Implementation plan

1. **Schema + RPC** — widen `notifications.kind` with `mention`; RPC for always-on mention fan-out (validate membership, exclude actor, accept mentionee id set + source metadata). (#41) ✅
2. **Editor + extract** — TipTap Mention node + `@` picker; pure helpers to extract Mentionee ids and compute new-only delta; wire Description + Comment save → RPC. (#42) ✅
3. **Inbox + deep link** — format/i18n/search for `mention`; open Task from Notification; Comment Mentions scroll/highlight that Comment. (#43) ✅

## Custom text fields (Project-scoped)

> Domain glossary: `CONTEXT.md` (Custom field, Task type, Project, Label). Decision: `docs/adr/0024-project-custom-text-fields.md`.

**Model:** Custom field ⊆ Project (like Label), filtered by Task type. Manager+ CRUD in Project Settings (≤10 text definitions; each has `applies_to` ⊆ `{epic, story, task, bug}`, ≥1). Drawer shows only fields matching the Task’s current type (e.g. repro steps on `bug` only). Type change keeps values, hides non-applicable fields. Contributor+ edits values. Transfer copies definition + `applies_to` (no Task values). Delete definition hard-cascades values — no soft-archive (Free-tier). Name-only Projects (#175) for non-dev work; no Board-scoped schemas.

### Implementation plan

1. **Schema + RLS** — `custom_field_definitions` (`applies_to` / equivalent, optional `system_key`), `task_custom_field_values`; unique name per Project; ≤10 non-system definitions; built-in Description always seeded; cascade on delete; Manager+ manage defs, Contributor+ upsert values. ✅
2. **API + hooks** — feature module (or `features/custom-fields`); Query keys; filter helpers by Task type; Guest provider stub optional. ✅
3. **Settings UI** — Project Settings section (CRUD + reorder + `applies_to` checkboxes + transfer dialog, mirror Labels transfer; Description non-deletable / non-transferable). ✅
4. **Task drawer** — left column: Description + custom fields ordered by position for current type; persist values; on type change re-filter without clearing stored values; optional Activity for value changes. ✅
5. **Progress** — mark Done when the slice above ships. ✅

## Sprints (MVP)

> Domain glossary: `CONTEXT.md` (Planning). Decisions: `docs/adr/0008`, `docs/adr/0030`.

**Model:** Sprint ⊆ Board. States: `draft` → `active` → `closed` | `canceled`. Any number of Active Sprints per Board (parallel workstreams; ADR 0030); many Drafts. Task ≤1 Sprint. Backlog = Tasks with no `sprint_id` (not on Draft, Active, or Closed). Start → Commitment snapshot; Active add/remove → Scope change events. Close → user confirms completed (recommend `board_columns.is_done`; rightmost fallback); completed stay members of the Closed Sprint and are hidden from Kanban Active/Entire filters (ADR 0021); incomplete Carryover per Task to Backlog, Drafts, or another Active on the same Board. Cancel → all Tasks to Backlog (canceled sprints appear in Backlog **Sprint history**). Manager+ may permanently delete closed/canceled history (and cascaded `sprint_events`) — remaining members return to Backlog. Dates required at Start. Manager+ plans; Contributor views. Kanban toggle: Active sprint(s) | Entire board (live board without Closed members); Active scope is the union of Active members with multi-select filter (tickets #262+). Optional Fibonacci Estimates (ADR 0020) enrich size badges/reports; client-side burndown/burnup (Bklit Line) from Commitment + events (Done proxy while Active); Backlog Insights Velocity Bar + Commitment accuracy Ring (last N Closed).

### Implementation plan

1. **Schema + RLS** — `sprints`, `sprint_events`, `tasks.sprint_id`; concurrent Active Sprints per Board allowed (ADR 0030); clear `sprint_id` on archive / board move (+ scope event when leaving Active); Manager+ may reassign to a Draft/Active Sprint on the destination Board in the move dialog.
2. **API + hooks** — CRUD Draft, assign/reorder, Start / Close / Cancel, report reads; `canManageBoard` for mutations.
3. **Backlog route** — `/projects/$projectId/boards/$boardId/backlog`: Draft/Active sections + Backlog; DnD membership (Manager+).
4. **Lifecycle dialogs** — Start (dates, default 14d), Close (completed checkboxes + per-task carryover), Cancel confirm; Sprint report for Closed.
5. **Board chrome** — link to Backlog; scope toggle Active sprint | Entire board; optional sprint badge on cards.
6. **Progress** — mark Done when the slice above ships. ✅

## Team & permissions (MVP → Team above Project)

> Domain glossary: `CONTEXT.md`. Decisions: `docs/adr/0001`–`0005` (Project-boundary MVP, partly superseded), **ADR 0017** (Team above Project).

### Shipped (Project-boundary MVP)

Project was the collaboration boundary. Owner = `projects.owner_id`. Members: Admin / Manager / Contributor / Viewer via `project_members` / `project_invites`. Invites email-addressed, copy-link, TTL 1/7/30/never. Settings + `/invite/$token` + `useProjectAccess` UI gating.

### Target model (ADR 0017)

**Team** is the access and ownership boundary (`teams.owner_id`, `team_members`, `team_invites`). Every Project belongs to exactly one Team; no Project membership overlay and no `projects.owner_id`. Roles unchanged — same capabilities apply to all Projects in the Team. Create Project: Owner/Admin (GitHub connect or name-only #175). Delete Project: Owner only. Delete Team: only when it has zero Projects. Team-first UX: Home = Teams; empty Team allowed; Members/Invites in Team settings; Board URLs stay `/projects/$projectId/boards/$boardId`. Data migration: **1:1** each existing Project → its own Team (members/invites lifted); unique `(team_id, github_repo_id)`.

### Implementation plan (Team above Project)

1. **Domain lock** — CONTEXT + ADR 0017 + this SPEC section (docs). ✅
2. **Schema + RLS** — `teams`, `team_members`, `team_invites`, `projects.team_id`; 1:1 backfill; drop `project_members` / `project_invites` / `projects.owner_id`; capability helpers + policies on Team. ✅ (#155)
3. **Home / Team shell** — list Teams, create Team, Team projects list. ✅ (#156)
4. **Team settings** — members, invites, leave/remove, Owner transfer (lifted semantics). ✅ (#157)
5. **Invite redeem** — `/invite/$token` joins a Team. ✅ (#158)
6. **Project lifecycle** — create under Team (GH connect + name-only #175) ✅; delete Project (Owner) ✅ via card; delete empty Team ✅ (#159); Git/CI gate #176 ✅; connect-later #177 ✅
7. **UI gating** — `useTeamAccess` for Board/Git/settings controls (RLS remains source of truth). ✅ (#160; create-under-Team affordance on Team projects page)

## Deferred / later

> Captured during domain grilling (Team & Permissions + Team above Project). Not in current scope — do not implement until explicitly pulled in.

| Item                                 | Notes                                                                                                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Merge / move Projects between Teams  | 1:1 migration only; no Team merge or Project transfer UI in this slice.                                                                                                                                                                    |
| Board-level permission overrides     | Notion `view` / `edit` / `manage` per board beyond Team Role.                                                                                                                                                                              |
| Assigned-only Contributor edits      | Rejected for MVP (Contributor may update any Task); revisit if needed.                                                                                                                                                                     |
| Granular permission flags per Member | Roles only for MVP; no custom `tasks:create`-style flags.                                                                                                                                                                                  |
| Story points / estimates on Tasks    | Shipped (wave 3.3 / ADR 0020): Fibonacci `tasks.estimate`, Manager+ edit, points + unestimated on reports.                                                                                                                                 |
| Sprint burndown chart                | Shipped (wave 3.4): client-side daily series from Commitment + `sprint_events`; points preferred, count fallback; Bklit LineChart burndown/burnup toggle in sprint report. CFD / Control / Epic–Release parked (need status-time / epics). |
| Sprint KPI / velocity dashboards     | Shipped (wave 3.5): Backlog Insights — Velocity Bar (committed vs completed per Closed) + Commitment accuracy Ring over last N; client-side; no reporting export.                                                                          |
| In-app Approve / request review      | Shipped (ADR 0022): Open PR + Merge + Close + Reopen + Approve + Request review. Team reviewers remain parked.                                                                                                                             |
| Group Mentions (`@everyone` / Roles) | Mentions MVP is single-user only (ADR 0014).                                                                                                                                                                                               |
| Comment events without Mention       | Shipped with Jira-like Watch (#245 / ADR 0027): Comment **create** notifies Watchers (`comment`); Mentionees get `mention` only. Comment **edit** stays silent.                                                                            |
| Custom field types beyond text       | Text MVP is Project-scoped + Task-type filtered (ADR 0024). Number / select / date, required, filters, Kanban chips, user-defined Task types — pull separately.                                                                            |

### Ideas to revisit (Command Palette)

> Captured during Command Palette grilling. Not committed backlog — revisit before expanding the MVP set.

| Idea                                    | Notes                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search Members                          | Shipped (#172): Cmd+K match Team owner + members by display name/username → `/teams/$teamId/settings`; hidden without Team context / `canView`                                                                                                                                        |
| Search Task description / Labels        | MVP is key + title only                                                                                                                                                                                                                                                               |
| Remember last visited Board per Project | Shipped (#171): last Board per Project in localStorage; Switch Project / project index prefer remembered Board, else first                                                                                                                                                            |
| Include archived Tasks in search        | Shipped (#171): Cmd+K “Include archived” toggle; result cap 20 unchanged                                                                                                                                                                                                              |
| Guest-specific palette behaviour        | Shipped with Guest Mode (#166 / Wave 0 §6): same MVP commands under guest write gates                                                                                                                                                                                                 |
| Nested palette pages (Cloudflare-style) | Parked after Destinations grilling (2026-11-02): drill-in pages (“Board settings ›” → pick Board → dialog; “Switch project ›” → its Destinations), Backspace to go up, breadcrumbs. Builds on the Destinations registry; also the answer for Destinations outside the current context |
| Navigation key sequences (`G then S`)   | Parked (2026-11-02): Linear/GitHub-style sequences; needs input-focus conflict rules and a shortcuts help screen                                                                                                                                                                      |

## Deferred from Figma Make

> Visual redesign source: Dark-themed CRM Interface Design. Policy: ADR 0007 — skin only; keep existing feature structure. Rows below are Make UI/ideas with **no** matching PlotOps feature yet — do not implement in the redesign pass.

| Item                                                                                 | Notes                                                                                                                                          |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Command palette entry in chrome (`⌘K` button)                                        | Product Cmd+K + TopBar button are MVP (see §4); Make placement was board-header-only — we use global TopBar.                                   |
| **Group by** board control                                                           | Not in PlotOps; Make-only.                                                                                                                     |
| **Display** board control                                                            | Not in PlotOps; Make-only.                                                                                                                     |
| Make dock primary nav: **Board / CI/CD / Branches / Settings** + member avatar stack | Bottom dock removed — project sections live as center tabs in `TopBar` (Board / Backlog / CI/CD / Settings). Branches not a top-level section. |
| Header **+ New Task** as primary CTA                                                 | Shipped (#173): Board chrome CTA opens create on the first column (Manager+ / `canCreateTasks`). Per-column add remains.                       |
| Make Task drawer **two-column** layout (content + meta sidebar)                      | Visual reference only — keep current drawer sections/fields (ADR 0007).                                                                        |
| Drawer **DIFF PREVIEW** / **RECENT COMMITS** as first-class Make sections            | Git/diff already live under existing Git tab / panels; do not restructure drawer around Make sections.                                         |

## Tech Stack

| Layer        | Choice                                                         |
| ------------ | -------------------------------------------------------------- |
| Build        | Vite 8                                                         |
| UI           | React 19, Tailwind CSS 4, shadcn/ui                            |
| Routing      | TanStack Router                                                |
| Server state | TanStack Query                                                 |
| UI state     | Zustand (when local `useState` is not enough)                  |
| i18n         | i18next + react-i18next                                        |
| Backend      | Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions) |
| Architecture | Feature-Sliced Design                                          |

### Project Structure (FSD)

```
src/
  app/        # bootstrap, router, providers, global styles, i18n
  routes/     # TanStack Router file-based routes; compose widgets and features
  widgets/    # page blocks composed from features (kanban-board, main-layout, top-bar, …)
  features/   # user-facing features (auth, tasks, sprints, git-integration, ci-cd, …)
  entities/   # domain types and caches shared below every feature (task, board, board-column, project, team, user)
  shared/     # api, ui kit (shadcn), config, lib utilities
  components/ # vendored chart primitives (stock formatting, outside the layers)
```

Imports point down: `app`/`routes` → `widgets` → `features` → `entities` →
`shared`. ESLint (`eslint.config.js`) enforces it: `shared` imports no slice,
`entities` import only `shared` and, through its index and without cycles, another
entity, `features` import neither `widgets` nor
`routes`, and features import only features on a lower `FEATURE_LAYERS` rank.
Another slice is imported only through its public API (`@/features/x`,
`@/features/x/ui`, `@/entities/x`). The reasoning is in
[ADR 0009](adr/0009-split-tasks-feature-modules.md).

### Environment

```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

---

## Core Features

### 1. Git-oriented Kanban & Sprints

- Every task **can** be tied to a Git branch (optional).
- "Generate branch" / "Link branch" / "No dedicated branch" in the task drawer.
- **Smart commits (Jira-style):** commits whose message contains the task key (e.g. `TASK-12: Fix login`) are listed in the Git tab without a dedicated branch; optional manual link by SHA.
- Shared/base branches (`main`, `dev`, …) may be linked but do not load full commit/PR lists.
- Tasks can link a pull request by number/URL (works without a dedicated branch); diff opens in-app.
- Drag-and-drop between columns updates task status; optionally syncs with linked pull requests.
- **Sprints** (ADR 0008): Board-scoped timeboxes; Backlog screen; Commitment / Scope change / Close report — see **Sprints (MVP)** above.

### 2. Mini-GitHub (PR & Code Diff)

- In-task tab: commits, PR status (Open / Merged / Draft), and **code diff** — without leaving the app.
- Diff rendering via `react-diff-viewer` or similar.
- Branch generator: `git checkout -b feature/issue-42-login-form` from task ID + title.
- **Open PR + Merge + Close + Reopen + Approve + Request review in-app** (ADR 0022): from the task GitHub panel via the user’s `provider_token` (`repo` scope). Base = Board base branch; head = task branch. Open/Merge/Close/Reopen gate: Owner/Admin any task; Manager/Contributor only if author or assignee; guests hidden. Approve and Request review use a broader **review gate** (Owner/Admin/Manager/Contributor, no author/assignee restriction). Request review picks one or more GitHub users (repo collaborators or a typed login) on an open linked PR; it never approves, merges, or moves the Task column. After merge (in-app or on GitHub), `github-webhook` moves the linked Task to the Board’s **merge target column** (default: last column; configurable or off per Board, ADR 0033) when the PR merges into that Board’s **Base branch** (webhook remains source of truth for column). Non-merge PR close (in-app or webhook) sets `pr_state=closed` only — no column move. Reopen (in-app or webhook) is offered only for a `closed`, unmerged PR and sets `pr_state=open` only — no column move; merged PRs are never reopenable.
- **PR checks in drawer** (ADR 0025): live GitHub Check Runs rollup + expandable list on the linked PR (Actions + app/agent checks); guest fixtures; logs stay on the CI/CD page.

### 3. CI/CD Dashboard

- Screen showing GitHub Actions workflow runs for the linked repo (status, branch, commit).
- Detail dialog: jobs checklist + API-backed logs (chunked progressive display) + link out to GitHub.
- Linear-style summary (default branch + failed / in-progress counts) and client filters.

**Mock vs real (locked product intent):**

| Slice                    | What it does                                                                                          | Status                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Mock CI UI               | Dashboard + simulated logs; same module seam (tests)                                                  | ✅ Done                                            |
| Stage 5 `github-webhook` | `pull_request` merge into Board Base branch → Board merge target column; `push` accepted no-op        | Separate — **does not** populate CI builds or logs |
| Real GitHub Actions      | Live workflow runs via Actions REST behind `features/ci-cd` `buildsProvider`; polling while in-flight | ✅ Done                                            |

Agents: never assume webhook work replaces Actions integration.

### 4. Command Palette

> Grilled MVP (2026-07-24). Shipped via #22–#26.

**Surface:** Global on authenticated MainLayout. Open via `Ctrl+K` / `Cmd+K` and a TopBar button (same palette). Open/close UI state in Zustand. Shell: `@reui/c-command-7` over `cmdk`. Theme toggle uses existing `useTheme` (do not migrate theme to Zustand in this feature).

**MVP commands:**

| Command        | Behaviour                                                                                                                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search Tasks   | Current Project, all Boards; match `key` + `title`; archived excluded unless **Include archived** toggle is on (#171); results only after ≥1 character; max 20 (exact key first, then title). Select → navigate to that Task's Board and open Task drawer (`selectedTaskId`). Without Project in URL — Tasks section hidden. |
| Search Members | Current Team (from Team route or Project `team_id`); match display name + username (#172); Owner + `team_members`; max 20. Select → Team member settings. Hidden without Team context or without `canView`.                                                                                                                  |
| Create Task    | Only when `boardId` is in the URL and `canCreateTasks`; otherwise hidden. Type title in cmdk → create on current Board first column (default type `task`, or **story** / **bug** / **epic** via separate commands; an Epic never joins the Active Sprint scope) → open drawer. Same column gate as board create.             |
| Navigate       | When Project context is present: **CI/CD** and **Settings**. When `boardId` also in URL: **Board** and **Backlog**. Routes match TopBar section tabs (#170).                                                                                                                                                                 |
| Switch Project | List accessible Projects → navigate to `/projects/$projectId` (redirects to last remembered Board when known, else first — #171).                                                                                                                                                                                            |
| Toggle theme   | Same as avatar menu theme toggle.                                                                                                                                                                                                                                                                                            |

**Destinations (grilled 2026-11-02, Supabase-level navigation):** every page and section a user can go to is a **Destination** (see `CONTEXT.md`), declared once in a shared registry: canonical address, name, keywords, visibility rule. The registry drives both the palette's **Navigation** group and the side nav of settings pages. Existing Navigate items (Board / Backlog / CI/CD / Settings) move into it; Switch Project stays in **Projects**.

| Decision        | Behaviour                                                                                                                                                                                                                                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registry        | **Global:** Home, Dashboard, Notifications, About. **Personal Settings:** Task drawer, Profile, GitHub, Connected accounts. **Team:** Team page, Team Tasks, Team settings → Name / Members. **Project:** Board, List, Backlog, CI/CD, Project settings → Boards / Labels / Custom fields. Danger zone is not a Destination. |
| Section address | `?section=<id>` search param on `/settings`, `/projects/$projectId/settings`, `/teams/$teamId/settings`. Unknown or hidden section → first visible. Clicking a settings tab updates the param with `replace`; palette navigation uses `push`. Team settings has no tabs — `?section=` scrolls to and highlights the block.   |
| Granularity     | Section level only — no per-entity Destinations (e.g. a specific Board) until nested pages.                                                                                                                                                                                                                                  |
| Context         | Only Destinations of the current context: Personal and Global always; Team when a Team is known (URL or Project `team_id`); Project when `projectId` is in the URL. No permission → hidden (not disabled).                                                                                                                   |
| Search          | Match name + keywords of **both** locales regardless of UI language (e.g. “webhook”, “merge” → Project settings → Boards). Each item shows a path subtitle, e.g. “Project settings › Labels · Frontend”.                                                                                                                     |
| Empty query     | **Recent** (last 5 items selected in the palette — Destinations, Tasks, Projects; deduped; localStorage per user id, separate for Guest Session; cleared by palette local-state reset) + Navigation for the current context.                                                                                                 |
| Group order     | Fixed: Recent (empty query only) → Navigation → Actions → Tasks → Members → Projects. Exception: a query shaped like a Task key (`PLT-12`) lifts Tasks to the top.                                                                                                                                                           |

**Out of MVP / ideas to revisit:** see Deferred → Ideas to revisit (Command Palette). No separate Guest handling until Guest mode ships.

---

## Architecture Principles

- **Modular FSD:** `features/tasks`, `features/git-integration`, `features/ci-cd`, etc.
- **State split:** Zustand for UI (palette, theme); TanStack Query for server data.
- **Visual style:** dark, brutal, monospace for git metadata, neon accents on CI statuses. Linear / Neobrutalism vibe.

## Typography

Tokens live in `src/app/styles/index.css` (`text-h1` … `text-meta`). Pick by **role**, not by wanting a larger size.

| Role       | Token       | When                                                                |
| ---------- | ----------- | ------------------------------------------------------------------- |
| Page title | `text-h1`   | One per screen (`h1`). Scales 28px → 33px at `md`                   |
| Section    | `text-h2`   | Blocks inside a page (`h2`)                                         |
| Title      | `text-h3`   | Card / dialog / panel headers (`h3`; bare `h4` maps here)           |
| Body       | `text-body` | Paragraphs, long descriptions                                       |
| UI         | `text-ui`   | Nav, forms, list rows, dense chrome                                 |
| Code       | `text-code` | Branches, paths, diffs, commits                                     |
| Meta       | `text-meta` | Uppercase micro-labels: statuses, task keys, chips, avatar initials |

**Fonts:** Space Grotesk (headings), IBM Plex Sans (body/ui), JetBrains Mono (code/meta).

**Anti-patterns:** `text-3xl` / `text-2xl` / `text-lg` / `font-display` for titles; `text-meta` for sentences; fluid type on ui/body/code/meta.

---

## Supabase Backend

### Auth

- GitHub and Google OAuth via Supabase Auth — avatar, username, email, session on the client. GitHub also yields a `provider_token` (`repo` scope) for in-app Git/CI; Google is identity-only (reconnect GitHub later to attach a repo).
- **Email/password signup** at `/sign-up` with **email confirmation** required before sign-in. Manager/Viewer (and other invitees) register with the invited email so `/invite/$token` can accept without the claim/confirm path. After signup, confirmation link redirects back to the pending invite when present.
- **Guest Mode** (critical for portfolio UX): prominent "Try demo without registration" button next to GitHub/Google login. Starts a client-side Guest Session with a local sandbox (projects, kanban cards, CI logs, diffs) — no shared Supabase demo account (ADR 0018). Many employers close the tab rather than OAuth a pet project.

### Realtime Kanban

- Subscribe to `tasks` table changes via Supabase Realtime.
- Card moves in one browser instantly animate in another.

### Storage

- Drag-and-drop screenshots into tasks → Supabase Storage → URL in task description.

### Row Level Security (RLS)

- SQL policies: users can only read/write tasks in projects they belong to. Required for Middle-level portfolio proof.

### SQL Triggers

- Prefer app-level writes for curated activity (see **Task activity feed**). Triggers remain optional for other automations (e.g. webhook-driven status sync).

### Edge Functions

- `github-webhook` (GitHub App → HMAC): on `pull_request` closed+merged into the Task’s Board **Base branch**, match Task (`pr_number` → `branch_name` → `task_key` in head), set `status` to that Board’s merge target (`boards.merge_target_mode`: `last_column` = max `position`, default; `column` = `merge_target_column_id`; `none` = no move — deleting the target column flips the Board to `none`), set `pr_state=merged`, write `activity_log` with `user_id=null` (status change only on a real move; status notifications likewise). Idempotent. Merge target is set by Manager+ in Project Settings → Boards (Development Boards, linked repo only). On `pull_request` closed with `merged=false`, match Task and set `pr_state=closed` only (no column change; idempotent; does not downgrade `merged`). On `pull_request` `reopened`, match Task and set `pr_state=open` only (no column change; idempotent; never touches `merged`). Skip (no project / no task / wrong base) → 200 + structured log. `push` → 200 no-op. Does **not** feed CI/CD. Setup: [`docs/github-webhook-setup.md`](github-webhook-setup.md).

---

## Database Schema

| Table                      | Key columns                                                                                                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                 | `id` (uuid → auth.users), `username`, `avatar_url`                                                                                                                                                                                           |
| `projects`                 | `id`, `name`, `slug`, `owner_id` → profiles                                                                                                                                                                                                  |
| `boards`                   | `id`, `project_id`, `name`, `position`, `is_development`, `base_branch` (required when development; null otherwise), `allowed_head_patterns`                                                                                                 |
| `board_columns`            | `(board_id, id)` PK, `project_id`, `name`, `position`                                                                                                                                                                                        |
| `tasks`                    | `id`, `project_id`, `board_id`, `sprint_id` (nullable → sprints), `title`, `description`, `status`, `priority`, `deadline`, `branch_name`, `assignee_id`, `author_id`, `archived_at`, `archived_by`                                          |
| `sprints`                  | `id`, `board_id`, `project_id`, `name`, `goal`, `state` (`draft`/`active`/`closed`/`canceled`), `starts_on`, `ends_on`, `committed_task_ids` (uuid[]), `completed_task_ids` (uuid[]), `started_at`, `closed_at`, `canceled_at`, `created_at` |
| `sprint_events`            | `id`, `sprint_id`, `project_id`, `actor_id`, `event_type` (`task_added`/`task_removed`/`started`/`closed`/`canceled`), `task_id` (nullable), `payload` (jsonb), `created_at`                                                                 |
| `task_comments`            | `id`, `task_id`, `project_id`, `author_id`, `parent_id` (nullable → thread root; one reply level), `body`, `created_at`, `updated_at`                                                                                                        |
| `labels`                   | `id`, `project_id`, `name`, `color` (project-scoped; tasks reference via join / `label_ids`)                                                                                                                                                 |
| `custom_field_definitions` | `id`, `project_id`, `name`, `position`, `applies_to` (`task_type[]`, ≥1), `system_key` (nullable, `description` for built-in), `created_at` (≤10 non-system per Project; Description always present — ADR 0024)                              |
| `task_custom_field_values` | `(task_id, field_id)` PK, `value` text ≤8192 (cascade on definition or task delete; kept across Task type changes; schema shipped)                                                                                                           |
| `activity_log`             | `id`, `task_id`, `project_id`, `user_id` → profiles, `action` (text), `metadata` (jsonb), `created_at`                                                                                                                                       |

Enable RLS and base policies before writing frontend code.

---

## Task activity feed

> Locked in grilling (2026-07-21). Context feed for the task drawer — **not** a Jira-style audit with description diffs. Keep payloads small for Supabase Free (500 MB DB).

### Product intent

- Show **who changed what** on a task so teammates have context.
- Not for rollback/restore, not for compliance-grade audit.

### What to log

| Include                                     | Exclude                                                              |
| ------------------------------------------- | -------------------------------------------------------------------- |
| status, assignee, priority, deadline        | description body (no text, no diff)                                  |
| title, type, labels                         | comments (stay in `task_comments` only)                              |
| branch / PR link or unlink                  | position-only DnD reorders within a column (optional; skip if noisy) |
| move to another board                       |                                                                      |
| archive / restore (`field: "archived"`)     |                                                                      |
| description edited (`field: "description"`) |                                                                      |

`description` records only that the body changed: `from` and `to` are always `null`. It fires on the same previous/next body comparison as the Watcher `description_change` Notification, so the inbox and the feed agree (BUG-174).

### Event shape

- One **batch event per save** (one mutation / one logical update), not one row per field.
- Columns: `action` + `metadata` (jsonb), e.g. `action: "task_updated"`, `metadata: { changes: [{ field, from, to }, ...] }`.
- Client i18n renders copy from `action` + `metadata` (do not store localized `text` as source of truth).

### Write path

- **Application-level** inserts from `use-board` mutations (and equivalent APIs): drawer details, status select, kanban DnD status change, label replace, board move — all paths that change logged fields.
- Do **not** rely on a Postgres `UPDATE tasks` trigger for MVP (harder to filter curated fields).

### Read / UI

- Collapsible **Activity** section in the task drawer (collapsed by default).
- TanStack Query: load on expand; invalidate after own mutations. **No** Realtime subscription on `activity_log` for MVP.
- Soft UI cap: show the latest **50–100** events; keep all rows in DB (no retention job yet).

### Free-tier notes

- Enum/title/label metadata ≈ hundreds of bytes per event → negligible vs 500 MB.
- Storing old/new rich-text description (up to ~128 KiB) would dominate storage — explicitly out of scope.

---

## Development Roadmap

### Stage 1: Database Design (Days 1–3)

Create tables in Supabase admin. Write RLS policies. No frontend until schema is ready.

### Stage 2: Scaffold & Guest Mode (Days 4–7)

- Vite + React repo with FSD layout (`src/app`, `src/routes`, `src/features`, `src/shared`).
- Supabase Auth + GitHub provider.
- “Try demo” starts a client-side Guest Session (local sandbox in `sessionStorage`; zero Supabase on the product path) — ADR 0018. Shared remote `demo@` login is abandoned as the product Guest path.
- Product demo seed: TypeScript/JSON under `features/guest-mode`. Optional Docker SQL seed (`supabase/seed.sql` + `seed-guest-dataset.sql`) is for local RLS experiments only — see [`docs/SUPABASE.md`](SUPABASE.md).

### Stage 3: Kanban Core (Week 2)

- Columns by status; DnD via `@dnd-kit` or `@hello-pangea/dnd`.
- TanStack Query for `tasks` with **optimistic updates** on drag.
- Supabase Realtime — verify two-browser sync.

### Stage 4: Git Integration (Week 3)

- Read `provider_token` from Supabase session.
- Task Git tab: commits + PRs by `branch_name` (skipped for shared/base branches); **also** commits discovered by task key in message (no branch required).
- Code diff viewer for PRs (`@git-diff-view`: split/unified, syntax highlight, file list).
- Branch name generator, link existing branch, or skip dedicated branch.
- Link PR by number/URL → persist `pr_*` on task; view diff without a feature branch.
- Link commit by SHA (`linked_commit_sha`) or rely on smart-commit search by `task_key`.
- Open PR + Merge + Close + Reopen + Approve + Request review from task GitHub panel (ADR 0022).

### Stage 5: Webhooks (Week 4)

- Register a free GitHub App; webhook events `pull_request`, `push` → Edge Function `github-webhook`.
- On PR merged into the Task’s Board **Base branch**, move Task to the Board’s **merge target column** — last column by default, a chosen column (e.g. QA), or no move (ADR 0033); never a hardcoded `DONE` / `main`. Match: `pr_number` → `branch_name` → `task_key` in head. `push` accepted no-op.
- Ops: `verify_jwt = false` + HMAC secret; skip paths return 200 (avoid GitHub retry storms); admin runbook in `docs/github-webhook-setup.md`.
- **Out of scope for this stage:** CI build status and logs; in-app App install UI. Webhooks here are Task sync only.

### Stage 5b: Real CI/CD — GitHub Actions ✅

- `features/ci-cd` default provider is GitHub Actions REST (`list runs` / `jobs` / job logs zip) behind `buildsProvider`; mock retained for unit tests.
- Live run status per branch; API-backed logs in the detail dialog; TanStack Query polling while runs are queued/running.
- Progress **CI/CD — real GitHub Actions** marked Done when the dashboard reflects the linked repo’s actual runs.

### Stage 6: Polish & Deploy (Final)

- Command palette (`cmdk`).
- UI polish — strict dark theme, status accents.
- Deploy frontend (Vercel / Cloudflare Pages — static Vite build).
- **UptimeRobot** ping on Supabase/API URL so free-tier DB does not sleep after 7 days of inactivity.

---

## Hosting Cost (Demo)

| Service                                          | Cost |
| ------------------------------------------------ | ---- |
| Frontend (Vercel Hobby / Cloudflare Pages)       | $0   |
| Supabase Free (500 MB DB, 1 GB storage, 50k MAU) | $0   |
| GitHub API                                       | $0   |

**Pitfall:** Supabase free tier pauses DB after 7 days idle. Fix: UptimeRobot pings every few minutes.

---

## Portfolio Signals (Middle Level)

- RLS policies in Supabase
- TanStack Query custom hooks (not raw `useEffect` + Supabase client)
- Optimistic updates on kanban
- SQL triggers / functions
- Realtime multi-user sync
- GitHub webhooks + Edge Functions
- Guest mode with product-minded UX

---

## For Backend Collaborators

Clean PostgreSQL schema with foreign keys. Others can:

1. Build microservices (e.g. Go/Node webhook handlers) against the same DB.
2. Use Supabase Edge Functions for heavy server logic.
