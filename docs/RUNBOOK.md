# Ops runbook

What to do when production needs a hand. Most procedures already live next to the thing they
operate; this page says which one to open, and holds the one that had no home: secret rotation.

Production is one Supabase project (ref `ijcelrdcygzyzhcijkhe`), the frontend Worker
`plotops-web` and the MCP Worker `plotops-mcp`. Every push to `main` backs the database up to R2,
pushes migrations, then deploys Edge Functions, the MCP Worker and the frontend
([SUPABASE.md](SUPABASE.md#remote-plotops-cloud)). A hand step below is for when that pipeline
cannot fix the problem in time.

## A release broke something

| What broke                    | Do                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The UI                        | Roll the frontend back to the previous deployment: [CLOUDFLARE.md → Rollback](CLOUDFLARE.md#rollback). The next release deploys `main` again, so revert or fix on `dev` first.                                                                                                                                                         |
| An Edge Function              | Fix forward and release; between releases deploy the one function by hand: [SUPABASE.md → Edge Functions](SUPABASE.md#edge-functions) (`supabase functions deploy <name>`), then run the `edge-deploy-check` command there.                                                                                                            |
| The MCP Worker                | `npx wrangler rollback --config workers/mcp/wrangler.toml`, or a hotfix with `npm run mcp:deploy`: [MCP.md → Deploy the Worker](MCP.md#2-deploy-the-worker).                                                                                                                                                                           |
| A migration (schema or data)  | Migrations are not reversed. Write a new migration that undoes the change and release it. Rows a migration or backfill destroyed come back from the backup taken just before it: [BACKUPS.md → Recover some rows](BACKUPS.md#2a-recover-some-rows-a-bad-migration-or-a-bad-backfill).                                                  |
| Migration history out of sync | `npm run db:status` compares local and remote history (read-only). Mark versions with `supabase migration repair` only as [BACKUPS.md → Full restore](BACKUPS.md#2b-full-restore-the-production-database-is-lost) describes; `db push` by hand only on an explicit human ask ([SUPABASE.md](SUPABASE.md#emergency-laptop-link--push)). |

## The database is lost

[BACKUPS.md → Restore](BACKUPS.md#restore): download and decrypt the latest R2 dump with the
offline age key, then the full restore. What a dump does not hold (Storage files, pg_cron jobs,
Edge Function secrets, Auth settings) is listed under
[Not covered](BACKUPS.md#not-covered). Take a fresh backup first when the old database is still
up: `gh workflow run db-backup.yml`.

## Rotate a secret

Rotate on a leak, when someone with access leaves, or when a provider asks. The order is the same
for each: make the new value, set it where the table says, check, then revoke the old one. Never
put a secret in a `VITE_*` variable: those are built into the public bundle.

| Secret                                                            | Lives in                                                                                          | Make a new one                                                                                                                                      | Check it works                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `SUPABASE_ACCESS_TOKEN`                                           | GitHub environment `production`                                                                   | Supabase → Account → Access Tokens                                                                                                                  | `gh workflow run db-backup.yml` goes green                                                                               |
| `SUPABASE_DB_PASSWORD`                                            | GitHub environment `production`; your local `db:link`                                             | Supabase → Project Settings → Database → Reset database password                                                                                    | `gh workflow run db-backup.yml` goes green; locally re-run `npm run db:link`                                             |
| `CLOUDFLARE_API_TOKEN`                                            | GitHub environments `production` and `preview` (one token each)                                   | Cloudflare → API Tokens, template "Edit Cloudflare Workers", this account only ([CLOUDFLARE.md](CLOUDFLARE.md#1-github-secrets-and-variables))      | `production`: the next release's `deploy-web` and `deploy-mcp`; `preview`: re-run a PR's `web-preview`                   |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                        | GitHub environment `production`                                                                   | Cloudflare → R2 → Manage API tokens, Object Read & Write on `plotops-db-backups` only ([BACKUPS.md](BACKUPS.md))                                    | `gh workflow run db-backup.yml` goes green and a new `manual/` object appears                                            |
| age key pair (`BACKUP_AGE_RECIPIENT` and the offline private key) | GitHub variable (public key); offline (private key)                                               | `age-keygen`; store the private key in two places first ([BACKUPS.md](BACKUPS.md))                                                                  | Run a manual backup and decrypt it with the new key. Keep the old private key until every old dump has expired (30 days) |
| `RELEASE_PLEASE_TOKEN`                                            | GitHub environment `release` ([RELEASING.md](RELEASING.md))                                       | GitHub → Settings → Developer settings → fine-grained token, as RELEASING.md describes                                                              | The next `dev` → `main` merge opens or updates the release PR                                                            |
| `GITHUB_WEBHOOK_SECRET`                                           | Edge Function secrets and the GitHub App's webhook settings (same value)                          | `openssl rand -hex 32` ([github-webhook-setup.md](github-webhook-setup.md#1-webhook-secret))                                                        | GitHub App → Advanced → Recent deliveries: redeliver one, it answers 200, not `401 invalid_signature`                    |
| `GITHUB_APP_PRIVATE_KEY`                                          | Edge Function secrets                                                                             | GitHub App → General → Private keys → Generate ([github-webhook-setup.md](github-webhook-setup.md#5-app-status))                                    | Project Settings → Repositories shows the App status, not _App status unavailable_; then delete the old key on GitHub    |
| `GITHUB_APP_CLIENT_SECRET`                                        | Edge Function secrets                                                                             | GitHub App → General → Client secrets ([github-webhook-setup.md](github-webhook-setup.md#8-sign-in-through-the-app-task-180))                       | Sign out and sign in with GitHub; then delete the old client secret on GitHub                                            |
| `TURNSTILE_SECRET_KEY` and the Auth CAPTCHA secret                | Edge Function secrets; Supabase → Authentication → Bot and Abuse Protection                       | Cloudflare → Turnstile → the widget → Rotate secret key ([SUPABASE.md](SUPABASE.md#turnstile-captcha-auth-hardening))                               | Sign up with email in a private window                                                                                   |
| `RESEND_API_KEY`                                                  | Edge Function secrets (unset today: invite email is off)                                          | Resend → API Keys                                                                                                                                   | Send an email-kind Team invite                                                                                           |
| MCP Worker `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`             | `wrangler secret put … --config workers/mcp/wrangler.toml` ([MCP.md](MCP.md#2-deploy-the-worker)) | These are public values; change them only when the project or its publishable key changes, together with the `VITE_SUPABASE_*` repository variables | Call a tool from an MCP client                                                                                           |

Edge Function secrets are set with
`npx supabase secrets set NAME="value" --project-ref ijcelrdcygzyzhcijkhe`; functions read them on
the next request, no deploy needed. `npm run secrets:check:edge` then confirms no name is missing
([SUPABASE.md → Edge Function secrets](SUPABASE.md#edge-function-secrets)).

`SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_ANON_KEY` inside Edge Functions are set by Supabase:
rotating the project's API keys in the dashboard changes them for the functions too.
