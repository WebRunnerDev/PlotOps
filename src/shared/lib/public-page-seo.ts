import i18n from "i18next";

import type { PlotOpsPublicPath } from "@/shared/config/site";

import type { PageSeo } from "./seo";

import {
    buildAboutPageSeo,
    buildAuthPageSeo,
    buildLegalPageSeo,
    buildWhatsNewPageSeo,
} from "./page-seo-config";

/** Resolves crawl meta for a public route at build time (SSG). */
export function getPublicPageSeo(path: PlotOpsPublicPath): PageSeo {
    const aboutT = i18n.getFixedT("ru", "about");
    const authT = i18n.getFixedT("ru", "auth");
    const legalT = i18n.getFixedT("ru", "legal");
    const whatsNewT = i18n.getFixedT("ru", "whatsNew");

    switch (path) {
        case "/": {
            return buildAuthPageSeo("/", "signInTitle", authT);
        }
        case "/about": {
            return buildAboutPageSeo(aboutT);
        }
        case "/privacy": {
            return buildLegalPageSeo("privacy", legalT);
        }
        case "/sign-in": {
            return buildAuthPageSeo("/sign-in", "signInTitle", authT);
        }
        case "/sign-up": {
            return buildAuthPageSeo("/sign-up", "signUpTitle", authT);
        }
        case "/terms": {
            return buildLegalPageSeo("terms", legalT);
        }
        case "/whats-new": {
            return buildWhatsNewPageSeo(whatsNewT);
        }
    }
}
