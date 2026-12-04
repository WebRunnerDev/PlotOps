# Agent notes

## Agent skills

### Feature audit

Personal (User) Cursor skill — lives with your other agent skills:

- Skill: `~/.agents/skills/feature-audit/`
- Command: `/audit <path>` → `~/.cursor/commands/audit.md`

Delivers via GitHub Issues (`gh`), not local files. Copy that skill folder to
other PCs (or Settings Sync) to use at home.

### Issue tracker

GitHub Issues via `gh` (WebRunnerDev/PlotOps). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical roles map 1:1 to tracker labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

### Review patterns

After a `/code-review` summary, check each finding against `docs/review-patterns.md`.
Type already listed: count +1, add the PR and file to "Where". New type: new row, count 1.
Type seen a second time: propose a rule in the review report. A mechanical one goes into
ESLint (`eslint.config.js`); a convention goes as one line under "Code invariants" in this
file (create the section with its first rule). Only propose the rule, never add it yourself.

### Releases

Feature PRs go into `dev`; `dev` → `main` is merged with a merge commit (not squash), and
each such merge with feat/fix commits releases automatically. When a PR changes something
users notice, add a bilingual (EN + RU) note file to `src/features/whats-new/upcoming/`
(format in its README). See `docs/RELEASING.md`.

## Code invariants

- Confirm dialogs use `ConfirmDialog` from `src/shared/ui`, not a hand-rolled `AlertDialog` with its own state (ESLint rule to follow, #499).
- A pgTAP fixture reused for another case gets a `set_config` alias named for that case.
- Every pgTAP assertion goes red when the code under test is broken. A refused call is proved by `throws_ok` alone: its subtransaction rolls back, so a state check after it always passes.
- RPC exception text names Roles as `CONTEXT.md` does (`Contributor+`, `Manager+`).
