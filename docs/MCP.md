# PlotOps MCP server

Remote [Model Context Protocol](https://modelcontextprotocol.io) server so an MCP client (for example Grok Bot) can work with PlotOps the way a Jira MCP connector works with Jira: list Projects / Boards / Tasks / Labels / Sprints / Custom fields, read a Task with comments, activity and watchers, create, update, archive and restore Tasks, move status, write comments, Custom field values and Watches — **as the signed-in user**, with existing RLS.

v1 does **not** delete Tasks (archive them instead), manage Teams, run the Sprint lifecycle, manage Custom field definitions, or merge pull requests.

## Architecture

```
MCP client  --OAuth 2.1 (PKCE)-->  Supabase Auth (authorization server)
     |                                      |
     | Bearer access token                  | /oauth/consent in the PlotOps SPA
     v                                      v
Cloudflare Worker  --publishable key + user JWT-->  PostgREST / RPCs (RLS)
  Streamable HTTP /mcp
```

- **Resource server:** `workers/mcp` (Cloudflare Worker, Streamable HTTP JSON-RPC, MCP protocol `2025-06-18`).
- **Authorization server:** Supabase Auth OAuth 2.1 (`{VITE_SUPABASE_URL}/auth/v1`). Dynamic client registration is enabled locally in `supabase/config.toml`.
- **Consent UI:** PlotOps route `/oauth/consent` (`authorization_url_path`). Guests cannot grant access.
- **Data plane:** the Worker calls Supabase with the **publishable key** and the user's **access token**. The service role key is never used. Task writes go through `create_task`, `update_task_details`, `change_task_status`, `add_task_comment`, `assign_tasks_to_sprint` and `archive_tasks`, and the remaining writes (Labels, restore, comment edits, Custom field values, Watches) use the same table writes as the SPA, so the SPA and MCP share the same rules.

Protected-resource metadata (RFC 9728) is served at:

- `/.well-known/oauth-protected-resource`
- aliases under `/mcp` for clients that probe path-prefixed well-known URLs

Unauthenticated `/mcp` requests return `401` with `WWW-Authenticate: Bearer … resource_metadata=…`.

## Tools

| Tool                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `whoami`             | Signed-in user id, email, OAuth `client_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `list_projects`      | Projects the JWT can view                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `list_boards`        | Boards in a Project, including columns (`id`, `name`, `is_done`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `list_members`       | Team Owner + Team Members of the Project's Team (`user_id`, display `name`, `username`, `role`, `is_owner`) — the assignee / `@mention` set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `list_epics`         | `project_epics` RPC: Epics with progress; `include_archived` opt-in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `list_labels`        | A Project's Labels (`id`, `name`, `color`, `custom_color`) — the ids for `label_ids` / `label_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `create_label`       | Insert into `labels` with a preset `color` (Manager+, `labels_insert_managers`); an RLS refusal is returned as "Only Manager+ can create Labels"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `list_sprints`       | A Board's Sprints, newest first, 100 per call with `offset` (`id`, `name`, `state` = `draft` / `active` / `closed` / `canceled`, `starts_on`, `ends_on`). Read-only: Sprint lifecycle stays in the app                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `list_tasks`         | Filters: `project_id` / `board_id`, `status` (column id), `assignee_id` (`me` / `unassigned` / UUID), `parent_id` (Subtasks), `epic_id` (Epic members), `sprint_id` or `backlog` (no Sprint, Epics left out), `label_id`, `task_type`, `priority`, `q`. Archived Tasks only with `include_archived`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `get_task`           | Task + comments + labels (`task_id` or `task_key`) + relations: `parent`, `subtasks[]`, `epic`, `epic_tasks[]` (Epics only), `links[]` (`link_id`, `kind`, `relation` = `blocks` / `blocked_by` / `relates_to`, other `task`). `custom_fields[]` — the Custom fields whose `applies_to` holds the Task's type (`field_id`, `name`, `value`); `watchers[]` (`user_id`, `name`). `task.git_links[]` — one per branch / PR, several per Repository possible (ADR 0036). Archived Tasks only with `include_archived`                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `create_task`        | RPC: position, default type, auto-assign, `author_id = auth.uid()`; `label_ids`, `deadline` and `estimate` (Fibonacci, ADR 0020) are set inside the RPC, so a refused value creates nothing; a root Task needs Manager+; with optional `parent_id` it creates a Subtask, which needs Contributor+ (as `create_subtask`), inserted already linked and placed the way `set_task_parent` places a linked Task, so a refused link creates nothing (Subtask lands on the parent's Board, keeps its status in the parent's Board column with the same id and name, else the same name, else the same id, else the first column; joins the parent's open Sprint, or keeps its own Sprint on the parent's Board when the parent has none). With `parent_id`, `sprint_id` applies only when `board_id` is the parent's Board and the parent has no open Sprint, and a Contributor may pass only the parent's Sprint; returns the task like `get_task` |
| `update_task`        | Whitelisted fields via `update_task_details` (no author / git / PR); `estimate` is Fibonacci; `parent_id` (UUID or `null`) goes through `clear_task_parent` / `set_task_parent`; `sprint_id` (UUID, or `null` = Backlog) through `assign_tasks_to_sprint`, appended at the end of the Sprint — the Sprint guard keeps the app's rules (Manager+, Draft / Active Sprint on the Task's Board, not for Epics)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `change_status`      | Move to a column via `persist_task_moves` (Done-column gates apply)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `add_comment`        | Optional `parent_id` reply; author is the caller                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `update_comment`     | Edit the caller's own comment (`author_id` = caller, `task_comments_update_own`); body checked as TipTap HTML like `add_comment`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `delete_comment`     | Delete the caller's own comment only (`author_id` = caller), even for a Manager+ whom RLS would let delete others'                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `archive_task`       | `archive_tasks` RPC (up to 100 Tasks of one Project, Manager+): activity written server-side, Sprint membership cleared; a Parent Task with active Subtasks is refused unless they are archived in the same call                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `restore_task`       | As `restoreTaskRecord`: back on its Board, its column if the Board still has it (else the first column), at the end of the column, in the Backlog — not back into a Sprint, except a Subtask, which rejoins its Parent Task's open Sprint (`tasks_archive_guard`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `list_custom_fields` | A Project's Custom field definitions (`id`, `name`, `applies_to`, `position`); the system Description row is left out. Definitions are managed in Project Settings only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `set_custom_field`   | Write a value as `upsertTaskCustomFieldValue` does (trimmed; empty or `null` clears). A field whose `applies_to` excludes the Task's type is refused, not stored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `get_task_activity`  | `activity_log` as `fetchTaskActivity` reads it, newest first, optional `limit` (≤ 100): `actor` (`user_id`, `name`), `kind`, `changes[]` (`field`, `before`, `after`), `source` (`github_webhook` or `null`) and `auto_link_key` (as `parseMetadata`, so GitHub-driven rows are told from system rows), `created_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `watch_task`         | Watch as `addTaskWatch` (upsert into `task_watchers`); default the caller, `user_id` for another member — Contributor+ only (RLS, ADR 0029)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `unwatch_task`       | Remove a Watch as `removeTaskWatch`; default the caller, another member Contributor+ only. A removal RLS refuses is reported, not shown as done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `link_tasks`         | `create_task_link` RPC: `blocks` (directed, cycle-checked, Done gate) or `relates_to`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `unlink_tasks`       | `delete_task_link` RPC by `link_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**Rich text.** Descriptions and comments are TipTap HTML (the Notion-like editor in the task drawer), not Markdown. Tool schemas and the `initialize` instructions spell out the supported tags and the `mention` / `taskMention` span markup; Markdown-looking input without HTML tags is rejected with that hint so the agent retries in HTML. Plain prose is still accepted.

## What you must configure (hosted)

`config.toml` only affects **local Docker**. The hosted PlotOps project must be turned on in the Supabase dashboard.

### 1. Enable the Auth OAuth 2.1 server

Dashboard → **Authentication** → **OAuth Server** (or Auth settings for OAuth 2.1):

1. Enable the OAuth server.
2. Set the authorization / consent path to `/oauth/consent` (PlotOps origin, e.g. `https://plotops.webrunner.dev/oauth/consent`).
3. Enable **dynamic client registration** if you want MCP clients to register themselves (recommended for Grok Bot / generic MCP).
4. Confirm **Site URL** is the production origin (`https://plotops.webrunner.dev`).
5. Add Redirect URLs that cover the SPA:
    - `https://plotops.webrunner.dev/**`
    - `https://plotops.webrunner.dev/oauth/consent`
    - existing GitHub/Google callbacks unchanged

If the OAuth Server toggle is **missing on this plan**, stop — do not invent another authorization path in this repo. The fallback is personal API tokens (see [Fallback](#fallback-if-the-oauth-server-cannot-be-enabled)).

### 2. Deploy the Worker

Every push to `main` deploys the Worker: the `deploy-mcp` job in [`supabase-migrate`](../.github/workflows/supabase-migrate.yml) runs `npm run mcp:deploy` after `migrate` succeeds, with the `wrangler` version from `package-lock.json`. PRs bundle it with `npm run mcp:check` (`wrangler deploy --dry-run`, no credentials).

The job needs, in the GitHub environment `production`:

- secret `CLOUDFLARE_API_TOKEN`: a Cloudflare API token from the **Edit Cloudflare Workers** template, limited to the account that hosts `plotops-mcp`;
- variable `CLOUDFLARE_ACCOUNT_ID`: that account's id (optional when the token can reach only one account).

Without the token the job fails and says so. The Worker's own secrets below are set once with `wrangler secret put` and stay across deploys.

Logs: `[observability]` in `wrangler.toml` turns on Workers Logs (dashboard → Workers → `plotops-mcp` → Logs). A tool call that throws, such as a query on a column a migration dropped, is logged as `{ event: "mcp_tool_error", tool, method, message }`, without the call's arguments.

First setup or a hotfix by hand, from the repo root (Cloudflare account on the free Workers tier is enough):

```bash
# one-time: copy example and fill local values
cp workers/mcp/.dev.vars.example workers/mcp/.dev.vars

npx wrangler login
npx wrangler secret put SUPABASE_URL --config workers/mcp/wrangler.toml
# value: https://ijcelrdcygzyzhcijkhe.supabase.co  (PlotOps only — not another ref)

npx wrangler secret put SUPABASE_PUBLISHABLE_KEY --config workers/mcp/wrangler.toml
# the same publishable / anon key as VITE_SUPABASE_PUBLISHABLE_KEY
# never the service_role key

npm run mcp:deploy
```

Optional public override (custom domain or stable `workers.dev` URL) in `workers/mcp/wrangler.toml`:

```toml
[vars]
MCP_RESOURCE_URL = "https://plotops-mcp.<account>.workers.dev/mcp"
```

Local Worker against local Auth:

```bash
npm run db:start
npm run mcp:dev   # default http://127.0.0.1:8787
```

Set `SUPABASE_URL=http://127.0.0.1:54321` in `workers/mcp/.dev.vars`. The SPA consent page is still Vite (`http://127.0.0.1:5173/oauth/consent`); `additional_redirect_urls` already allows `http://127.0.0.1:5173/**`.

### 3. Add the MCP connector

MCP URL to paste into the client:

```
https://plotops-mcp.<account>.workers.dev/mcp
```

The client should:

1. GET `/.well-known/oauth-protected-resource`
2. Discover `{SUPABASE_URL}/auth/v1` as the authorization server
3. Register (DCR) if it has no client id
4. Authorization-code + PKCE → user signs in on PlotOps → `/oauth/consent`
5. Call `/mcp` with `Authorization: Bearer <access_token>` and `Accept: application/json, text/event-stream`

## Local Auth OAuth server

`supabase/config.toml`:

```toml
[auth.oauth_server]
enabled = true
authorization_url_path = "/oauth/consent"
allow_dynamic_registration = true
```

After changing it: `npm run db:stop && npm run db:start` (or `db:reset` when testing migrations).

## Security notes

- **No service role** in the Worker. RLS (`can_create_tasks`, `can_edit_tasks`, project visibility) is the authorization layer.
- **Token verification:** `auth.getClaims` verifies the ES256 signature against the project JWKS (cached per isolate), `exp`, `iss` (= `{SUPABASE_URL}/auth/v1`) and `role = authenticated` — no Auth round-trip per request. Legacy HS256 tokens fall back to `getUser`. Trade-off: a signed-out session stays usable until its access token expires (default 1 h); PostgREST accepts the same token for the same window.
- **Rate limits:** Cloudflare [Rate Limiting bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) in `wrangler.toml` — `MCP_IP_LIMITER` 120/min per IP, `MCP_USER_LIMITER` 60/min per user. Counters are per Cloudflare location and approximate (a few extra requests can slip through). If a binding is missing or errors, an in-memory per-isolate window with the same limits applies. No database work per request.
- **Audit log:** tool calls are logged via `log_mcp_action` into `mcp_action_log`; pg_cron job `mcp-action-log-retention` deletes rows older than 30 days nightly (03:17 UTC).
- **Body cap:** 256 KiB. List tools cap at 100 rows.
- **CORS:** reflects `Origin` (Bearer tokens, not cookies).
- **Task UPDATE:** `tasks_protect_system_columns` blocks `id` / `project_id` / `task_key` / `created_at`. Column-level `GRANT UPDATE` matches that whitelist. Git/PR data is not on `tasks` (multi-repo): it lives in `task_git_links`, one row per branch / PR of a Task in a Repository (ADR 0036). Editors can still change `author_id` and Git links through the SPA (`update_task_details`); MCP `update_task` does not send those fields.
- The access token is a normal user JWT. A malicious MCP client that extracts it can call PostgREST directly; RLS still applies. Do not treat MCP as a narrower grant than “this user”.

## Fallback if the OAuth server cannot be enabled

If hosted Auth cannot issue OAuth 2.1 tokens for third-party clients (plan, dashboard, or signing-key constraints), do **not** point the Worker at another Supabase project and do **not** mint JWTs with the service role.

Preferred fallback (not built in this change): **personal API tokens** stored hashed on `profiles` (or a dedicated table), presented as `Authorization: Bearer po_…`, exchanged by the Worker for the user's JWT via a security-definer RPC that only returns a short-lived user-scoped session. Same RLS, no service role on the Worker.

## Files

| Path                                                                          | Role                                           |
| ----------------------------------------------------------------------------- | ---------------------------------------------- |
| `workers/mcp/`                                                                | Worker source, `wrangler.toml`, tests          |
| `src/routes/oauth/consent.tsx`                                                | Consent page                                   |
| `supabase/migrations/20261103084757_mcp_task_rpcs_and_action_log.sql`         | RPCs, column lock, `mcp_action_log`            |
| `supabase/migrations/20261207120000_create_task_labels_deadline_estimate.sql` | `create_task` sets Labels, Deadline, Estimate  |
| `supabase/migrations/20261210120000_exception_texts_name_roles.sql`           | `create_task` with `parent_id` is Contributor+ |
| `docs/adr/0034-mcp-oauth-worker.md`                                           | Decision record                                |
