# SEO: how search engines see PlotOps

## What the site serves

- **Prerendered public pages** (`PLOTOPS_PUBLIC_PATHS` in `src/shared/config/site.ts`, built by
  `scripts/ssg.mjs`): `/`, `/sign-in`, `/sign-up`, `/privacy`, `/terms`, `/whats-new`, `/about`. Each has
  its own title, description, canonical, Open Graph and hreflang (`src/shared/lib/seo-html.ts`).
- **The URL a page names is the URL that answers 200.** The frontend Worker serves `/x/index.html`
  at `/x/` and redirects `/x` there with a 308 (`html_handling = "auto-trailing-slash"`,
  `workers/web/wrangler.toml`), so canonical, og:url, hreflang and the sitemap name `/x/`
  (`canonicalUrlForPath`, `src/shared/lib/seo.ts`). Before TASK-358 they named `/x`, which
  redirects, and Search Console reads each such URL as "Page with redirect". The redirect itself
  stays: prod sends it without Cache-Control, browsers keep it, and flipping it to `/x/` → `/x`
  would loop for them.
- **`/sign-in` is the same page as `/`**, so it names `/` as canonical and only `/` is in the
  sitemap. `/` is titled for search: "PlotOps — Git-native трекер проектов: канбан, GitHub и CI/CD".
- **`public/sitemap.xml`** lists the canonical URL of each public page;
  `src/app/ssg/crawl-urls.seam.test.ts` fails when it drifts.
- **`public/robots.txt`**: the public pages are open, the app routes closed. Search engines and AI
  search may read the site; crawlers that train AI models get `Disallow: /`, as on webrunner.dev.
- **JSON-LD** `WebApplication` in `index.html`, on every prerendered page.
- **`/about` has two frames.** Without access to the app (and in the prerender) it opens in a
  public frame with «Войти» and «Попробовать демо»; a signed-in user or a Guest reads it inside the
  app chrome. A session that has died is signed out and gets the public frame, not `/sign-in`. The landing page links it in the auth shell's footer, so a crawler reaches it.
- App routes (`/home`, `/projects/*`, …) are the SPA shell behind sign-in or the guest demo;
  they are not meant for the index.

## Search Console and Bing (for the owner)

Not code: done once in the dashboards, with the owner's accounts. On 2026-12-22 `webrunner.dev` had
no `google-site-verification` TXT record, so Google has probably never been told about the site.

1. [Google Search Console](https://search.google.com/search-console) → Add property → **Domain**
   `webrunner.dev` (it covers `plotops.webrunner.dev` and the portfolio). Copy the TXT record.
2. Cloudflare dashboard → `webrunner.dev` → DNS → Add record: type TXT, name `@`, content the
   `google-site-verification=…` value. Back in Search Console → Verify.
3. Search Console → Sitemaps → submit `https://plotops.webrunner.dev/sitemap.xml`. It should read
   Success with 6 URLs.
4. URL Inspection → `https://plotops.webrunner.dev/` → Request indexing. Then the same for
   `/whats-new/` and `/about/`.
5. [Bing Webmaster Tools](https://www.bing.com/webmasters) → Import from Google Search Console
   (Bing also feeds DuckDuckGo and Yandex reads its own: [Yandex Webmaster](https://webmaster.yandex.com)
   verifies by a TXT record the same way as step 2).
6. A link from somewhere Google already crawls speeds up discovery. The GitHub repository's
   website field already points here; a Project on the portfolio with this link adds one more.

A new site shows up for "PlotOps" within days to a few weeks after step 4.
