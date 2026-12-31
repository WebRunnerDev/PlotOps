# The GitHub App token pair is stored on the server, encrypted

The GitHub token lived for one browser session (ADR 0040), and ADR 0041 kept the GitHub App refresh token there too. Closing the browser or signing out of PlotOps therefore ended the GitHub connection, and getting it back took a full redirect through GitHub. This is TASK-379. It supersedes the parts of ADR 0041 about where the pair lives and who refreshes it.

## Decision

- **The server keeps the whole pair**, in `public.github_user_tokens`, one row per user. A refresh kills the previous access token as well, so a store of refresh tokens alone would make every device that opens PlotOps disconnect the others. The `github-token-refresh` Edge Function hands out the stored access token while it has more than 10 minutes left and refreshes only after that. The browser gets the access token, never the refresh token.
- **The browser** sends the pair once, right after the GitHub sign-in, because Supabase hands `provider_refresh_token` over only then. Until the server confirms, the refresh token stays in memory; it is not written to any storage. A tab without a token asks the other tabs, then the server, and shows the reconnect prompt only after both had nothing or 5 seconds passed; a token that comes later is still taken. A refresh token that a previous build left in sessionStorage is moved to the server and removed.
- **A token GitHub refuses is replaced, not just dropped.** The browser checks a restored token once with `GET /user`, because a stored token still looks valid after the user revoked the App. On a 401, there or in a CI/CD request, it names the refused token to the server, which then refreshes instead of returning it again. A replacement refused within a minute waits for the next minute, so tokens are not spent in a loop.
- **AES-256-GCM, key only in the Edge Function secrets** (`GITHUB_TOKEN_ENCRYPTION_KEY`, 32 random bytes). Each write takes a new random nonce. The user id and the identity id are authenticated with the ciphertext, so a row copied to another user does not open. Database dumps (BACKUPS.md) hold ciphertext only. There is no key rotation: a new key makes the stored pairs unreadable and users reconnect once.
- **Only the service role reaches the table.** RLS is on without a policy, and `anon` and `authenticated` hold no grant (pgTAP).
- **The row hangs on the GitHub identity**: `identity_id` references `auth.identities` with `on delete cascade`. `unlinkIdentity` goes from the browser straight to Supabase Auth, so no code of ours runs then; the foreign key deletes the pair anyway, on account deletion too, and refuses a save that arrives after the unlink. A trigger would do the first but not the last.
- **Ownership is checked twice.** On save, `GET /user` with the access token must return the caller's linked GitHub account. That proves nothing about the refresh token sent next to it, so after every refresh the new access token is checked the same way before it is handed out (`owner_verified`). A stolen refresh token saved next to one's own access token yields nothing. A 401 at that check counts as a refused token: it is refreshed.
- **A pair whose access token is already dead never replaces a stored one.** It may be a late resend of a pair that a refresh has spent; it is stored only when there is no row.
- **One refresh at a time, without a transaction open over the call to GitHub.** The refresher claims the row with one conditional UPDATE that replaces `version` and sets a 30 s lease. Others poll for up to 12 s. Every later write names the version it saw, so a refresher that lost the row to a new sign-in or an unlink changes nothing.
- **The new pair is written before anything else** once GitHub answers, with retries.
- **Only `bad_refresh_token` deletes a pair.** An outage, a timeout or a wrong client secret keeps it and releases the claim. The browser retries after a minute.
- **OAuth clients are refused.** An access token issued to an MCP client carries `client_id` and could otherwise be traded for the user's GitHub token.
- **Off until configured.** Without the App credentials or the key the function answers `503 not_configured`, and the browser behaves as before this change. The key is a feature of its own in `scripts/edge-secrets.ts`, because production already has the App's client id and secret and "half set" would fail the release check.

An OAuth App token has no refresh token: it is not stored, not refreshed and still lives for one browser session.

## Trade-off

- **A stolen PlotOps session now yields a GitHub token.** Before, an attacker with someone's PlotOps session (not their open tab) got no GitHub access. Now that session can ask for an access token for as long as the connection lives. The token is limited to the App's permissions, which include writing code (`contents: write`), and to the repositories where the App is installed. Supabase sessions sit in localStorage, so an XSS that ADR 0040 kept to an open tab reaches this too. We accept it for a connection that survives the browser; the enforced CSP (ADR 0040) and App tokens instead of the `repo` scope (ADR 0041) are what bound it.
- **Signing out of PlotOps does not disconnect GitHub.** That is the point of the change. To end the connection: Settings → Disconnect GitHub, or revoke the App on GitHub.
- **Database plus Edge Function secrets together open every pair.** Either one alone does not.

## Consequences

- A crash between GitHub's answer and the write, or a timeout after GitHub had already refreshed, loses the pair: the stored refresh token is spent, the next refresh is rejected, and the user reconnects. GitHub offers no way to ask again.
- When one device refreshes, the others hold a dead token until their own timer fires, up to about 15 seconds later, until they wake from sleep, or until a CI/CD request gets a 401.
- A pair whose first save failed is lost if the user signs out, reloads or closes the tab before a retry succeeds.
- After a database restore from a backup the pairs in it are mostly spent; those users reconnect.
