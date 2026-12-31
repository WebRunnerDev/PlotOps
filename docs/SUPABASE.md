# Supabase (PlotOps)

Remote project ref: **ijcelrdcygzyzhcijkhe**.

**Production broke, or a secret leaked:** [`docs/RUNBOOK.md`](RUNBOOK.md).

Migrations live in `supabase/migrations/`. They are **not** applied by `npm run dev`.

| Target             | How                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| **Local Docker**   | `npm run db:start` / `npm run db:reset` → Postgres on `127.0.0.1`                                  |
| **Remote PlotOps** | **CI/CD** — GitHub Actions on `main` runs `supabase db push`, then triggers Cloudflare (see below) |

**Rule for agents and local work:** create and verify migrations against Docker only. Commit the SQL files. Do **not** run `npm run db:push`, `supabase db push`, or Supabase MCP `apply_migration` against remote unless the human explicitly asks for an emergency/manual apply.

Decision record: [`docs/adr/0016-migrations-via-ci.md`](adr/0016-migrations-via-ci.md).

**MCP / Auth OAuth 2.1 server:** local Docker enables `[auth.oauth_server]` in `config.toml` (consent path `/oauth/consent`, dynamic client registration). Hosted PlotOps must enable the same toggle in the Auth dashboard — see [`docs/MCP.md`](MCP.md). Do not enable this against any other Supabase project.

## Local stack (default for schema work)

