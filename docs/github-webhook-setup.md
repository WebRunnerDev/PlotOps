# GitHub App → `github-webhook` setup (Admin)

One-time setup for PlotOps Task sync on PR merge. Free on public repos + Supabase Free. Aimed at a single Admin for a small team (~5).

Does **not** feed CI/CD — only keeps Task Git links in sync with PRs and moves Tasks when their PRs merge into the Board Base branch. A Project can hold several Repositories (ADR 0035); install the App on each of them.

## Prerequisites

- PlotOps Supabase project: `ijcelrdcygzyzhcijkhe`
- Edge Function `github-webhook` deployed
- Project(s) in PlotOps with the repo(s) added under Project Settings → Repositories (`project_repositories`)

## 1. Webhook secret

Generate a long random secret (e.g. `openssl rand -hex 32`). You will paste the **same** value in:

1. Supabase Edge Function secrets as `GITHUB_WEBHOOK_SECRET`
2. GitHub App webhook secret

```bash
# From repo root, after supabase login + link:
npx supabase secrets set GITHUB_WEBHOOK_SECRET="<your-secret>" --project-ref ijcelrdcygzyzhcijkhe
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically to Edge Functions.

## 2. Deploy the function

The release deploys every Edge Function after the migrations ([`docs/SUPABASE.md`](SUPABASE.md#edge-functions)). By hand, for a hotfix:

```bash
npx supabase functions deploy github-webhook --project-ref ijcelrdcygzyzhcijkhe
```

Confirm `verify_jwt = false` is pinned in [`supabase/config.toml`](../supabase/config.toml) under `[functions.github-webhook]`.

**Webhook URL:**

```text
https://ijcelrdcygzyzhcijkhe.supabase.co/functions/v1/github-webhook
```

## 3. Create the GitHub App

1. GitHub → organization **Settings → Developer settings → GitHub Apps → New GitHub App** (under the organization, so the App does not depend on one person's account). The name must be unique on GitHub and becomes the slug in `github.com/apps/<slug>`.
2. **Homepage URL:** `https://plotops.webrunner.dev`. Callback and Setup URL stay empty: the App does not sign users in.
3. **Webhook URL:** the URL above
4. **Webhook secret:** same as `GITHUB_WEBHOOK_SECRET`. Supabase shows only a digest of a secret, so to change it generate a new value and set it in both places; delete any repository-level webhook on the same URL, which would keep failing with `401`.
5. **Permissions:** Repository → **Pull requests** (Read-only) and **Contents** (Read-only). Contents is needed for the `Create` event and for the backfill to list branches.
6. **Subscribe to events:** `Pull request`, `Create`, `Push`
7. **Where can this GitHub App be installed:** **Any account**. PlotOps users link repositories from their own accounts and organizations; with _Only on this account_ nobody else can install it.
8. Create the App, then install it (below).

### Installing the App on a Repository

The App sees only the repositories it is installed on. An installation belongs to the GitHub account that owns the repository (a user or an organization), not to a PlotOps user, so one installation serves every Project that links that repository.

- **Who:** an owner of that GitHub account. An organization member who is not an owner gets **Request** instead of **Install**; the App arrives once an owner approves.
- **How:** App page → **Install App**, or the **Install GitHub App** link that Project Settings → Repositories shows next to _App not installed_ (`github.com/apps/<slug>/installations/new`). Pick the account, choose **Only select repositories**, tick the repositories linked in PlotOps, **Install**.
- **Check:** Project Settings → Repositories shows _App installed_. Repositories in several accounts need one installation per account.

## 4. Smoke test

1. In PlotOps, link a Task to a branch/PR on that repo, or just push a branch with the task key (e.g. `TASK-12-login`) — the webhook then creates the Git link itself. A PR whose title or body names the key works too.
2. Open a PR into the Board’s **Base branch** for that repo and merge it on GitHub.
3. Within a few seconds the Task should move (once **every** PR on it is merged — see below) to the Board’s **merge target column** (Project Settings → Boards → _After a PR merges, move the task to_; default: last column); another open browser on the Board should see the card move via Realtime. With _Don’t move_, only the PR badge turns merged.
4. Task activity should show actor **GitHub** with the PR change (and the status change when the Task moved).

