import type { TFunction } from "i18next";

import { describe, expect, it } from "vitest";

import { initSsgI18n } from "@/app/ssg/i18n";
import { PLOTOPS_SITE_NAME, PLOTOPS_SITE_TAGLINE } from "@/shared/config/site";

import {
    buildAboutPageSeo,
    buildAppShellSeo,
    buildAuthPageSeo,
    buildLegalPageSeo,
    buildWhatsNewPageSeo,
} from "./page-seo-config";

/** A `t` that returns its key, so a title shows which copy it was built from. */
const keyT = ((key: string) => key) as unknown as TFunction<"auth">;

const i18n = initSsgI18n();

describe("public page titles", () => {
    it("titles /sign-up with its copy, then the site name and tagline", () => {
        expect(buildAuthPageSeo("/sign-up", "signUpTitle", keyT).title).toBe(
            "signUpTitle — PlotOps · Git-native project tracker"
        );
    });

    it("titles a legal page with its copy, then the site name and tagline", () => {
        expect(buildLegalPageSeo("terms", keyT as never).title).toBe(
            "seo.termsTitle — PlotOps · Git-native project tracker"
        );
    });

    it("titles What's New with its copy, then the site name and tagline", () => {
        expect(buildWhatsNewPageSeo(keyT as never).title).toBe(
            "seo.title — PlotOps · Git-native project tracker"
        );
    });

    it.each(["en", "ru"])(
        "names PlotOps once in the %s About title, which ends with the site name and tagline",
        (locale) => {
            const { title } = buildAboutPageSeo(
                i18n.getFixedT(locale, "about")
            );

            expect(title).toMatch(/ — PlotOps · Git-native project tracker$/);
            expect(title.match(/PlotOps/g)).toHaveLength(1);
        }
    );

    it.each(["en", "ru"])(
        "keeps the %s About title within 60 characters, so search shows it whole",
        (locale) => {
            const { title } = buildAboutPageSeo(
                i18n.getFixedT(locale, "about")
            );

            expect(title.length).toBeLessThanOrEqual(60);
        }
    );
});

describe("buildAuthPageSeo", () => {
    it("titles the landing page with the product, not the sign-in copy", () => {
        const seo = buildAuthPageSeo("/", "signInTitle", keyT);

        expect(seo.title).toBe(`${PLOTOPS_SITE_NAME} — marketing.seoTitle`);
    });

    it("names the landing page as the canonical of /sign-in, which renders the same page", () => {
        const seo = buildAuthPageSeo("/sign-in", "signInTitle", keyT);

        expect(seo.path).toBe("/");
    });

    it("keeps /sign-up as its own canonical", () => {
        const seo = buildAuthPageSeo("/sign-up", "signUpTitle", keyT);

        expect(seo.path).toBe("/sign-up");
    });
});

describe("buildAppShellSeo", () => {
    it("uses the default site title, not the sign-in copy", () => {
        const seo = buildAppShellSeo("/home");

        expect(seo.title).toBe(
            `${PLOTOPS_SITE_NAME} — ${PLOTOPS_SITE_TAGLINE}`
        );
        expect(seo.title).not.toMatch(/Войти|Sign in/i);
        expect(seo.noindex).toBe(true);
        expect(seo.path).toBe("/home");
    });

    it("uses the current page label when the app shell passes labels", () => {
        const seo = buildAppShellSeo("/home", {
            labels: {
                about: "About",
                accountSettings: "Platform settings",
                backlog: "Backlog",
                board: "Board",
                cicd: "CI/CD",
                completeProfile: "Complete your profile",
                dashboard: "Dashboard",
                home: "Home",
                invite: "Team invite",
                list: "List",
                notFound: "Page not found",
                notifications: "Notifications",
                settings: "Settings",
                sprints: "Sprints",
                teamTasks: "Team Tasks",
            },
        });

        expect(seo.title).toBe(`Home — ${PLOTOPS_SITE_NAME}`);
        expect(seo.noindex).toBe(true);
    });
});