Requires [Docker Desktop](https://docs.docker.com/desktop/) running.

```bash
npm run db:start          # first run pulls images; applies all migrations
# copy API URL + anon/publishable key from the printed status into .env.local:
#   VITE_SUPABASE_URL=http://127.0.0.1:54321
#   VITE_SUPABASE_PUBLISHABLE_KEY=<anon key>
npm run dev               # Vite prefers .env.local over .env → hits local DB
```

After adding a migration:

```bash
npm run db:new -- <name>  # or: npx supabase migration new <name>
# edit supabase/migrations/<timestamp>_<name>.sql
npm run db:reset          # wipe local DB, re-run all migrations + [db.seed] sql_paths
```

A new migration must sort after the newest one in the base branch: `db reset` applies files in any order, but `db push` on `main` refuses a file older than the last migration in prod. The `supabase-migrate-check` PR gate runs [`scripts/migration-order-check.ts`](../scripts/migration-order-check.ts) for this; `npm run db:check-order` runs it against `origin/dev` (`git fetch` first). If a branch sat open while newer migrations landed, rename its file with a fresh timestamp (`npm run db:new -- <name>`, then move the SQL over).

A migration that can lose data or break the running app (drops or renames a table, column or function, `TRUNCATE`, a column's type) fails the PR check until a person puts the `destructive-ok` label on the PR. After any migration run `npm run db:types` and commit both files: the PR check compares them with the schema.

Keep remote credentials in `.env`. Use `.env.local` only while developing against Docker (both are gitignored). Delete or rename `.env.local` to point the app back at remote.

| Command                        | Purpose                           |
| ------------------------------ | --------------------------------- |
| `npm run db:start`             | Start local Supabase (Docker)     |
| `npm run db:stop`              | Stop local stack                  |
| `npm run db:reset`             | Reset local DB from migrations    |
| `npm run db:local-status`      | Print local URL/keys              |
| `npm run db:advisors`          | Security Advisor (local Docker)   |
| `npm run db:advisors:remote`   | Security Advisor (linked remote)  |
| `npm run db:new -- <name>`     | Create a new migration file       |
| `npm run db:check-order`       | New migrations sort after dev's   |
| `npm run db:check-destructive` | New migrations that can lose data |

### Local GitHub OAuth

Remote PlotOps already has GitHub in the cloud Dashboard. Local Auth does **not** reuse that — you need a second GitHub OAuth App.

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
    - Homepage URL: `http://127.0.0.1:5173`
    - Authorization callback URL: `http://127.0.0.1:54321/auth/v1/callback`  
      (local GoTrue, **not** the Vite origin and not the remote `*.supabase.co` callback)
2. Copy Client ID and generate a Client Secret.
3. Add to root `.env` (gitignored; CLI reads these when starting local stack):

```env
SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID=Ov23...
SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET=ghp_or_oauth_secret...
```

4. Restart local stack so GoTrue picks up secrets:

```bash
npm run db:stop
npm run db:start
```

5. Keep `.env.local` pointing at `http://127.0.0.1:54321`, then `npm run dev` → Sign in with GitHub.

Scopes used by the app: `repo read:user` (see `signInWithGitHub`). A local OAuth App is fine even after prod signs in through the GitHub App ([ADR 0041](adr/0041-github-app-user-tokens.md)): its tokens do not expire, so nothing is refreshed. Without this setup, use email/password, Google (if configured), on local or remove `.env.local` to hit remote.

### Local Google OAuth

Remote PlotOps already has Google in the cloud Dashboard. Local Auth does **not** reuse that — you need a second Google OAuth client.

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients/create) → **Web application**
    - Authorized JavaScript origins: `http://127.0.0.1:5173`
    - Authorized redirect URIs: `http://127.0.0.1:54321/auth/v1/callback`  
      (local GoTrue, **not** the Vite origin and not the remote `*.supabase.co` callback)
2. Copy Client ID and Client Secret.
3. Add to root `.env` (gitignored; CLI reads these when starting local stack):

```env
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=....apps.googleusercontent.com
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=GOCSPX-...
```

4. Restart local stack so GoTrue picks up secrets:

```bash
npm run db:stop
npm run db:start
```

5. Keep `.env.local` pointing at `http://127.0.0.1:54321`, then `npm run dev` → Sign in with Google.

If local Google fails nonce validation, set `skip_nonce_check = true` under `[auth.external.google]` in `supabase/config.toml`. Without this setup, use GitHub/email on local or remove `.env.local` to hit remote.

### Turnstile CAPTCHA (auth hardening)

Email/password sign-in and sign-up pass a Turnstile token to GoTrue when configured; `resendSignupConfirmation` accepts one too (GoTrue checks `/resend`; it checks `/recover` as well, though the app has no password-reset form). Email invite sends verify a token in the `send-team-invite` Edge Function (see below). OAuth and Guest demo are unchanged.

| Layer              | Config                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Remote PlotOps** | Dashboard → **Authentication → Bot and Abuse Protection** → Turnstile secret. Match rate limits / password policy in Dashboard → **Authentication → Rate Limits** and password settings (mirror `supabase/config.toml`). |
| **SPA**            | `VITE_TURNSTILE_SITE_KEY` in `.env` / production env (publishable site key). Widget is omitted when unset.                                                                                                               |
| **Local GoTrue**   | `[auth.captcha]` in `supabase/config.toml` + `SUPABASE_AUTH_CAPTCHA_SECRET` in root `.env`. Restart stack after changes.                                                                                                 |
| **Invite emails**  | Edge secret `TURNSTILE_SECRET_KEY` (same Turnstile widget secret). When set, `send-team-invite` rejects sends without a valid token (`403 captcha_failed`).                                                              |

**Local testing without a Cloudflare account:** Cloudflare [dummy keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) always pass verification:

```env
VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA
SUPABASE_AUTH_CAPTCHA_SECRET=1x0000000000000000000000000000000AA
```

To develop without CAPTCHA locally, set `[auth.captcha] enabled = false` in `config.toml` and omit `VITE_TURNSTILE_SITE_KEY`.

## Remote (PlotOps cloud)

Schema changes reach remote via **GitHub Actions** after the migration file is merged to `main`. Day-to-day development should not push schema from a workstation. The same pipeline then deploys Edge Functions, the MCP Worker and the frontend (see [Edge Functions](#edge-functions)).

### CI/CD workflows

| Workflow                                                                                          | Trigger                       | What it does                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`.github/workflows/supabase-migrate-check.yml`](../.github/workflows/supabase-migrate-check.yml) | `pull_request`                | New migrations must sort after the base branch's latest (`scripts/migration-order-check.ts`), then local Docker: `supabase start` + `db reset` when `supabase/migrations/**` (etc.) change; **Security Advisor** (`db advisors --local --fail-on error`). Check name: **`supabase-migrate-check`**.                                                                                                                                   |
| [`.github/workflows/supabase-migrate.yml`](../.github/workflows/supabase-migrate.yml)             | `push` to `main` (every push) | `supabase link`, R2 backup, **Security Advisor** baseline on linked remote, `db push` to PlotOps (job **`migrate`**); then Edge Functions, the MCP Worker and the frontend Worker (`deploy-web`). The `security-advisor` job reruns the advisor after the push and fails on any ERROR finding, marking which ones this release added ([`scripts/advisor-report.ts`](../scripts/advisor-report.ts)); it does not hold back the deploy. |

### One-time GitHub setup

Prod secrets live in the GitHub **environment `production`** (Settings → Environments), never at
repository level: a repository secret can be read by a workflow pushed to any branch, while an
environment secret only reaches jobs that run from the environment's allowed branches
(`main`, plus `dev` for the scheduled backup, see [BACKUPS.md](BACKUPS.md)). The `migrate` job
additionally runs only on `main`.

| Name                    | Kind     | Where to get it                                                                                                         |
| ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN` | secret   | [Supabase Account → Access Tokens](https://supabase.com/dashboard/account/tokens); scope it to this project if possible |
| `SUPABASE_DB_PASSWORD`  | secret   | Project Settings → Database → Database password                                                                         |
| `SUPABASE_PROJECT_ID`   | variable | `ijcelrdcygzyzhcijkhe` (PlotOps ref)                                                                                    |
| `CLOUDFLARE_API_TOKEN`  | secret   | Cloudflare "Edit Cloudflare Workers" token; `deploy-mcp` and `deploy-web` ([CLOUDFLARE.md](CLOUDFLARE.md))              |
| `CLOUDFLARE_ACCOUNT_ID` | variable | Cloudflare account id (optional when the token reaches one account)                                                     |

The frontend build reads the public repository variables `VITE_SUPABASE_URL`,
`VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_TURNSTILE_SITE_KEY`; PR previews use the environment
`preview` ([CLOUDFLARE.md](CLOUDFLARE.md#1-github-secrets-and-variables)). The R2 backup variables
and secrets are listed in [BACKUPS.md](BACKUPS.md). `RELEASE_PLEASE_TOKEN`
lives in a separate environment `release` (`main` only), see [RELEASING.md](RELEASING.md).

Rulesets on `main` and `dev` require the status check **`supabase-migrate-check`** before merge.

### Cloudflare: migrations before frontend

The frontend is the Worker `plotops-web` (Workers with static assets; it replaced Cloudflare Pages).
It has no Git integration in Cloudflare: the only production deploy is the `deploy-web` job, which
needs `migrate`, so the UI never runs ahead of the schema. Setup, the cutover from Pages, PR
previews, Workers Logs and rollback: [CLOUDFLARE.md](CLOUDFLARE.md).

### Emergency laptop link / push

Optional one-time link (status / emergency only):

```bash
npx supabase login
npm run db:link
# enter database password from Supabase Dashboard → Project Settings → Database
```

`db:link` writes `supabase/.temp/project-ref` (gitignored). Re-run only if you clone the repo on a new machine.

| Command             | Purpose                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| `npm run db:status` | Compare local vs remote migration history (read-only)                                |
| `npm run db:push`   | **Emergency only** — apply pending migrations to remote; requires explicit human ask |

## MCP + two projects

Supabase MCP is account-scoped, not project-scoped. Agents must use **project_id = `ijcelrdcygzyzhcijkhe`** for this repo (see `.cursor/rules/plotops.mdc`). No need to unbind/rebind MCP when switching repos — only pass the correct ref.

Do **not** use MCP `apply_migration` (or equivalent) to change PlotOps remote schema as part of normal feature work — same rule as `db:push`. Prefer local Docker + commit; let CI apply remote. If MCP cannot access PlotOps for read-only checks, use Dashboard SQL Editor or CLI `db:status` — not a silent push.

## Auth (email signup + confirm)

Local (`supabase/config.toml`): `auth.email.enable_confirmations = true`, `site_url` / redirect URLs point at Vite (`:5173`).

**Remote Dashboard (required — not applied by migrations):**

1. Authentication → Providers → Email → enable **Confirm email**
2. Authentication → URL Configuration → add app origins to **Redirect URLs** (local Vite + production), and set **Site URL** to the production origin

Without Confirm email ON remotely, `signUp` returns a session immediately and the check-email UI never appears.

## Guest Mode (product vs local Docker)

**Product “Try demo”** starts a client-side Guest Session (`features/guest-mode`) with a TypeScript/JSON seed in `sessionStorage`. It does **not** sign into a shared Supabase account and makes zero Auth/DB/Realtime calls. See ADR 0018.

**Optional local Docker SQL seed** below remains for full-stack / RLS experiments only. It is **not** the product Guest path. Do not wire app code to demo credentials.

On every `npm run db:reset`, `[db.seed]` runs:

1. `supabase/seed.sql` — local-only demo auth user + `profiles` row
2. `supabase/seed-guest-dataset.sql` — Team, Projects, boards/columns, ~15 tasks, sprints, activity, comments, watchers, notifications
3. `supabase/seed-e2e-auth.sql` — two Auth users + shared Team/Project/Task for multi-user Playwright (see **Auth e2e harness** below)

| Field    | Value                                                      |
| -------- | ---------------------------------------------------------- |
| User id  | `a0000000-0000-4000-8000-000000000001` (local seed only)   |
| Email    | `demo@plotops.app`                                         |
| Password | `PlotopsDemo1` (**local-only** — documented, not a secret) |
| Team id  | `b0000000-0000-4000-8000-000000000001` (PlotOps Demo Team) |

**Dataset shape (fixed UUIDs in `seed-guest-dataset.sql`):**

| Entity   | Count / notes                                                     |
| -------- | ----------------------------------------------------------------- |
| Team     | 1 — guest is `owner_id` (no `team_members` row required)          |
| Projects | 2 — `PlotOps Demo` (fake `github_*`) + `Marketing Site` (no repo) |
| Boards   | 1 Main per project (project insert trigger) + default columns     |
| Tasks    | 15 — labels, priority, assignee, branch/PR where useful           |
| Sprints  | active “Sprint 14 — Demo Launch” + draft “Sprint 15 — Polish”     |
| Extras   | activity_log, comments, watchers, a few inbox notifications       |

There are no `VITE_GUEST_*` product env vars. Local seed credentials are for optional manual password sign-in against Docker only.

### Auth e2e harness (Playwright, local Supabase)

Multi-user Watch e2e (#255+) needs Team Members on one Project (A Owner, B Viewer, C Contributor for Mentionee vs Watcher). Default `npm run test:e2e` does **not** start Docker or hit Supabase — Auth specs **skip** unless `E2E_AUTH=1`. In CI the `e2e (signed in)` job runs them on its own local stack.

| Field       | Value                                                  |
| ----------- | ------------------------------------------------------ |
| User A id   | `c0000000-0000-4000-8000-000000000001` (Team Owner)    |
| User A      | `e2e-a@plotops.app` / `PlotopsE2eA1`                   |
| User B id   | `c0000000-0000-4000-8000-000000000002` (Viewer)        |
| User B      | `e2e-b@plotops.app` / `PlotopsE2eB1`                   |
| User C id   | `c0000000-0000-4000-8000-000000000003` (Contributor)   |
| User C      | `e2e-c@plotops.app` / `PlotopsE2eC1`                   |
| Team        | `c0000000-0000-4000-8000-000000000010` (E2E Auth Team) |
| Project     | `c0000000-0000-4000-8000-000000000020` (`e2e-auth`)    |
| Shared Task | `TASK-1` (id `c0000000-0000-4000-8000-000000000030`)   |

**Start env + seed**

```bash
npm run db:start          # if not already running
npm run db:reset          # migrations + seed.sql + guest dataset + seed-e2e-auth.sql
```

Point the app at local GoTrue (`.env.local`):

```bash
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<anon/publishable from npm run db:local-status>
```

CAPTCHA: either omit `VITE_TURNSTILE_SITE_KEY` and set `[auth.captcha] enabled = false` in `config.toml` (restart stack), **or** use Cloudflare always-pass dummies (see Turnstile section above). Password sign-in in Playwright needs GoTrue and the SPA to agree.

**Run Auth smoke (Chromium)**

```bash
npm run build             # embeds VITE_* — rebuild after changing .env.local
npm run test:e2e:auth     # E2E_AUTH=1 → e2e/auth-*.spec.ts (core flows, Watchers, Mentions, Team member dialogs, session; list in e2e/README.md)
# or against Vite: E2E_AUTH=1 E2E_USE_DEV=true npx playwright test e2e/auth-*.spec.ts --project=chromium
```

Helpers: `e2e/helpers/auth-harness.ts` (`signInAs`, `createAuthBrowserPair`, `openAuthSharedTaskDrawer`, manage-Watchers helpers).

| Situation                                      | Expected                                                   |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `E2E_AUTH` unset (Guest e2e)                   | Auth specs **skip**; Guest suite stays green               |
| `E2E_AUTH=1` but Docker/seed/env wrong         | Spec **fails** (do not skip) — fix local Auth env          |
| Production PlotOps remote / real OAuth secrets | **Out of scope** for this harness — local email users only |

Do **not** paste `seed-e2e-auth.sql` into the PlotOps remote. CI must never seed Auth e2e users against production.

### Remote one-time seed (ops / not product)

CI / `supabase db push` must **never** run seed against production. Product Guest Mode does not use a remote shared demo account. If a historical remote `demo@` user still exists, leave it (ops/manual deletion is out of band); the app no longer signs into it.

1. **Auth user (optional, local-parity experiments):** Dashboard → Authentication → Users → Add user, or Admin API. Prefer UUID `a0000000-0000-4000-8000-000000000001` and email `demo@plotops.app` only if you intentionally mirror Docker seed rows remotely.
2. **Profile:** ensure `public.profiles` has a complete row for that user (trigger on signup usually does; otherwise upsert username/first/last like `seed.sql`).
3. **App tables:** SQL Editor → paste and run all of [`supabase/seed-guest-dataset.sql`](../supabase/seed-guest-dataset.sql). It is idempotent on the fixed team id (skips if already present). Do **not** paste `seed.sql` auth inserts into remote unless you know you need them — prefer Dashboard/Admin for `auth.users`.
4. **Reseed:** delete the demo team (`b0000000-0000-4000-8000-000000000001`) or wipe only guest rows, then re-run `seed-guest-dataset.sql`. Never `db reset` remote.

## Edge Functions

Functions live under `supabase/functions/`. Every push to `main` deploys all of them: the `deploy-functions` job in [`supabase-migrate`](../.github/workflows/supabase-migrate.yml) runs after `migrate` succeeds (schema first, then the code that reads it) and calls `supabase functions deploy` with no names, so `verify_jwt` and the import map come from `config.toml`. It then runs [`scripts/edge-deploy-check.ts`](../scripts/edge-deploy-check.ts): every function must be listed `ACTIVE` with the same `verify_jwt`, and answer a CORS preflight from a foreign Origin with 403 (it booted). A failed migration means no deploy.

The `npx supabase functions deploy <name> --project-ref ijcelrdcygzyzhcijkhe` commands below are for a hotfix between releases. Check prod by hand with:

```bash
npx supabase functions list --project-ref ijcelrdcygzyzhcijkhe -o json \
  | node scripts/edge-deploy-check.ts --project-ref ijcelrdcygzyzhcijkhe
```

| Function               | JWT                        | Purpose                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `csp-report`           | Off (`verify_jwt = false`) | Logs CSP violation reports the browser sends (`report-to` / `report-uri` in `public/_headers`) — one JSON line per violation, nothing stored ([ADR 0040](adr/0040-github-token-per-browser-session-and-enforced-csp.md))                                                                                                                        |
| `github-app-status`    | On (`verify_jwt = true`)   | GitHub App installed? per Repository for Project Settings → Repositories — see [`docs/github-webhook-setup.md`](github-webhook-setup.md#5-app-status)                                                                                                                                                                                           |
| `github-backfill`      | On (`verify_jwt = true`)   | Auto-link open branches / PRs that carry a task key (drawer refresh, Repository connect) — see [`docs/github-webhook-setup.md`](github-webhook-setup.md#6-backfill)                                                                                                                                                                             |
| `github-token-refresh` | On (`verify_jwt = true`)   | Keeps a user's GitHub App token pair encrypted in `github_user_tokens` and hands out the current access token, refreshed when due; only to the owner of the linked GitHub identity ([ADR 0044](adr/0044-github-token-pair-on-the-server.md)) — see [`docs/github-webhook-setup.md`](github-webhook-setup.md#8-sign-in-through-the-app-task-180) |
| `github-webhook`       | Off (`verify_jwt = false`) | GitHub App PR merge → Task column sync — see [`docs/github-webhook-setup.md`](github-webhook-setup.md)                                                                                                                                                                                                                                          |
| `send-team-invite`     | On (`verify_jwt = true`)   | Best-effort Resend email for **email-kind** Team invites (copy-link remains primary)                                                                                                                                                                                                                                                            |

### Edge Function secrets

[`scripts/edge-secrets.ts`](../scripts/edge-secrets.ts) lists every secret the functions read, grouped by feature, as **required** or **optional** (optional: all set or all unset, never half). A test fails when a function reads a name the list does not have. Production today:

| Feature               | Secrets                                                                                                                  | Need                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase system       | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`                                                         | Required (set by Supabase)                                                                                                                         |
| GitHub webhook        | `GITHUB_WEBHOOK_SECRET`                                                                                                  | Required                                                                                                                                           |
| GitHub App API        | `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` — [setup](github-webhook-setup.md#5-app-status)                                | Required                                                                                                                                           |
| GitHub App slug       | `GITHUB_APP_SLUG`                                                                                                        | Optional                                                                                                                                           |
| GitHub App sign-in    | `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` — [setup](github-webhook-setup.md#8-sign-in-through-the-app-task-180) | Optional; set in production, used once sign-in moves to the App ([ADR 0041](adr/0041-github-app-user-tokens.md))                                   |
| GitHub token storage  | `GITHUB_TOKEN_ENCRYPTION_KEY` — [setup](github-webhook-setup.md#8-sign-in-through-the-app-task-180)                      | Optional, unset until just before sign-in moves to the App; without it nothing is stored ([ADR 0044](adr/0044-github-token-pair-on-the-server.md)) |
| Turnstile             | `TURNSTILE_SECRET_KEY`                                                                                                   | Required                                                                                                                                           |
| Extra CORS origins    | `CORS_ALLOWED_ORIGINS`                                                                                                   | Optional                                                                                                                                           |
| Invite email (Resend) | `RESEND_API_KEY`, `INVITE_FROM_EMAIL`, `INVITE_APP_ORIGIN`                                                               | Optional, **off** ([ADR 0038](adr/0038-invite-email-delivery-off.md))                                                                              |

Check: `npm run secrets:check:edge` (linked project; reads names only). The `edge-secrets` job in `supabase-migrate` runs the same check on every push to `main` and fails on a gap; it does not hold back the deploy. When a function starts reading a new secret, add it to the list and set it in prod before the release.

### `send-team-invite` (Resend)

**Off in production** ([ADR 0038](adr/0038-invite-email-delivery-off.md)): no Resend secrets are set, the function answers `{ skipped: true }` and the inviter is told to share the copied link. The setup below turns it on.

After `createTeamInvite` (email kind), the client invokes this function with the caller’s JWT. Open invites (`kind = open`) never call it.

**Secrets** (Dashboard → Edge Functions → Secrets, or CLI — never `VITE_*`):

| Secret                 | Required | Notes                                                                                                                                                                                                               |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`       | For send | [Resend](https://resend.com) API key. If unset, function returns `200` + `{ skipped: true }` and logs skip metadata only (never the invite URL/token).                                                              |
| `INVITE_FROM_EMAIL`    | For send | Verified Resend from address, e.g. `PlotOps <invites@yourdomain.com>`.                                                                                                                                              |
| `INVITE_APP_ORIGIN`    | For send | Canonical app origin for invite links (`https://app.example.com`). Required when Resend is configured — never taken from the SPA (phishing risk).                                                                   |
| `TURNSTILE_SECRET_KEY` | Prod     | Turnstile secret. When set, every send must carry a fresh `captchaToken` (action `invite`) verified via Cloudflare `siteverify`; otherwise `403 { error: "captcha_failed" }`. Unset → no CAPTCHA check (local dev). |

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are provided automatically to Edge Functions.

```bash
# Set secrets (PlotOps remote)
npx supabase secrets set RESEND_API_KEY="re_..." INVITE_FROM_EMAIL="PlotOps <invites@yourdomain.com>" INVITE_APP_ORIGIN="https://your-app.example" TURNSTILE_SECRET_KEY="0x..." --project-ref ijcelrdcygzyzhcijkhe

# Deploy
npx supabase functions deploy send-team-invite --project-ref ijcelrdcygzyzhcijkhe
```

**Local:** `npm run db:start` serves functions; omit Resend secrets to exercise the no-op path (invite still created + copy-link in UI). Confirm `verify_jwt = true` under `[functions.send-team-invite]` in `supabase/config.toml`.

**Auth:** caller must be able to `SELECT` the invite under RLS (`can_manage_team_members`). Only `kind = email` + `status = pending` are sent.

**Rate limit:** 30 sends / hour per user and 60 / hour per client IP → `429 { error: "rate_limited", retryAfterSec }`. Counted in Postgres (`public.consume_edge_rate_limit`, service-role only) so all Edge isolates share one window; falls back to a per-isolate in-memory window if the RPC is unavailable.

### Shared hardening (`supabase/functions/_shared`)

Both functions go through the same helpers:

- **Body:** read with a byte cap (`send-team-invite` 8 KiB, `github-webhook` 5 MiB) → `413 payload_too_large`; parsed and validated with zod → `400 invalid_json` / `400 invalid_body` (no zod issue details in the response).
- **CORS** (`cors.ts`): never `*`. Allowed origins are `https://plotops.webrunner.dev`, any `http://localhost:*` / `http://127.0.0.1:*`, plus the comma-separated `CORS_ALLOWED_ORIGINS` secret (e.g. preview deploys). Other origins get no `Access-Control-Allow-*` headers; their preflight is answered `403`.
- **Errors:** unexpected throws become `500 { error: "internal_error" }` — no stack or internal message leaves the function (the message is logged).
- **Webhook signature:** `X-Hub-Signature-256` is required and checked (HMAC SHA-256, constant-time) before the body is parsed; missing or wrong → `401 invalid_signature`.

zod resolves through each function's `deno.json` import map (`npm:zod`), and from `node_modules` under Vitest. Both must be the same version: after a dependency update, `npm run edge:sync` rewrites every `deno.json` and `deno.lock` from `package-lock.json` (Deno itself need not be installed).

## Migrations

- `supabase/migrations/20260710120000_create_projects.sql` — `projects` table, RLS, GitHub fields (idempotent)
- `supabase/migrations/20260710150000_create_profiles.sql` — `profiles` table, signup trigger, backfill for existing users
- `supabase/migrations/20260710160000_fix_profile_timestamps.sql` — adds missing `created_at` / `updated_at` on legacy `profiles` rows
- `supabase/migrations/20260710170000_repair_profile_triggers.sql` — drops broken triggers, repairs columns, recreates triggers
