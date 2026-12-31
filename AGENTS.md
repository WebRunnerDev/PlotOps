# Agent notes

## Agent skills

### Feature audit

Personal (User) Cursor skill — lives with your other agent skills:

- Skill: `~/.agents/skills/feature-audit/`
- Command: `/audit <path>` → `~/.cursor/commands/audit.md`

Delivers findings as PlotOps tasks (`create_task` via the `plotops` MCP), not local files.
Copy that skill folder to other PCs (or Settings Sync) to use at home.

### Issue tracker

PlotOps itself (project PlotOps, boards DEV and Bugs) via the `plotops` MCP server. Task key in
the branch, every commit and the PR title. GitHub Issues only for reports from outside people;
triage moves them into PlotOps. See `docs/agents/issue-tracker.md`.

### Triage labels

`needs-triage` is the DEV board's `inbox` column; `needs-info`, `ready-for-agent`, `ready-for-human`
and `wontfix` are PlotOps project labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

### Review patterns

After a `/code-review` summary, check each finding against `docs/review-patterns.md`.
Type already listed: count +1, add the PR and file to "Where". New type: new row, count 1.
Type seen a second time: write a rule and commit it with the fix: ESLint if mechanical (its
message says what to do instead), else the header comment of the module it concerns; only a
cross-cutting convention goes under "Code invariants" here. List it in the PR under
«К сведению»; the user drops it at review if it is wrong.

### Releases

Feature PRs go into `dev`; `dev` → `main` is merged with a merge commit (not squash), and
each such merge with feat/fix commits releases automatically. When a PR changes something
users notice, add a bilingual (EN + RU) note file to `src/features/whats-new/upcoming/`
(format in its README). See `docs/RELEASING.md`.

## Code invariants

- A pgTAP fixture reused for another case gets a `set_config` alias named for that case.
- Every pgTAP assertion goes red when the code under test is broken. A refused call is proved by `throws_ok` alone: its subtransaction rolls back, so a state check after it always passes.
- RPC exception text names Roles as `CONTEXT.md` does (`Contributor+`, `Manager+`).
- A Role check on a column fires `before insert or update of` it: an RLS INSERT policy and the table-wide INSERT grant never check the column.
- A test title states exactly the case it asserts; a rule over several inputs gets one case per input (`it.each`).
- A test that reads source text asserts something that must be there before any `not.toMatch` on the same text, and a `not.toMatch` reads every file the code may sit in: an empty slice or a file the code has left always passes.
- A test case sets up every state it reads and passes in any order (`--sequence.shuffle.tests`): one that needs a module fresh re-imports it after `vi.resetModules()` (`vi.doMock` for a package from `node_modules`), never counts on running first.
- A flag that skips the next event (a click after a drag, a blur when a picker opens) is armed only when that event is sure to come, and cleared by the same gesture: one left armed swallows a later, real event.
- A selected or open item is marked by more than a fill close to the hover fill: a check, an edge or a clearly stronger fill, plus `aria-pressed` or `aria-selected`.
- A pure function (no React, query client or store) goes in its feature's `lib/`; `model/` holds hooks, stores and query wiring.
- A check with a named helper (`can_manage_team_members` in SQL, `isWaitingQuery` in TS) is called by that name wherever its sibling check is, not written out inline.
- A component reads a lookup once into a local (`const selected = list.find(…)`, `const locale = appLocale()`) and uses that local everywhere in the render.
- A ternary or `??` chain whose cases one plainer expression already maps is written as that expression: `options.values[field] ?? []`, not `field === "label" ? labels : (options.values[field] ?? [])`.
- Export only what another file imports (a test counts); a type that only spells out its module's own signature stays local. No lint catches this: `import-x/no-unused-modules` needs an `.eslintrc`.
- A commit or PR text states a cause or a user-visible effect as fact only when a test or a run on the base branch showed it; otherwise it says "likely".
