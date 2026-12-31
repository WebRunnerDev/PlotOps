# GitHub API access through GitHub App user tokens

_Superseded in part by [ADR 0044](0044-github-token-pair-on-the-server.md): the token pair now lives on the server, encrypted, not in the browser session. The spike answers, the permissions and the switch below still hold._

ADR 0040 left the GitHub token at OAuth scope `repo read:user`: an OAuth App has nothing narrower that still reaches private repositories, so the token can write to every private repository of the user. A GitHub App user access token (`ghu_…`) is limited to what both the App and the user may do, and only in accounts where the App is installed. It expires after 8 h. This ADR records the spike (TASK-180) and the parts that ship before the switch.

## Spike answers

- **Supabase's GitHub provider works with the App's OAuth credentials.** The App's client id and secret go where the OAuth App's are (Dashboard → Authentication → Providers → GitHub). GitHub serves both from the same `login/oauth/authorize` and `access_token` endpoints. After the exchange Supabase calls `GET /user` and `GET /user/emails`, and fails the sign-in when either fails, so the App needs the account permission **Email addresses: read**. GitHub ignores scopes for an App (`scope` only takes `offline_access`), so `repo read:user` stays harmless in `signInWithGitHub` during the switch.
- **Existing GitHub identities carry over.** Supabase stores the identity as `provider_id` = GitHub user `id` (`unique (provider_id, provider)`). That id belongs to the GitHub account, not to the OAuth App or GitHub App, so the next sign-in through the App finds the same `auth.identities` row and the same PlotOps user.
- **Supabase hands the refresh token over once and never refreshes it.** `provider_refresh_token` (`ghr_…`) appears on the session only right after the OAuth callback. Refreshing needs `client_id` + `client_secret` + the refresh token at `POST https://github.com/login/oauth/access_token`. Each refresh rotates the pair: the old refresh token and the old access token stop working. A spent or expired refresh token gets `bad_refresh_token`. Refresh tokens live 6 months.
- **Permissions the browser needs** (from GitHub's "Permissions required for GitHub Apps"):

    | Permission                      | Endpoints PlotOps calls                                                                                    |
    | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
    | Metadata: read                  | `GET /user/repos`, `GET /repos/{r}`, `GET /repos/{r}/collaborators` (Request review picker)                |
    | Pull requests: write            | list/read PRs, `POST /pulls`, `PATCH /pulls/{n}` (close, reopen), reviews (Approve), `requested_reviewers` |
    | Contents: **write**             | `PUT /pulls/{n}/merge` needs it; read covers commits and PR files                                          |
    | Checks: read                    | `GET /commits/{sha}/check-runs` (PR checks summary)                                                        |
    | Actions: read                   | workflow runs, run jobs, `GET /actions/jobs/{id}/logs` (job log download)                                  |
    | Email addresses: read (account) | `GET /user/emails`, needed by Supabase sign-in                                                             |

    TASK-180 assumed `contents: read`; merging from PlotOps (ADR 0022) needs `contents: write`. The webhook and backfill keep working with these, since they are a superset of what they use today (Pull requests, Contents read).

- **Repositories without the App lose GitHub features.** `GET /user/repos` lists only repositories where the App is installed, and every repository call elsewhere answers 404. Project Settings → Repositories already shows _App not installed_ with an install link (ADR 0035). The repository pickers in Create Project and Project Settings show a hint with the same link to users with an App token (added with ADR 0044).

## Decision

- _(Superseded by ADR 0044)_ **The refresh token stays in the browser session, next to the access token** (`src/features/auth/model/github-token.ts`, sessionStorage, ADR 0040). A server-side copy would survive the browser session and need its own table, for no gain: the refresh token is useless without the App's client secret, which only the Edge Function holds.
- _(Superseded by ADR 0044)_ **The `github-token-refresh` Edge Function** (`verify_jwt = true`) adds the client secret, rotates the pair and returns it. It hands back the new token only when `GET /user` with that token matches the caller's own linked GitHub identity, so a refresh token taken from another user's browser gives another PlotOps account nothing. Without `GITHUB_APP_CLIENT_ID` / `GITHUB_APP_CLIENT_SECRET` it answers `503 not_configured`. Rate limit: 30 per user per hour.
- _(Superseded by ADR 0044)_ **The browser refreshes 10 minutes before expiry**, and once more when a restored token gets `401`. A Web Lock lets one tab refresh at a time, and the new pair goes to the other tabs over the existing `BroadcastChannel`. A tab whose refresh token was already spent by another tab asks the other tabs for the new pair before it gives up and shows the reconnect prompt. A transient failure keeps the pair and retries after a minute.
- **Provider tokens never reach localStorage.** supabase-js saves the whole session, `provider_token` and `provider_refresh_token` included, until the next JWT refresh replaces it. The Supabase client now stores the session through `createProviderTokenFreeStorage` (`src/shared/api/auth-storage.ts`), which drops both fields on write and on read. The token store takes them from the in-memory `SIGNED_IN` session. This also closes that gap for the current OAuth `repo` token.
- **An OAuth App token keeps working unchanged.** It comes without a refresh token, so nothing is scheduled. Both kinds can be in use during the switch, and local development keeps its OAuth App (`docs/SUPABASE.md`).
- **The switch itself is a manual step**, in `docs/github-webhook-setup.md` §8. Until then production signs in through the OAuth App as before.

## Consequences

- After the switch a stolen access token is good for at most 8 h and only in repositories where the App is installed. Merge still needs `contents: write`, so such a token can still push to those repositories through the Git Data API.
- Raising the App's permissions makes every installation owner accept the new set. Until they do, the installation keeps the old permissions, and PR writes there fail with 403.
- Users who signed in through the OAuth App keep its `repo` token until it is gone (browser closed, ADR 0040). The OAuth App can be deleted once nobody needs it, which also revokes those tokens.
