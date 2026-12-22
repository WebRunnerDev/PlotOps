# Cloudflare: frontend Worker, previews, logs

PlotOps runs as **two Cloudflare Workers** in one account:

| Worker        | Code           | Serves                                                    | Deployed by                      |
| ------------- | -------------- | --------------------------------------------------------- | -------------------------------- |
| `plotops-web` | `workers/web/` | the SPA (`dist/`) at `plotops.webrunner.dev`, PR previews | `deploy-web`, `web-preview` (CI) |
| `plotops-mcp` | `workers/mcp/` | the MCP server at its workers.dev URL ([MCP.md](MCP.md))  | `deploy-mcp` (CI)                |

`plotops-web` replaced the Cloudflare Pages project `plotops`. Pages has no request logs; a
Worker has Workers Logs. `run_worker_first` sends every request through the Worker, so every
request is an entry there (URL, status, outcome, the request's `cf` data). The script only passes the
request to the static assets and keeps two Pages answers (see its header comment):

```text
request ─▶ zone WAF (webrunner.dev) ─▶ plotops-web (src/index.ts) ─▶ env.ASSETS.fetch
                                         │                            ├─ public/_redirects (SPA rewrites)
                                         │                            ├─ public/_headers (CSP, HSTS, cache)
                                         │                            └─ 404.html for unknown paths
                                         └─ 307 → 308, 404 → Cache-Control: no-store
```

The zone's WAF rules run before the Worker, so a blocked request costs no invocation. Each request
that passes is one invocation: the free limit is 100,000 a day per account, prod has about 1,200.

**One flood takes down both Workers.** The limit is shared by every Worker in the account and
resets at 00:00 UTC. With `run_worker_first = true`, asset requests are invocations too, and past
the limit Cloudflare does not fall back to serving the static assets: `plotops-web` answers
**429** to every request, and `plotops-mcp` answers **Error 1027**, until 00:00 UTC. About 100,000
requests that get past the WAF, to either Worker, are enough. Two ways out, neither taken yet:

- **Workers Paid** ($5/month): no daily request cap.
- **`run_worker_first` only for non-asset paths** (a list of route patterns instead of `true`):
  requests for files in `dist/` are served without an invocation and do not count, but they also
  leave no entry in Workers Logs.

Release order stays as before: `supabase-migrate` deploys the frontend only after `migrate`
(`deploy-web`). `plotops-web` has no Git integration in Cloudflare, so nothing else deploys it.

## What the user sets up once (cutover)

Steps in order. Status: steps 1–3 were done on 2026-12-14 (the domain is on `plotops-web`,
workers.dev is off), and the PR of step 4.1 removed `trigger-cloudflare`. Left: deleting the
secret (4.1), steps 4.2–4.3, step 5 and the WAF rules.

### 1. GitHub secrets and variables

Repository **variables** (Settings → Secrets and variables → Actions → Variables), read by the
build in `deploy-web` and `web-preview`. They are public: the bundle ships them. Copy the values
from Pages → `plotops` → Settings → Variables and Secrets (Production):

| Variable                        | Value                                                    |
| ------------------------------- | -------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | `https://<project-ref>.supabase.co` of PlotOps           |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the publishable (anon) key                               |
| `VITE_TURNSTILE_SITE_KEY`       | the Turnstile site key (prod's bundle has one; required) |

Environment `production` already has what `deploy-web` needs, the same as `deploy-mcp`:
secret `CLOUDFLARE_API_TOKEN` ("Edit Cloudflare Workers" template, this account) and variable
`CLOUDFLARE_ACCOUNT_ID`. `deploy-web` fails and names whatever is missing.

### 2. First deploy, checked on workers.dev

The first release (`dev` → `main`) after this change runs `deploy-web`, which creates
`plotops-web` and deploys it to `https://plotops-web.<subdomain>.workers.dev`. The same run still
deploys Pages, which keeps serving the domain. To deploy without a release:
`gh workflow run supabase-migrate.yml --ref main` (it reruns the backup and `db push`, which has
nothing to apply).

Check the workers.dev URL; expected answers (since TASK-358 a prerendered page answers without
a trailing slash, where Pages redirected `/sign-in` to `/sign-in/`):

```bash
W=https://plotops-web.<subdomain>.workers.dev
for p in / /home /projects/x /sign-in /sign-in/ /definitely-not-a-route /404.html; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}  $p\n" "$W$p"
done
curl -sI "$W/" | grep -i -E 'content-security-policy|x-frame-options|strict-transport'
curl -sI "$W/assets/$(curl -s $W/ | grep -o 'index-[^"]*\.js' | head -1)" | grep -i cache-control
```

| Path                      | Status | Notes                                 |
| ------------------------- | ------ | ------------------------------------- |
| `/`, `/sign-in`           | 200    | prerendered pages                     |
| `/home`, `/projects/x`    | 200    | the SPA shell                         |
| `/sign-in/`               | 308    | → `/sign-in` (prerendered page)       |
| `/definitely-not-a-route` | 404    | `Cache-Control: no-store`             |
| `/404.html`               | 308    | → `/404`                              |
| `/assets/*.js`            | 200    | `public, max-age=31536000, immutable` |

The CSP names your Supabase project in `img-src`/`connect-src`. Then open Workers & Pages →
`plotops-web` → Observability: the requests above are there.

Sign-in on workers.dev and on previews needs the same allowances the Pages preview hostnames had.
For each place that lists `*.plotops.pages.dev` (or `plotops.pages.dev`), add the workers.dev
equivalent: Supabase Auth → URL Configuration → Redirect URLs
(`https://*-plotops-web.<subdomain>.workers.dev/**`), the Turnstile widget's hostnames
(`<subdomain>.workers.dev`), and the `CORS_ALLOWED_ORIGINS` Edge Function secret if it lists
preview origins. Places that list none need nothing.

### 3. Move the custom domain (short gap)

Pick a quiet moment; expect a minute or two of errors on `plotops.webrunner.dev`.

1. Pages → `plotops` → Custom domains → `plotops.webrunner.dev` → Remove.
2. DNS → Records (zone `webrunner.dev`): if the `plotops` CNAME to `plotops.pages.dev` is still
   there, delete it. A Workers Custom Domain cannot be added over an existing CNAME in the
   dashboard.
3. Workers & Pages → `plotops-web` → Settings → Domains & Routes → Add → Custom domain →
   `plotops.webrunner.dev`. Cloudflare creates the DNS record and certificate.
4. Check: `curl -sI https://plotops.webrunner.dev/home` → 200 with the CSP header, and the request
   appears in `plotops-web` → Observability within a minute.
5. Web Analytics: open the site, view source, and look for
   `static.cloudflareinsights.com/beacon.min.js`. Pages injected it from its own toggle; if it is
   gone, Web Analytics → `plotops.webrunner.dev` → enable automatic setup for the hostname.
6. Open a follow-up PR that sets `workers_dev = false` in `workers/web/wrangler.toml`. Until then
   `https://plotops-web.<subdomain>.workers.dev` serves prod outside the `webrunner.dev` zone, so
   the zone's WAF rules never see its requests. Turning the workers.dev route off in the dashboard
   is not enough: the next `wrangler deploy` turns it back on unless the config says
   `workers_dev = false`. Preview URLs keep working with workers.dev off (`preview_urls = true`).

`wrangler deploy` leaves this dashboard-attached domain alone: `workers/web/wrangler.toml` has no
`routes`, and wrangler touches routes and custom domains only when the config lists them. So the CI
token needs no zone permissions.

### 4. Turn off Pages, keep it for rollback

1. Open a PR that removes the `trigger-cloudflare` job from `supabase-migrate.yml`. When it is
   merged, delete the secret `CLOUDFLARE_PAGES_DEPLOY_HOOK_URL` from the `production`
   environment. Not the other way round: the job fails without the secret, because until the
   domain moves a missing hook means prod's frontend falls behind the schema.
2. Pages → `plotops` → Settings → Builds → Branch control: turn off preview deployments
   (production automatic deployments are already off). Keep the project and its last production
   deployment for **14 days** as the rollback target.
3. After 14 days without a rollback: delete the Pages project, the Access application that guarded
   `*.plotops.pages.dev`, and the `CF_PAGES_BRANCH` fallback in `vite.config.ts`.

### 5. Access for previews

Previews run unreviewed code against the production Supabase project, exactly as the Pages
previews did; Access keeps them to the team.

1. Workers & Pages → `plotops-web` → Settings → Domains & Routes → **Preview URLs** →
   **Enable Cloudflare Access**. Cloudflare creates the account-wide policy "Cloudflare Workers
   Preview URLs". **Manage Cloudflare Access** → allow the same emails as the Pages preview
   application.
2. Optional, only until step 3.6 turns workers.dev off: the same for **workers.dev** (prod
   content, so not secret, but it skips the zone WAF).
3. Check in a private window: a preview URL asks for the Access login.
4. The GitHub environment `preview` already exists: the first `web-preview` run created it, with
   no protection rules. Restrict it first (Settings → Environments → `preview`: deployment
   branches, required reviewer), and only then add secret `CLOUDFLARE_API_TOKEN` and variable
   `CLOUDFLARE_ACCOUNT_ID`. Use a separate token from the "Edit Cloudflare Workers" template
   limited to this account, so it can be revoked on its own. Until the secret exists,
   `web-preview` builds and warns but uploads nothing.

Each PR (from this repository, not from forks or Dependabot) then gets
`https://<alias>-plotops-web.<subdomain>.workers.dev`: the alias is the branch name plus a short
hash of it, e.g. `feat-task-338-observability-5ac9e9` for `feat/TASK-338-observability`
(`scripts/preview-alias.ts`; the hash keeps `fix/a_b` and `fix/a-b` apart). The URL is the PR's
`preview` deployment ("View deployment") and the run summary. A push to the PR moves the alias to the new build. Uploading a version does not
deploy it; prod changes only through `deploy-web`. Requests to preview URLs are not in Workers
Logs.

## Workers Logs

Workers & Pages → `plotops-web` → **Observability** (Events / Investigate). Kept up to 7 days.
On the Free plan Workers Logs ingests at most 0.5 GB a day; past that it stops ingesting until
00:00 UTC, and the requests in between leave no entry.
Every request is one invocation event: `$workers.event.request.url`,
`$workers.event.response.status`, `$workers.outcome` (`ok`, `exception`, `exceededCpu`,
`canceled`), plus the request's `cf` data.

Query Builder examples (field names as Workers Logs documents them; the Query Builder lists the
rest):

| Question                   | Filter                                                               | Group by    |
| -------------------------- | -------------------------------------------------------------------- | ----------- |
| Server errors              | `$workers.event.response.status` ≥ 500, or `$workers.outcome` ≠ `ok` | request URL |
| Probes that reach the site | `$workers.event.response.status` = 404                               | request URL |

A path that shows up in the second query again and again is a candidate for the zone's WAF
custom rules, which are scoped to `http.host eq "plotops.webrunner.dev"` and pasted in the
dashboard by hand. Their exact expressions are in the local traffic report
`docs/audits/2026-12-14-cloudflare-traffic.md`: `docs/audits/` stays out of git, because the repo
is public and audits hold security details.

**The 504 re-check:** on Pages, zone analytics
showed 504s that were Cloudflare's own Early Hints subrequests, not visitor responses. After the
cutover, compare two sources for the same day: Analytics & Logs → Traffic (zone, host
`plotops.webrunner.dev`, status 504) and the first query above. A 504 in zone analytics with no
matching Worker error is again a subrequest; a Worker error with `$workers.outcome` other than
`ok` is real.

## Rollback

- **Bad release, domain on the Worker:** `npx wrangler rollback --config workers/web/wrangler.toml`
  (or Workers & Pages → `plotops-web` → Deployments → the previous deployment → Rollback). It goes
  back to the previous _deployment_; PR previews are uploaded versions, never deployments, so it
  does not pick one. The next release deploys `main` again.
- **Back to Pages (within the 14 days of step 4):** remove `plotops.webrunner.dev` from
  `plotops-web` (Domains & Routes), add it back in Pages → `plotops` → Custom domains, set
  `CLOUDFLARE_PAGES_DEPLOY_HOOK_URL` again and revert the PR that removed `trigger-cloudflare`, so
  releases deploy Pages. The Pages project serves its last production deployment until then.
