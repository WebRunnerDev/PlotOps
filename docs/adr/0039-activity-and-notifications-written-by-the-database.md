# Activity and Notification fan-out are written by the database

After each Task write the app's React hook diffed the fields, inserted the `activity_log` row, ran about ten `plan*Notification` planners and called the `create_*notifications*` RPCs. The shared RPCs that other writers use (`change_task_status`, `update_task_details`, `create_task`, `add_task_comment`, `persist_task_moves`) wrote neither, and the GitHub webhook re-implemented part of it. An agent that closed, reassigned or commented with a Mention through MCP produced no Watcher, Assignee or Mentionee Notification and no Activity row (contrary to ADR 0010, 0027, 0034); a tab closed mid-mutation lost the fan-out; every new Notification kind had to be added in two or three places. This is issue #422 (audit ARCH-1).

## Decision

The same pattern as `task_status_changes` (ADR 0037): the database records what happened, whatever made the write.

- **`tasks_record_activity`** (after insert / update on `tasks`, `security definer`) diffs `OLD` / `NEW` and, in the write's transaction:
    - writes the Activity row (`action = 'task_updated'`, same `changes` shape as before: title, type, priority, deadline, bodiless description, estimate, Epic, status, Assignee, Board; column, Board and person names are snapshots);
    - fans out the Notification kinds the app sent: `status_change` or one coalesced `board_move` (ADR 0013), `title_change`, `priority_change`, `deadline_change`, `description_change`, `assignment` / `assignee_change` / `author_change` with the always-on dedupe (ADR 0027, 0028), `subtask_change` on the Parent (created, closed on entering Done, linked by `set_task_parent`);
    - restoring from archive logs `archived true → false`; archiving stays logged by `archive_tasks`.
    - New: a Task created already assigned to someone else sends them `assignment`.
- **`task_comments_notify`** (after insert / body update on `task_comments`) sends `mention` to new Mentionees and, on create only, `comment` to the other Watchers (ADR 0029).
- **Mentions are extracted in SQL** (`extract_mentionee_ids`): the structured TipTap node `<span data-type="mention" data-id="…">`, any attribute order, uuid ids only. This supersedes ADR 0014's rejection of a database parse: it is the same structured-reference rule the client applied, and without it MCP Mentions never notify. Free-text `@Name` is still not a Mention; the new-only delta, participant check and actor exclusion are unchanged.
- **One save stays one Activity row.** `record_task_activity` appends to the Task's row of the same statement and actor; `update_task_details` and `replace_task_labels` add their Labels and Git link (branch / PR) changes to it.
- **Who acted.** A signed-in user is the actor (`source: app`, never notified). The service role is the GitHub webhook (`source: github_webhook`, no actor, everyone notified). Writes with neither — migrations, SQL-console maintenance — record nothing.
- **The client writes neither.** The `create_*notifications*` RPCs are dropped, the planners deleted; the hook only invalidates the Activity query after a write. The webhook logs only its PR / branch rows (they carry `auto_link`); the move it makes is logged and fanned out by the trigger. The `activity_log` insert policy stays: the invoker RPCs for Subtasks, Task Links and archive still log their own rows under the caller's RLS.
- **Guest Mode** has one user, who is always the actor, so it creates no Notifications; it is unchanged.

## Consequences

- A failure in the fan-out now fails the write instead of being swallowed. The trigger only reads rows the write already touched and inserts into tables with no user-facing constraints, and pgTAP covers every path (`task_activity_and_notifications_test.sql`).
- Board moves of Subtasks along with their Parent, column deletes and `set_task_parent` from another Board are now logged and notified like any other move.
- Labels, Estimate and Sprint membership Notifications (ADR 0027) were never emitted by the app and still are not; they are now one trigger branch each.
- Rollout: browser tabs opened before the release call dropped RPCs (failures are swallowed) and may double-log Activity until reloaded. The GitHub webhook must be redeployed with the release, or its moves get a second Activity row while it still runs the old code.
