import type { TFunction } from "i18next";

import {
    PLOTOPS_SITE_NAME,
    PLOTOPS_SITE_TAGLINE,
    type PlotOpsPublicPath,
} from "@/shared/config/site";

import type { PageSeo } from "./seo";

import {
    type BuildAppShellTitleOptions,
    resolveAppShellDocumentTitle,
} from "./app-shell-page";

type AuthPageSeoPath = Extract<
    PlotOpsPublicPath,
    "/" | "/sign-in" | "/sign-up"
>;

export function buildAboutPageSeo(t: TFunction<"about">): PageSeo {
    return {
        description: t("seo.description"),
        path: "/about",
        title: withSiteSuffix(t("seo.title")),
    };
}

/**
 * Head for authenticated SPA routes.
 *
 * Production serves app routes from `404.html` (SPA shell, `public/_redirects`).
 * Even with that shell, client navigations from auth pages must reset
 * `<title>`. Pass `labels` (and entity names when known) so the tab shows the
 * current page.
 */
export function buildAppShellSeo(
    path: string,
    options: BuildAppShellTitleOptions = {}
): PageSeo {
    return {
        description: `${PLOTOPS_SITE_NAME} — ${PLOTOPS_SITE_TAGLINE}.`,
        noindex: true,
        path,
        title: resolveAppShellDocumentTitle(path, options),
    };
}

/**
 * Head for the landing page and the auth pages. `/` and `/sign-in` render the
 * same page, so `/sign-in` names `/` as its canonical and only `/` is in
 * `public/sitemap.xml`. The landing page is titled for search (the product
 * and what it is), not with the sign-in copy.
 */
export function buildAuthPageSeo(
    path: AuthPageSeoPath,
    titleKey: "signInTitle" | "signUpTitle",
    t: TFunction<"auth">
): PageSeo {
    return {
        description: t("marketing.seoDescription"),
        path: path === "/sign-in" ? "/" : path,
        title:
            path === "/"
                ? `${PLOTOPS_SITE_NAME} — ${t("marketing.seoTitle")}`
                : withSiteSuffix(t(titleKey)),
    };
}

export function buildLegalPageSeo(
    /** A `LegalDocumentId` — spelled out: `shared` does not import features. */
    documentId: "privacy" | "terms",
    t: TFunction<"legal">
): PageSeo {
    const path = documentId === "privacy" ? "/privacy" : "/terms";
    const titleKey =
        documentId === "privacy" ? "seo.privacyTitle" : "seo.termsTitle";
    const descriptionKey =
        documentId === "privacy"
            ? "seo.privacyDescription"
            : "seo.termsDescription";

    return {
        description: t(descriptionKey),
        path,
        title: withSiteSuffix(t(titleKey)),
    };
}

export function buildWhatsNewPageSeo(t: TFunction<"whatsNew">): PageSeo {
    return {
        description: t("seo.description"),
        path: "/whats-new",
        title: withSiteSuffix(t("seo.title")),
    };
}

/** A public page's title: its own words, then the site's name and tagline. */
function withSiteSuffix(pageTitle: string): string {
    return `${pageTitle} — ${PLOTOPS_SITE_NAME} · ${PLOTOPS_SITE_TAGLINE}`;
}