### If nothing moves

- Supabase Dashboard → Edge Functions → `github-webhook` → Logs; look for `reason`:

| `reason`            | Meaning                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `invalid_signature` | `GITHUB_WEBHOOK_SECRET` and the App secret differ                                                      |
| `no_project`        | No Repository with this GitHub repo id (`project_repositories.github_repo_id`) — add it to the Project |
| `no_task`           | No Task matched by PR number, branch, or a task key in the head ref, PR title or PR body               |
| `dismissed`         | Someone unlinked this PR / branch from the Task by hand — auto-link leaves it alone                    |
| `already_linked`    | `create` for a branch one of the Task's Git links already holds                                        |
| `wrong_base`        | PR merged into a branch other than the Board’s Base branch for this Repository; the Task waits         |
| `pending_prs`       | This PR is merged, but other PRs on the Task are still open                                            |
| `already_synced`    | Redelivery of a merge already applied                                                                  |

- Confirm the PR base branch equals the Base branch of the Task’s Board for **that** Repository (Project Settings → Boards).
- Confirm the App is installed on that repository.

## 5. App status

Project Settings → Repositories shows, per Repository, whether the App is installed and links to its install page. The browser cannot ask GitHub this with the user's OAuth token, so the `github-app-status` Edge Function signs an App JWT and calls `GET /repos/{owner}/{repo}/installation`.

