# Playwright e2e

## Guest Mode (default CI)

```bash
npm run build
npm run test:e2e
```

Uses the client-side Guest Session (“Try demo”). No local Supabase required. CI sets placeholder `VITE_SUPABASE_*` values.

Guest Watch helpers: `e2e/helpers/guest-watch.ts`.

## Auth harness (local Supabase)

Multi-user Watch coverage against **local Docker Supabase** (A Owner, B Viewer, C Contributor). Specs under `e2e/auth-*.spec.ts` **skip** unless `E2E_AUTH=1`. CI runs them in the `e2e (signed in)` job (`ci.yml`).

Full setup: [docs/SUPABASE.md → Auth e2e harness](../docs/SUPABASE.md).

```bash
npm run db:reset
# .env.local → VITE_SUPABASE_URL=http://127.0.0.1:54321 + publishable key
npm run build
npm run test:e2e:auth
```

Helpers: `e2e/helpers/auth-harness.ts`. Specs:

- `auth-core-flows.spec.ts`: create a Task, drag it, start and complete a Sprint, accept a Team invite.
- `auth-harness.spec.ts`: two people open the shared Task.
- `auth-manage-watchers.spec.ts`: manage Watchers, the Viewer's limits.
- `auth-mentionee-dedupe.spec.ts`: one notification per person for a Mention.
- `auth-team-member-dialogs.spec.ts`: Remove, Make Owner and Leave ask first.
- `auth-description-slow-load.spec.ts`: a slow load does not wipe a Description.
- `auth-session-restore.spec.ts`: a saved session shows no sign-in form.
- `auth-github-restore.spec.ts`: GitHub comes back after a browser restart and a new sign-in.
- `auth-cross-tab-sign-out.spec.ts`: sign-out reaches the other tab.

New specs that write build their own throwaway Team (`runLocalSql`) and delete it. The Mention, Watcher and slow-load specs write to the seeded Task, so do not count on its Comments, Watchers or Description.
