/**
 * plotops-web: the PlotOps SPA on Cloudflare Workers with static assets (it
 * replaced the Cloudflare Pages project). `run_worker_first` in wrangler.toml
 * sends every request through this script, so each one is an invocation that
 * Workers Logs records; Pages had no request logs (docs/CLOUDFLARE.md).
 *
 * The script only passes requests to the assets binding. `env.ASSETS.fetch`
 * still applies `public/_redirects` and `public/_headers` (checked with
 * `wrangler dev`), so the SPA rewrites, the CSP and the immutable cache on
 * `/assets/*` come from those files as before. Two answers differ from Pages
 * by default, and are set back here so prod keeps the status codes and cache
 * headers it had:
 * - the trailing-slash and `.html` redirects of `html_handling` are 307 on
 *   Workers and 308 on Pages (`/sign-in/` → `/sign-in`); `_redirects` holds
 *   only 200 rewrites (src/app/spa-redirects.seam.test.ts), so every 307 here
 *   is one of those;
 * - a not-found page is `no-store` on Pages, revalidate-every-time on Workers.
 */
type WebEnvironment = {
    /** Static assets binding (`[assets]` in wrangler.toml): the built `dist/`. */
    ASSETS: { fetch(request: Request): Promise<Response> };
};

export default {
    async fetch(
        request: Request,
        environment: WebEnvironment
    ): Promise<Response> {
        const response = await environment.ASSETS.fetch(request);
        if (response.status === 307) {
            return new Response(response.body, {
                headers: response.headers,
                status: 308,
            });
        }
        if (response.status === 404) {
            const headers = new Headers(response.headers);
            headers.set("cache-control", "no-store");
            return new Response(response.body, { headers, status: 404 });
        }
        return response;
    },
};