1. GitHub App settings → **Private keys → Generate a private key** (`.pem`, PKCS#1 is fine).
2. Set the secrets (never `VITE_*`):

    ```bash
    npx supabase secrets set GITHUB_APP_ID="<App ID>" --project-ref ijcelrdcygzyzhcijkhe
    npx supabase secrets set GITHUB_APP_PRIVATE_KEY="$(cat plotops.private-key.pem)" --project-ref ijcelrdcygzyzhcijkhe
    # Optional — otherwise read from GET /app:
    npx supabase secrets set GITHUB_APP_SLUG="<app-slug>" --project-ref ijcelrdcygzyzhcijkhe
    ```

3. Deploy: `npx supabase functions deploy github-app-status --project-ref ijcelrdcygzyzhcijkhe` (`verify_jwt = true`).

Without the secrets, or when GitHub rejects the App JWT (log `reason: app_auth_failed`), every Repository shows _App status unavailable_; the page keeps working. Callers only see Repositories of Projects in their Teams (RLS); 120 requests per user per hour.

## Matching

1. **Repository first.** `repository.id` from the payload → `project_repositories.github_repo_id` → Project. The id survives repo renames.
2. **Tasks**, within that Repository’s Git links: `(repository, pr_number)` → `(repository, branch)` → a task key anywhere in the head branch, PR title or PR body, case-insensitive (`TASK-12-login`, `user/foo-TASK-12`, `TASK-12: Fix login`). One event can match several Tasks: a PR naming `TASK-1` and `TASK-2` links to both. Equal PR numbers in two Repositories never collide. Key extraction is shared with the app (`supabase/functions/_shared/domain/task-key.ts`).
3. **Auto-link** (ADR 0036: several Git links per Task per Repository). When no Git link of the matched Task holds this PR (or, for `create`, this branch), a new one is added: head branch + PR on `opened`, `reopened` and `closed`; branch only on `create`. A PR opened later from a branch-only Git link joins it; a second PR from an already linked branch gets its own Git link. Existing Git links are never overwritten, and a repeated event updates the row it created (`unique (task_id, repository_id, pr_number)`). Activity shows _Linked automatically by key TASK-12_ (`metadata.auto_link.key`).
4. **Manual unlink wins.** When a person removes a branch or PR from a Git link, `task_git_link_dismissals` remembers it (a trigger on `task_git_links`, only for signed-in users). Auto-link never brings that branch / PR back to that Task (`dismissed`). Linking it again by hand (or Undo) lifts the dismissal.

## Merge rule

A Task moves to its Board’s merge target column only when **every** Git link with a PR is merged into its Board × Repository Base branch:

- Every Git link counts, including several in one Repository.
- PRs closed without merge and branch-only Git links do not count. Closing the last open PR without merge can therefore complete the set and move the Task.
- To take a PR out of the count (forgotten, or one that only mentions the key), unlink it in the drawer: the unlink is remembered and auto-link does not bring it back.
- A PR merged elsewhere (`wrong_base`) keeps the Task waiting.
- Each merge records the PR change in activity; the status change and notifications come with the event that completes the set.

## Behaviour summary

| Event                                                        | Result                                                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `pull_request` opened                                        | Match Task → Git link `pr_state=open` (auto-link if needed); no column change                                              |
| `pull_request` closed + merged into Board × Repo Base branch | Git link `pr_state=merged` + activity; when all PRs are merged → merge target column (default last column; none = no move) |
| `pull_request` closed + merged into another branch           | `wrong_base` log, nothing written                                                                                          |
| `pull_request` closed + not merged                           | Git link `pr_state=closed`; moves the Task only if the remaining PRs are all merged                                        |
| `pull_request` reopened                                      | Git link `pr_state=open` only (no column change)                                                                           |
| `create` (ref_type=branch)                                   | Branch-only Git link on each Task whose key is in the branch name and that has no Git link there                           |
| `push`                                                       | 200 no-op                                                                                                                  |
| No matching Repository/Task, conflict, wrong base            | 200 + log (no GitHub retry storm)                                                                                          |
| Bad HMAC                                                     | 401                                                                                                                        |

## 6. Backfill

Branches and PRs that existed before the App or the Repository was connected never sent an event. The `github-backfill` Edge Function fetches them: it signs an App JWT, takes an installation token scoped to the repository, lists open PRs (up to 300) and branches (up to 1000), and replays the ones that refer to a Task through the same sync as the webhook, with the same rules (no overwrite, no relink after a manual unlink).

- **When:** the refresh button in the drawer's GitHub block (every Repository of the Project), and right after a Repository is connected in Project Settings.
- **Who:** editors of the Project (`can_edit_tasks`); 30 requests per user per hour.
- **Secrets:** the same `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` as App status.
- **Deploy:** `npx supabase functions deploy github-backfill --project-ref ijcelrdcygzyzhcijkhe` (`verify_jwt = true`).

The answer lists each Repository as `synced`, `not_installed` (no installation, so no token) or `unavailable` (GitHub failed).

## 7. Verified Repository links (BUG-163)

The webhook and backfill send a repository's branches and PRs to every Project that links its `github_repo_id`. Linking is therefore gated: a signed-in client can insert a `project_repositories` row (Project Settings or Create Project) only for a repository GitHub has confirmed the caller can reach.

- **Verify:** before linking, the app calls the `verify-github-repositories` Edge Function with the caller's GitHub token and the repository ids and names. The function calls `GET /repos/{full_name}` with that token (never the App's) and requires the same repository id. A private repository passes when GitHub shows it to the caller; a public one needs push, maintain or admin rights, since anyone can read it. Each confirmed repository is written to `github_repository_verifications` (service role only); the token is not stored.
- **Link:** a trigger on `project_repositories` refuses a client insert (`42501`, hint `github_repository_unverified`) without the caller's own verification from the last 15 minutes, and takes the name, URL, default branch and visibility from it rather than from the client. Clients hold no UPDATE grant, so a linked row cannot be pointed at another repository.
- **Who:** any signed-in user may verify; linking still needs Admin+ (`can_manage_project_settings`). 60 requests per user per hour.
- **Deploy:** `npx supabase functions deploy verify-github-repositories --project-ref ijcelrdcygzyzhcijkhe` (`verify_jwt = true`). The release deploys it with the rest; until it is live in prod, nobody can link a Repository.

## 8. Sign-in through the App (TASK-180)

Moves "Sign in with GitHub" from the OAuth App (`repo` scope, every private repository) to this GitHub App, so the browser holds an App user token limited to the App's permissions and installed repositories ([ADR 0041](adr/0041-github-app-user-tokens.md)). The code for it ships ahead; nothing changes until the steps below.

