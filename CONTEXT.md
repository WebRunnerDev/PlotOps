# PlotOps

Git-native project tracker (Linear/Jira-style) with GitHub integration. Collaboration and access are scoped to a Team; Projects live under a Team and hold work (Boards, Tasks, linked GitHub Repositories).

## Language

### Identity

**Display name**:
How a person is shown in the product UI: First name and Last name joined. Falls back to Username when names are missing.
_Avoid_: full name (ambiguous with GitHub `name`), label (UI-only)

**Username**:
The user's short handle on PlotOps — typically the GitHub login. A compact identifier, not the person's real name.
_Avoid_: display name, nickname (when meaning the real-name fields), login (Auth credential sense)

**First name**:
The user's given name, collected at registration (email or after GitHub/Google sign-in). Part of how the person is shown to others; distinct from Username.
_Avoid_: display name (prefer First name + Last name), given name (synonym; First name is canonical here)

**Last name**:
The user's family name, collected at registration alongside First name. Distinct from Username.
_Avoid_: surname, family name (synonyms; Last name is canonical here)

**Guest Mode**:
An application mode in which the visitor explores a local demo sandbox (pre-seeded Teams, Projects, Boards, Tasks, and related demo surfaces) without a Supabase-backed account. Not a Team Role.
_Avoid_: Demo Mode, demo auth mode, guest role, anonymous user (Auth sense)

**Guest Session**:
The active client-side stay in Guest Mode: the mode flag plus the sandboxed demo data for that browser session. Cleared when the visitor leaves Guest Mode, resets the demo, or ends the browser session.
_Avoid_: Auth session, demo login, anonymous session

### Ownership & access

**Team**:
The unit of ownership and collaboration. Members, Roles, and Invites belong to a Team. A Team owns zero or more Projects. Access to every Project in the Team is inherited from Team membership — there is no separate Project membership.
_Avoid_: Workspace, Organization, Project (when meaning the access boundary)

**Project**:
A unit of work inside exactly one Team: Boards, Tasks, Labels, Custom fields, and zero or more linked Repositories (ADR 0035). Does not own Members or Roles — those live on the Team. May be created by connecting one or more GitHub repositories at once, or as a name-only Project without a repo (Git/CI surfaces gated until a Repository is attached); more Repositories can be added later in Project Settings. May be **moved** to another Team from Project Settings by the Owner of its Team, when they are also the Owner or an Admin of the target Team (`move_project_to_team`). Everything in the Project moves with it — Boards, Tasks (keys unchanged), Sprints, Labels, Custom fields, Saved filters, Repositories and Git links. Refused when the target Team is at the Project cap, or already links one of the Project's GitHub repositories to another Project; the screen shows the reason before the click. A slug the target Team already uses gets a free `-2`, `-3`, … suffix. People not in the target Team lose access as if they left: they stay Assignee or Author until the field is changed, their Watches on the Project's Tasks and personal Saved filters of the Project are deleted; the confirm names them. Not available in Guest Mode. Single Boards or Tasks never move between Teams.
_Avoid_: Team, Workspace, repository (a Repository is linked to the Project, not the same concept)

**Repository**:
A GitHub repository linked to one Project (`project_repositories`, ADR 0035). A Project holds at most 5 (Repository cap); a GitHub repository belongs to at most one Project per Team, so a webhook delivery resolves to at most one Project per Team (across Teams, see Git link). All Repositories in a Project are equal — there is no primary one. Linking and unlinking are Admin+; unlinking deletes that Repository's Git links on every Task (recorded in Task activity) and touches nothing on GitHub. Project Settings shows per Repository whether the GitHub App is installed. Each Repository stores its GitHub visibility; the Project is private while at least one linked Repository is, so linking a private one locks the Project and unlinking the last private one unlocks it (#360). A trigger keeps `projects.is_private` in step; Guest Mode does the same.
_Avoid_: repo (UI only), primary repo, main repo (no such concept)

**Repository cap**:
The ceiling of 5 Repositories per Project (ADR 0035), enforced by a `BEFORE INSERT` trigger on `project_repositories` and mirrored in the app. Does not apply in Guest Mode.
_Avoid_: repo limit (UI only), quota

**Team cap**:
The flat per-user ceiling on Teams (ADR 0032): a user may **own** at most 3 Teams (`teams.owner_id`) and **join** at most 10 more as a Member. The two counters are separate — the Owner is never a `team_members` row — so the maximum reach is 13 Teams. Enforced by `BEFORE INSERT` triggers in Postgres so the security-definer invite RPCs are covered, and re-checked when ownership transfers; the Owner demoted to Admin by a transfer is exempt, since their total does not grow. Mirrored in the app to disable the affordance, never as the only check. Does not apply in Guest Mode.
_Avoid_: quota, plan limit, tier (there is no billing), seat

