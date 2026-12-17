import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readGithubPanel } from "@/features/tasks/ui/task-github-panel.test-helper";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "../../../..");

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

/** Screens that need the GitHub token and offer a reconnect (TASK-302). */
const RECONNECT_SCREENS = [
    "src/features/auth/ui/github-integration-settings.tsx",
    "src/features/ci-cd/ui/ci-cd-alerts.tsx",
    "src/features/projects/ui/add-project-dialog.tsx",
    "src/features/projects/ui/connect-project-repository.tsx",
    "src/features/projects/ui/team-projects-page.tsx",
    "src/features/tasks/ui/task-github-panel.tsx",
    "src/widgets/top-bar/ui/user-menu.tsx",
];

describe("GitHub reconnect seam", () => {
    it.each(RECONNECT_SCREENS)(
        "%s goes through the shared reconnect flow",
        (file) => {
            const source = read(file);

            expect(source).toMatch(/GitHubReconnectButton|useGitHubReconnect/);
            // A bare GitHub sign-in drops a Google-only user's link flow.
            expect(source).not.toMatch(
                /signInWithGitHub|linkIdentityWithGitHub/
            );
        }
    );

    it("has no part of the GitHub panel sign in on its own", () => {
        const panel = readGithubPanel();

        expect(panel).toMatch(/GitHubReconnectButton/);
        expect(panel).not.toMatch(/signInWithGitHub|linkIdentityWithGitHub/);
    });

    it("shows the reconnect notice in the drawer only without a token", () => {
        const panel = read("src/features/tasks/ui/task-github-panel.tsx");

        expect(panel).toMatch(
            /canFetchGithub \|\| !githubReconnectNeed \? undefined/
        );
        expect(panel).toMatch(/github-reconnect-notice/);
    });

    it("keeps Guest Mode out of the account menu's reconnect item", () => {
        const menu = read("src/widgets/top-bar/ui/user-menu.tsx");

        expect(menu).toMatch(
            /githubReconnectNeed = guest \? undefined : githubReconnect\.need/
        );
    });

    it("has en+ru labels for the shared button and the drawer notice", () => {
        for (const locale of ["en", "ru"]) {
            const auth = JSON.parse(
                read(`src/app/locales/auth/${locale}.json`)
            );
            const board = JSON.parse(
                read(`src/app/locales/board/${locale}.json`)
            );

            expect(auth.githubReconnect.connect).toMatch(/GitHub/);
            expect(auth.githubReconnect.reconnect).toMatch(/GitHub/);
            expect(auth.githubReconnect.redirecting).toBeTruthy();
            expect(board.github.needsToken).toMatch(/GitHub/);
        }
    });

    it("has no part of the CI/CD page sign in on its own", () => {
        const page = globSync("src/features/ci-cd/{lib,model,ui}/*.{ts,tsx}", {
            cwd: root,
        })
            .filter((file) => !file.includes(".test."))
            .map((file) => read(file))
            .join("\n");

        expect(page).toMatch(/GitHubReconnectButton/);
        expect(page).not.toMatch(/signInWithGitHub|linkIdentityWithGitHub/);
    });
});