GitHub renamed parts of the App settings in 2026; the names below are the new ones.

1. **Permissions** (App settings → Permissions & events). Repository: **Pull requests** Read and write, **Contents** Read and write (merge), **Checks** Read, **Actions** Read, **Metadata** Read. Account: **Email addresses** Read (Supabase sign-in fails without it). Save; every installation owner gets a request to accept the new permissions, and PR writes in an installation fail with 403 until they do.
2. **OAuth** (App settings):
    - **General → Identifying and authorizing users → Redirect URI** (formerly "Callback URL"): `https://ijcelrdcygzyzhcijkhe.supabase.co/auth/v1/callback`
    - In the same section, **Request user authorization (OAuth) during installation**: unchecked. Sign-in starts in PlotOps, not at the installation.
    - **Optional features → User-to-server token expiration**: opted in. Opted out, GitHub issues no refresh token, tokens never expire and PlotOps stores nothing.
    - **Client secret:** generate a new one. It is not in the About block of the General page; look under **Credentials**, where the private keys are (**Key pairs**). The exact place is not confirmed.
3. **Edge Function secrets.** The client id and secret are the App's; the encryption key is a new random value that goes straight into the secrets and is kept nowhere else ([ADR 0044](adr/0044-github-token-pair-on-the-server.md)):

    ```bash
    npx supabase secrets set GITHUB_APP_CLIENT_ID="Iv23..." GITHUB_APP_CLIENT_SECRET="<secret>" --project-ref ijcelrdcygzyzhcijkhe
    npx supabase secrets set GITHUB_TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)" --project-ref ijcelrdcygzyzhcijkhe
    ```

    Set the key **before** step 4. Without it the function answers `503 not_configured`, the pair of a sign-in is not stored, and that user has to reconnect after 8 hours.

4. **Supabase Dashboard → Authentication → Providers → GitHub:** replace Client ID and Client Secret with the App's. Keep the OAuth App's values somewhere safe until step 6.
5. **Smoke test:** sign in with GitHub in a fresh browser profile. The sign-in keeps the same PlotOps account. Then check that branches, PRs and CI/CD load for a repository where the App is installed, and that Merge and Request review work. Network shows one `github-token-refresh` call right after the sign-in, answered `{ "saved": true }`. In DevTools → Application → Local Storage, `sb-…-auth-token` holds no `provider_token`; Session Storage `plotops_github_provider_token` holds a `ghu_` token and no `refreshToken`. Then close the browser, open PlotOps again, and also sign out and in: GitHub works each time without a reconnect. To check refresh without waiting 8 h, set `access_expires_at` of your own row in `github_user_tokens` to `now()` in the SQL editor and open PlotOps in a new browser session: the token in Session Storage is a new one.
6. **Rollback:** put the OAuth App's credentials back into the Supabase GitHub provider. App tokens already issued keep working until they expire. Once the switch holds, delete the OAuth App (GitHub → Developer settings → OAuth Apps), which also revokes its remaining `repo` tokens.

Logs: Supabase Dashboard → Edge Functions → `github-token-refresh`; no line carries a token.

| `reason`                       | Meaning                                                                                                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `refresh_rejected`             | GitHub refused the stored refresh token (expired, revoked, already spent). The pair is deleted and the user reconnects. |
| `github_token_endpoint_failed` | GitHub is down, or `detail` is `incorrect_client_credentials`: the client secret here is wrong. The pair is kept.       |
| `github_account_mismatch`      | The refresh token belongs to another GitHub account than the caller's. The pair is deleted.                             |
| `rotated_pair_not_stored`      | GitHub refreshed the pair but the database did not take it. The user reconnects within 8 h.                             |
| `stored_pair_unreadable`       | The encryption key changed since the pair was stored. The user reconnects.                                              |
| `encryption_key_malformed`     | `GITHUB_TOKEN_ENCRYPTION_KEY` is not 32 bytes in base64; the feature is off.                                            |