**Project cap**:
The ceiling of 10 Projects per Team (ADR 0032). Scoped to the Team, not the user, because Projects have no membership of their own — access is inherited from Team membership, so there is no join to cap and a per-user count would block invites for reasons the invitee cannot act on. Enforced by a `BEFORE INSERT` trigger on `projects`. Does not apply in Guest Mode.
_Avoid_: repo limit, per-user project limit, quota

**Board**:
A kanban workflow inside a Project: its own columns and Tasks. A Project may have several Boards (e.g. Core, Frontend). A Board may be a **Development Board** (`is_development`) — then it owns Git branch mapping (a Base branch per Repository + Allowed head patterns) — or a regular Board without that mapping. Every Project has at least one Board. A Board may be deleted only when it has no Tasks and is not the Project's last Board. A Task's status always names a column on its own Board (FK `tasks(board_id, status)`). Deleting a column (Manager+, never the last one) moves every Task on it — including ones hidden by filters and archived ones — to the column the Manager picks, or to the first remaining column.
_Avoid_: Kanban, workspace board, Team board (Boards are Project-scoped, not Team-scoped)

**Development Board**:
A Board with Git branch mapping enabled: a required Base branch for each Repository in the Project (PR merge target / Done sync) and optional Allowed head patterns shared by all Repositories. Turned off for non-dev Boards, which clear Base branches and Allowed head patterns. The Development settings UI is shown only when the Project has at least one Repository.
_Avoid_: git board, engineering board (prefer Development Board)

**Base branch**:
The Git branch a Development Board treats as the PR target (merge destination) in one Repository — one per Board × Repository (`board_repositories`, ADR 0035). Owned by the Board; seeded from the Repository's default branch when the Repository is added or the Development Board is created, then editable per Board and Repository. A Git link's PR counts as merged for merge sync only when it merges into the Base branch of the Task's Board for that Repository; a merge into any other branch leaves it pending. Absent on regular (non-development) Boards.
_Avoid_: default branch (that term is the Repository's GitHub default), main (a common value, not the concept)

**Allowed head pattern**:
A glob-like rule on a Development Board, shared by all Repositories in the Project, that describes which task head-branch names fit that Board's workflow (e.g. `feature/*`, `fix/CORE-*`). An empty list means any branch is allowed. When patterns exist and a linked/generated name does not match, the product warns and may ask for confirmation — it does not hard-block. Cleared when the Board is not a Development Board.
_Avoid_: branch filter, branch whitelist (implies hard deny)

**Auto-assign to creator**:
A Board setting that assigns new Tasks (and Subtasks) on that Board to the person who created them. Shown in Board settings and applied only when the Team has a single person (Owner and no Members). Distinct from later Assignee edits in the Task drawer.
_Avoid_: auto-assign to me (UI copy only; persistence is creator-relative)

**Task**:
A unit of work that always belongs to exactly one Board (and thus to that Board's Project). Has a Task type (`epic`, `story`, `task`, or `bug`). May optionally be a Subtask of one Parent Task in the same Project. A root non-Epic Task may belong to one Epic in the same Project. May optionally have Task Links to other Tasks in the same Project. May hold any number of Git links per Repository in its Project (ADR 0036); Git links survive a Board move. May optionally belong to one Sprint on that Board. May optionally carry an Estimate (Fibonacci story points). May be moved to another Board in the same Project; on move, status is remapped to a matching column on the target Board or falls back to that Board's first column, and Sprint membership is cleared unless a Manager+ chooses a Draft or Active Sprint on the destination Board (otherwise Backlog). Soft-archive also clears Sprint membership. If the Task left an Active Sprint (board move or archive), that remove is a Scope change. Restore from archive returns the Task to the Backlog, not into a Sprint.
_Avoid_: Issue, card (UI only), ticket

**Task type**:
A fixed classification on a Task, Jira-like: `epic` (level 1) or `story` / `task` / `bug` (level 0). Chosen on create (Board may set a level-0 default — never Epic); editable later, but converting to or from `epic` is Manager+ and subject to Epic rules. Drives the task key prefix (`EPIC-`, `STORY-`, `TASK-`, `BUG-`; legacy `FEAT-` keys remain), branch-name prefix conventions, and which Custom fields appear in the drawer. Not a user-defined issue-type catalog. `feature` was renamed to `story` (ADR 0031).
_Avoid_: issue type (Jira), kind (ambiguous with Task Link kinds), feature (legacy name of Story)

**Epic**:
A Task of type `epic` that groups root Stories, Tasks, and Bugs of the same Project (any Board) toward a larger goal via their `epic_id`. Lives on one Board and uses its columns for status. Has no Parent Task, Subtasks, Sprint, Estimate, or branch/PR; its size and progress are the rollup of its members (count, Done, points). Subtasks count toward their Parent Task's Epic. Hidden from Kanban columns and Backlog lists — shown in the Backlog Epics panel, as a chip on member cards, and as a Board/Backlog filter. May be closed while members are open. Carries an Epic colour for its chip. Created by Manager+ (ADR 0031).
_Avoid_: initiative, theme (higher Jira levels — not modelled), Parent Task (hierarchy of Subtasks is separate)

**Story**:
A level-0 Task type for user-facing value (formerly `feature`). Behaves like any Task; may belong to an Epic and have Subtasks.
_Avoid_: feature (legacy), user story (UI copy only)

**Priority**:
How urgently a Task should be handled relative to others: urgent, high, medium, or low. Default on create is medium. Distinct from Board column status.
_Avoid_: severity (not used), importance (vague)

**Manual order**:
The user-defined sequence of Tasks within a Board column, persisted as each Task's column position. Restored whenever Board sort is Manual (or unset). Distinct from Board sort by field.
_Avoid_: board order (ambiguous with column position among Board columns), rank, sort order (prefer Manual order vs Board sort)

**Board sort**:
A per-viewer display preference that reorders Tasks inside each column by a chosen field and direction (Priority, Deadline, created date, or Title) without changing Manual order. When not Manual, within-column drag reorder is off; moving a Task across columns still updates status (and Manual order for that move as today). Persists until the viewer explicitly changes or clears it.
_Avoid_: filter (filters hide Tasks; Board sort only reorders), Manual order, column sort (Board-wide, not per-column)

**Team Tasks**:
A read-first, Team-scoped list of the Tasks of every Project in one Team (`/teams/$teamId/tasks`) — the single queue for people who work across several Projects. Not a Board: it has no columns, Sprints, Backlog, Manual order, or drag-and-drop, and it changes nothing about Project or Board scoping. Each row shows the Task's Project, Board, and status (the name of its column on its own Board). Archived Tasks and Epics are excluded; Subtasks are listed like any Task. Grouping (Project, Assignee, Deadline bucket, or none), sort (Deadline, Priority, created date), and filters (Project, Assignee, hide Done via `board_columns.is_done`) are per-viewer preferences stored per Team; the default is "assigned to me, not Done, soonest Deadline first, grouped by Project". Opening a row opens the Task on its own Project's Board — edits happen there, not in the list. New Task asks for a Project and Board first, then uses that Board's create path (Manager+). Visible to any Team Owner or Member, Viewer included; available in Guest Mode over the sandbox.
_Avoid_: Team board, cross-Project Board, multi-Project Board (a Board lives in one Project), dashboard, work queue, My Tasks (the Assignee filter is a preference, not the view)

**List**:
The search page over every Task of one Project across its Boards (`/projects/$projectId/list`). Not a Board: no columns, Sprints, Manual order or drag-and-drop. The query is a set of conditions joined by AND (or, in JQL, by OR and brackets), held in the URL, or named there by a Saved filter. It is edited in one of two modes, Basic or JQL, the choice kept per browser. JQL writes it as text, as Jira does: `assignee = me AND (priority in (high, urgent) OR text ~ "login") ORDER BY deadline ASC` — English field keys in both languages, values as names in quotes (people, Boards, columns, Labels, Sprints, Custom fields) or keys (Epic, Parent Task), and the keywords `me` (saved as that person, as on the pinned picker), `empty` and `backlog`; it suggests fields, operators and values and says what is wrong with a text it cannot read. Text and chips translate into each other; a query with OR or brackets shows in JQL only, and switching to Basic is refused, with the reason, while the text holds one or does not parse. `ORDER BY` sets the sort, and a click on a column header writes its own `ORDER BY` into the text. Under the search, pinned pickers for Assignee, column, Task type, Priority and Labels are always on screen, as on the Board; each one ticks the values of its field's first `is` condition, so it writes the same query as Add condition, and that condition shows in the picker instead of as a chip. Assignee offers Me (the viewer, saved as that person) and Unassigned (no Assignee, like Backlog for Sprint). Opening a row opens the Task in place; a click on its Assignee, Priority, column, Deadline, Estimate or Labels cell instead changes that field right there, with the Task panel's Role checks (Estimate is Manager+), gates, Activity and Notifications, and a viewer without the right sees the cell read-only. A row such a change takes out of the query stays in place, dimmed and marked as no longer matching, until the List refreshes. A column condition matches by column name on every Board, as Cumulative flow does; archived Tasks and Epics are left out until a condition asks for them. The text searches key, title and Description; when the viewer ticks Comments, it searches the Task's Comments too (only those the viewer can read), and a row found by a Comment shows part of the newest matching one, with its author and when it was written; opening that row opens the Task scrolled to that Comment, highlighted. Rows can be ticked, up to 50 at a time, to change one field on all of them (Assignee, Priority, a Label, column by name, Sprint, Estimate) or archive them: each Task goes through the same Role checks and gates as a single edit and leaves the same Activity and Notifications; a Task that cannot change is listed with the reason and the rest still change. A field change on 10 Tasks or more asks first, as the Board's archive does; once done it can be undone: each Task it changed gets back its own previous value the same way (so again Activity and Notifications), and a Task someone changed since is listed and left. An archive always asks and is undone from each Board's Archive. Visible to every Role, Viewer included; available in Guest Mode over the sandbox.
_Avoid_: Project Tasks (confused with Team Tasks), search (the command palette), backlog

**Saved filter**:
A named List query of one Project: its conditions (with their OR grouping), text, the Comments flag, sort and columns (`saved_filters`). Either **personal** — only its author sees it; any Role, Viewer included, may save one — or **team** — every Member of the Project's Team sees it; saving one is Contributor+. A team Saved filter is edited and deleted by its author or Manager+; only the author changes who sees a Saved filter. The List URL names it by id (`?filter=`), so a link opens the filter as last saved; once the viewer changes the query, the filter reads as modified and Save writes the change over it. A condition value naming a deleted Label, Board, Sprint or Custom field, a deleted or archived Epic, or a person no longer in the Team is struck through, marked deleted and not applied; a condition with no value left is not applied at all; saving the filter drops them. Names are unique per Project among team filters and per author among personal ones; at most 50 team ones per Project and 50 personal ones per author in a Project. Available in Guest Mode over the sandbox.
_Avoid_: view, preset, shared filter (a Saved filter may be personal), saved search

**Label**:
A Project-scoped tag attachable to any Task in the Project, regardless of Board. Not owned by a Board.
_Avoid_: Board label, tag (prefer Label)

**Custom field**:
A Project-scoped named text slot whose definition lists which Task types it applies to (`task` / `bug` / `feature`; at least one). The Task drawer shows the field only when the Task’s type is in that list (e.g. “Steps to reproduce” → bug only). Values live on the Task and survive Board moves and Task-type changes (hidden when not applicable, not cleared). Definitions are managed in Project Settings (add / rename / reorder / delete / `applies_to`; ≤10 per Project). A definition may be copied to another Project (transfer, including `applies_to`); Task values are not copied. Not owned by a Board. Distinct from Label (multi-select tags) and from built-in fields (Priority, Deadline, Estimate, Description).
_Avoid_: Board custom field, property (Notion), custom attribute (generic)

### Structure

**Git link**:
A Task's branch and optional pull request in one Repository (`task_git_links`, ADR 0035, 0036). A Task may hold several per Repository (the fix, a hotfix, a follow-up): one per PR, and one branch-only Git link per branch. Created from the Task drawer, or by **auto-link** when a branch name, PR title or PR body carries the Task key, no Git link of the Task holds that PR / branch yet, and no other Team's Repository for the same GitHub repository holds that PR, or its head branch while nothing in this Repository does (from webhook events, or a backfill from the drawer's refresh button and Repository connect). A Git link of an archived Task counts as holding its PR or branch. Auto-link never overwrites an existing Git link — it adds a new one — and never brings back a branch or PR a person unlinked from that Task (a **dismissed** link, remembered until someone links it again by hand). Merge sync moves the Task to its Board's merge target column only when every Git link that has a PR is merged into its Base branch; PRs closed without merge and branch-only Git links do not count; unlinking a PR is how to take it out of the count. A merged PR does not move an Epic, nor a Task whose key it carries only in its body without a closing keyword (`Closes KEY`, `Fixes KEY`, `Resolves KEY`): that Task gets the Git link and keeps its column (TASK-189). The Kanban card shows one aggregate PR badge.
_Avoid_: Task Link (Task-to-Task relationship — unrelated), git fields (UI copy only)

**Parent Task**:
A root Task (no `parent_id`) that has one or more Subtasks. At most one hierarchy level — a Parent Task cannot itself be a Subtask. A Parent Task cannot be moved to the Board's Done column, archived, or hard-deleted while any of its Subtasks are not Done or still exist, respectively. Distinct from a Task Link — hierarchy is parent/child, not peer blocking.
_Avoid_: Epic (Epic membership is `epic_id`, not Parent/Subtask — see Epic), issue (Jira term)

**Subtask**:
A full Task that belongs to exactly one Parent Task within the same Project. Counts toward its Parent Task's Epic; never carries its own Epic. Created (or linked) on the Parent's Board and joins the Parent's Draft or Active Sprint, if any — for any Role that may create Subtasks; a linked Task keeps its status (from another Board it takes the Parent's Board column with the same id and name, else the same name, else the same id, else the first column) and, when the Parent has no open Sprint, a Task already on the Parent's Board keeps its own Sprint; may later be moved to another Board in the Project like any Task. Has its own column status, Assignee, Sprint membership, Estimate, and Git branch/PR. Appears on the Kanban as a normal card with a Parent reference badge; viewers may hide Subtasks via a per-viewer Board preference (default: visible). Cannot have its own Subtasks.
_Avoid_: checklist item, sub-issue (UI-only), child issue (prefer Subtask)

**Subtask visibility**:
A per-viewer Board display preference: show Subtasks on the Kanban (default) or hide them so only root Tasks appear. Does not alter Manual order, Sprint membership, or server state.
_Avoid_: Board filter (field-based filters are separate), collapse (UI gesture only)

**Task Link**:
A directed peer relationship between two Tasks in the same Project (any Boards). Stored once; the inverse label is derived in the UI (e.g. A **blocks** B ⇒ B **is blocked by** A). MVP kinds: **blocks** and **relates to**. Self-links and links between a Parent Task and its Subtask are forbidden. Cyclic **blocks** chains are rejected at write time. **blocks** is enforced on the server: a Task cannot enter the Done column while any open blocker exists; the client mirrors the rule before drag/submit.
_Avoid_: dependency (ambiguous with git/CI), issue link (Jira UI term), parent/child (hierarchy is separate)

**blocks**:
A Task Link kind meaning the source Task must be Done before the target Task may enter the Done column. Open blockers surface as a badge on the target's Kanban card.
_Avoid_: blocked by (that is the inverse view of the same link), depends on (passive voice; store **blocks** direction)

**relates to**:
A Task Link kind with no lifecycle enforcement — contextual association only. Symmetric in meaning; one stored direction, both Tasks show the link.
_Avoid_: linked issue (too generic), see also (wiki term)

### Planning

**Sprint**:
A timeboxed container of Tasks on one Board. Owns lifecycle and calendar bounds; does not define columns or workflow — those stay on the Board. A Task is in at most one Sprint at a time (or in the Backlog when unassigned). A Board may have many Sprints over time, including several Drafts and several Active Sprints at once (parallel workstreams; ADR 0030). Commitment and completion are always counted by Task. When Tasks carry Fibonacci Estimates, Active badges and Close reports also show points sum and unestimated count (points primary, task count secondary — ADR 0020). Lifecycle states: Draft (planning, not started; dates optional) → Active (in progress; start and end dates required; any number concurrent per Board) → Closed (completed with a Sprint report; Tasks that counted as Sprint completion remain members of that Closed Sprint and are omitted from Kanban's Active Sprint and Entire board filters until membership changes; Sprint history / report lists them) or Canceled (aborted without a full completion report; membership cleared to Backlog). Close does not change Board columns or archive Tasks. Permanent delete of Closed/Canceled history releases remaining member Tasks to the Backlog.
_Avoid_: Iteration, cycle, milestone (different concepts), Team sprint (Sprints are Board-scoped, not Team- or Project-scoped)

**Backlog**:
The set of Tasks on a Board that are not assigned to any Sprint (`sprint_id` absent) — including not assigned to a Closed Sprint. Not a Board column and not a Sprint state. Completed work left on a Closed Sprint is therefore outside the Backlog.
_Avoid_: Backlog column (a column named Backlog is unrelated), icebox

**Sprint completion**:
A Close-Sprint decision: which Tasks in that Sprint count as completed for the Sprint report. Not inferred continuously from Board columns during the Sprint. The close dialog pre-suggests Tasks currently in the Board's Done column (`board_columns.is_done`; falls back to the rightmost column when none is marked); the user confirms or adjusts before the Sprint is closed. Those Tasks remain members of the Closed Sprint for history and are hidden from Kanban filters (Active Sprint and Entire board) until Manager+ moves them to the Backlog or a Draft; the stored completion snapshot used by the report is not rewritten when membership later changes. Field edits on those Tasks remain allowed; new Tasks cannot be added to a Closed Sprint. Permanently deleting Closed Sprint history releases any remaining member Tasks to the Backlog (they become visible on Kanban again).
_Avoid_: Done column (a column is not automatically “completed”), auto-DONE from git merge (separate automation; not the Sprint completion rule)

**Sprint cancel**:
Aborting a Draft or Active Sprint without Sprint completion. All of its Tasks return to the Backlog. Distinct from Close (which records completion and may carry work into another Sprint).
_Avoid_: Close, delete (delete may still apply to empty Drafts as a UI shortcut; cancel is the domain action that clears membership)

**Commitment**:
The snapshot of Task membership taken when a Sprint starts (Draft → Active). The baseline for the Sprint report (committed vs completed) and Board Insights commitment accuracy. Later adds/removes do not rewrite Commitment; they are Scope changes. Point totals displayed on reports use each Task's current Estimate (not a frozen points snapshot). Burndown reconstructs daily remaining from Commitment ± Scope events; Active remaining treats Done-column membership as a proxy until formal Sprint completion at Close.
_Avoid_: Sprint backlog (the live set of Tasks currently in the Sprint)

**Estimate**:
Optional Fibonacci story points on a Task (`1 | 2 | 3 | 5 | 8 | 13 | 21`). Absent/null means unestimated. Editable by Manager+ only. Used for Sprint size badges, Close report points, burndown, and Board Insights KPIs alongside task counts.
_Avoid_: Ideal hours, t-shirt sizes, free-form integers outside the Fibonacci scale

**Velocity**:
Average completed work across the last N Closed Sprints on a Board (default N = 5). Prefers points when any Estimate exists in the window; otherwise task count. Shown on the Sprints page for all viewers — not a corporate reporting export.
_Avoid_: Throughput (broader), lead time

**Sprints page**:
The Board-scoped page for how Sprints go (`/projects/$projectId/boards/$boardId/sprints`), separate from the Backlog: health of each Active Sprint (work done vs time elapsed, days left or overdue, Scope changes), Velocity with Commitment accuracy, and the history of Closed and Canceled Sprints. Each Sprint links to its Sprint report. Its Flow tab (`?view=flow`) holds the Board's flow reports — Cumulative flow and Cycle time — for teams that work without Sprints. Planning — Drafts, the Backlog, Start — stays on the Backlog page. Visible to every Role, Viewer included.
_Avoid_: Reports page (Jira), Insights, dashboard

**Status history**:
Every column change of a Task, recorded by the database whatever made it (Kanban, Task drawer, MCP, merge sync, Board move) — `task_status_changes`, ADR 0037. Feeds the flow reports. Distinct from Activity, the drawer's feed of field changes. Complete only from its introduction on; earlier moves come from Activity.
_Avoid_: audit log, activity (Activity is the drawer feed)

**Cumulative flow**:
A flow report: how many Tasks sat in each column of one Board at the end of each day over the last 14, 30 or 90 days, as stacked bands with Done at the bottom. A band that keeps widening shows where work piles up. History from another Board counts by this Board's columns (matched by name, else the first column). Archived Tasks drop out from their archive day.
_Avoid_: CFD (UI only), burnup (Sprint-scoped)

**Cycle time**:
For a Task that reached the Board's Done column within the report window: the time from first leaving the Board's first column to the last entry into Done (`board_columns.is_done`, else the rightmost column). A Task created straight into a middle column starts at creation. Reported per Task by completion date with the median and the 85th percentile. A Task whose start predates its Status history gets no Cycle time.
_Avoid_: lead time (from creation, not from start), duration, age (open work)

**Sprint report**:
One Sprint's numbers at its own URL (`…/sprints/$sprintId`): completion against scope, Commitment, Scope changes, Carryover, burndown/burnup, completed Tasks and the Sprint event log. For an Active Sprint, "done" is read live from Done columns; for a Closed Sprint it is the Sprint completion snapshot. A Draft has no report.
_Avoid_: retro, summary

**Commitment accuracy**:
Completed ÷ committed work over the same Closed-Sprint window as Velocity (macro ratio). Quality companion to Velocity; null when the window's Commitment total is zero.
_Avoid_: Predictability index, SPI (corporate terms)

**Scope change**:
An audited add or remove of a Task from an Active Sprint after Commitment. Recorded as a Sprint event for the report; does not alter the original Commitment snapshot.
_Avoid_: Edit, update (too vague), re-commitment

**Carryover**:
Incomplete Tasks at Close that are moved to the Backlog or into another Sprint (per Task: existing Draft or a newly created Draft). Tasks counted as Sprint completion stay members of the Closed Sprint (they are not carried over and do not enter the Backlog via Close).
_Avoid_: Rollover, spillover

**Member**:
A user who belongs to a Team with one Role. Becomes a Member only by redeeming an Invite — no one can add another user directly. May leave the Team themselves. Owner/Admin may remove Manager, Contributor, or Viewer; only Owner may remove an Admin. The Owner cannot leave — they must transfer ownership first. Membership grants the same Role capabilities on every Project in the Team.
_Avoid_: Collaborator, participant, teammate, Project member

**Role**:
A named permission set granted to a Member on a Team. Member roles: Admin, Manager, Contributor, Viewer. Owner is not a Member Role — see Owner.
_Avoid_: Permission (a Role groups permissions), access level, Project role

**Owner**:
The user referenced by `teams.owner_id`. Full control of the Team, including deleting an empty Team, ownership transfer (only to a current Member, only through `transfer_team_ownership`), granting/revoking Admin, and deleting any Project in the Team. Not stored as a `team_members` row.
_Avoid_: Admin, Project owner

**Admin**:
A Role that manages Members, Invites, Team settings, creating Projects, and Git repo connection on Projects — but cannot delete a Project, delete the Team, transfer ownership, or grant/revoke the Admin Role (Owner only). May invite and assign Manager, Contributor, or Viewer. Also has Manager-level Board/Task powers on every Project in the Team.

**Manager**:
A Role that plans work inside the Team's Projects: creates, edits, and deletes Tasks and Boards; manages Board columns, Base branch, Allowed head patterns, Labels, Custom fields, Estimates (Fibonacci story points), and Sprints (create/edit Draft, Start, Close, Cancel, backlog membership and order). Cannot manage Members, Invites, Git repo connection, Team settings, or create/delete Projects. Cannot delete a Board that still has Tasks, or a Project's last Board.

**Contributor**:
A Role that executes work on any Task in the Team's Projects (status, assignee, git fields, description) and runs the git flow — cannot create or delete root Tasks or Boards, cannot change Board columns, Base branch, Allowed head patterns, Labels, Estimates, or Sprint membership/lifecycle, and cannot Start/Close/Cancel a Sprint. May create Subtasks under an existing Parent Task (a new Subtask joins its Parent's Draft or Active Sprint) and create or remove Task Links (including **blocks**). May view Sprints and Sprint reports.
_Avoid_: Developer, Member (too vague), Executor

**Viewer**:
A Role with read-only access to the Team's Projects' Boards, Tasks, and PR statuses.
_Avoid_: Stakeholder, Guest (Guest Mode / Guest Session — not a Team Role)

**Invite**:
A pending offer to join a Team at a chosen Role. **Email** invites are addressed to an email and redeemed when the auth email matches, or the invitee may claim (`claimed_by`) so an Owner/Admin can confirm (ADR 0002/0003). **Open** invites (`kind = open`) have no email binding — any signed-in non-member may redeem until revoke/expire; the invite stays pending and records `redeem_count` (ADR 0019). Delivery is copy-link first (ADR 0002); email-kind invites may also trigger best-effort outbound mail via Edge Function `send-team-invite` (Resend) when secrets are configured. States: pending, accepted, expired, revoked. Expiry is chosen at creation: 1 day, 7 days, 30 days, or never.
_Avoid_: Auth magic link (different mechanism), Project invite, treating Resend as required for invite redeem

### Awareness

**Author**:
The user who created the Task (`author_id`), or who currently holds that field after a transfer. Must be the Team Owner or a Member when set; a user who later leaves the Team stays Author until the field is changed. Auto-enrolled as a Watcher when set; may Unwatch. Losing Author does not auto-remove Watch.
_Avoid_: reporter, creator (UI copy may say “created by”; the domain term is Author)

**Assignee**:
The user currently responsible for executing the Task (`assignee_id`), if any. Distinct from the Contributor Role — Contributors may edit any Task; Assignee is an optional person field. Must be the Team Owner or a Member when set; a user who later leaves the Team stays Assignee until the field is changed. Auto-enrolled as a Watcher when set; may Unwatch. Losing Assignee does not auto-remove Watch. Clearing the Assignee (no replacement) always-on notifies the previous Assignee and fans out to Watchers.
_Avoid_: executor, owner (Owner is the Team Owner), responsible (too vague)

**Watch**:
A personal subscription by a user to a Task so they receive Notifications for a broadened Jira-like set of Task events (field edits and Comments included; not archive/restore, git fields, custom fields, or Task type). Author and Assignee are auto-enrolled when set; creating a Comment also auto-enrolls the commenter as a Watcher (editing a Comment does not); Mentionees are not auto-enrolled by Mention alone. Manual Unwatch sticks while the user remains Author or Assignee — auto-enroll runs again only when Author/Assignee is set again (including transfer/reassign onto them) or when they create a Comment. Any Team Owner or Member who can view the Task (including Viewer) may Watch or Unwatch themselves. Owner, Admin, Manager, and Contributor may add or remove Watches for any other Team Member who can view the Task (including Viewer); Viewer may only manage their own. Watch is independent of always-on person-field and Mention Notifications. Watchers on a Task may be shown as a list (e.g. avatars) for awareness. When the user leaves or is removed from the Team, their Watches on that Team's Projects' Tasks are deleted. Guest Mode uses the same Watcher kinds and auto-enroll rules inside the sandbox (no multi-user manage).
_Avoid_: follow, subscribe, favorite, activity (Activity is the Task drawer feed from `activity_log`)

**Watcher**:
A user who has a Watch on a Task. Watcher Notifications reach only current Team Owners and Members.
_Avoid_: subscriber, follower

**Mention**:
An explicit structured reference to a single Team Owner or Member (including Viewer) inside a Task Description or Comment. Only users who can already view the Task may be Mentionees — not users outside the Team. Group Mentions (`everyone`, whole Roles) are out of scope. Free-text that looks like `@Name` without a structured reference is not a Mention. Always-on awareness: creates a Notification for the Mentionee, independent of Watch. Does not auto-enroll a Watch — Mentionee stays unwatched unless they already Watch, become Author/Assignee, or comment (Comment auto-enrolls Watch). On create or edit, only Mentionees newly added relative to the previous body receive a Notification; Mentionees who remain unchanged across an edit are not re-notified. Removing a Mentionee and adding them again later counts as new. Multiple Mentions of the same Mentionee in one save produce one Notification. Opening a Mention Notification opens the Task; Comment Mentions also target that Comment. If a Mentionee later leaves the Team, the structured reference may remain in the body as a stale Mention (shown without resolving to a current Member) and must not trigger new Notifications until they are a Team Owner or Member again. Resolved by user id, not by a free-text handle. Distinct from a plain Comment Watcher Notification — Mentions stay always-on to the Mentionee. The actor is never notified for Mentions they create (including self-Mention).
_Avoid_: tag, ping, @user (UI syntax only), @everyone

**Mentionee**:
The user targeted by a Mention.
_Avoid_: mentioned user, tagged user

**Notification**:
An in-app inbox item addressed to one user about a Task event. Watcher kinds: status change, Board move, priority change, deadline change, Assignee set/reassign/clear, Author change, Subtask created or closed on a Parent Task the user Watches (`subtask_change`), Comment, title change, description change, Labels change, Estimate change, Sprint membership change. Always-on kinds (independent of Watch): assignment to the new Assignee, Assignee reassign or clear to the previous Assignee (`assignee_change`), Author transfer to the new Author, and Mention to the Mentionee. On person-field changes, Watchers also receive the corresponding Watcher kind; a recipient who would get both always-on and Watcher delivery for the same change gets a single Notification row. A Comment that also adds Mentions notifies Mentionees with `mention` only (no separate `comment` for them); other Watchers receive `comment`. Editing a Comment creates no Watcher Notification and does not auto-enroll Watch. A Description save that also adds Mentions notifies Mentionees with `mention` only; other Watchers receive `description_change`. Auto-enroll Watch on Comment runs only when a Comment is created, not when it is edited. A Board move that also remaps status produces one `board_move` Notification (status included in context), not a separate `status_change`. A single Task save that changes several fields produces one Notification per changed kind (not one summary row). Never created for the actor of the change. Created by the database together with the change, whatever made it (app, MCP, GitHub merge sync — ADR 0039); a Task created already assigned notifies its Assignee. Watcher kinds are not created for archive/restore, git fields, custom fields, or Task type. Global inbox with optional Project filter; unread until opened; bell in AppChrome opens a recent preview sheet; full history/search lives on `/notifications`. Delivered via Realtime to the recipient for badge/sheet freshness. Not email or push in the MVP. Read Notifications older than 30 days may be purged. Unread Notifications may be kept for up to 90 days, then deleted. UI soft-caps the sheet and paginates the page. Leaving a Team does not delete existing Notification rows for that Team's Projects; opening one without access fails safely and may still mark read. Distinct from Activity (per-Task drawer history shared by all viewers).
_Avoid_: alert, toast (transient UI only), activity event

### Navigation

**Destination**:
A place in the app a user can go to: a page or a section within a page (for example Project settings → Labels). Has one canonical address, a name, search keywords, and a visibility rule; hidden from users who cannot open it.
_Avoid_: tab, page, route (implementation senses), link

**Command**:
An action run from the command palette that changes something rather than going somewhere (Create Task, Toggle theme). Distinct from a Destination.
_Avoid_: action (too vague), shortcut
