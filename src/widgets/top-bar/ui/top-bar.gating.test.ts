import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readUi(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

describe("Top bar narrow viewport seam", () => {
    it("stacks section nav and collapses breadcrumb on small screens", () => {
        const topBar = readUi("top-bar.tsx");
        const nav = readUi("project-section-nav.tsx");

        expect(topBar).toMatch(/overflow-hidden/);
        expect(nav).toMatch(/overflow-x-auto/);
        expect(nav).toMatch(/overflow-y-hidden/);
        expect(topBar).toMatch(/max-sm:hidden|sm:inline|sm:hidden/);
        expect(topBar).toMatch(/sm:grid-cols-3/);
        expect(nav).toMatch(/focus-visible:ring-inset/);
        expect(nav).toMatch(/labelShort|nav\.\w+Short/);
        expect(nav).toMatch(/xl:hidden/);
        expect(nav).toMatch(/xl:inline/);
    });

    it("breadcrumb uses Team name linking to the Team projects page", () => {
        const topBar = readUi("top-bar.tsx");
        expect(topBar).toMatch(/\/teams\/\$teamId/);
        expect(topBar).toMatch(/team\.name/);
        expect(topBar).not.toMatch(/nav\.projects/);
    });

    it("Project crumb keeps truncating next to the Project switcher", () => {
        const topBar = readUi("top-bar.tsx");
        const switcher = readUi("project-switcher.tsx");
        expect(topBar).toMatch(/<ProjectSwitcher/);
        expect(topBar).toMatch(/min-w-0 truncate text-foreground/);
        expect(switcher).toMatch(/shrink-0/);
        expect(switcher).toMatch(
            /aria-label=\{t\("projectSwitcher\.label"\)\}/
        );
        expect(switcher).toMatch(
            /focus-visible:ring-3 focus-visible:ring-ring\/50/
        );
    });

    it("Project switcher lists the Team's Projects and switches via /projects/$projectId", () => {
        const switcher = readUi("project-switcher.tsx");
        expect(switcher).toMatch(/project\.team_id === teamId/);
        expect(switcher).toMatch(/switchProjectIntent/);
        expect(switcher).toMatch(/to: "\/projects\/\$projectId"/);
        expect(switcher).toMatch(/to: "\/teams\/\$teamId"/);
    });

    it("Project switcher gates Create project to Owner/Admin and the Project cap", () => {
        const switcher = readUi("project-switcher.tsx");
        expect(switcher).toMatch(
            /canAddProject = Boolean\(canCreateProject && \(guest \|\| user\)\)/
        );
        expect(switcher).toMatch(
            /\{canAddProject \? \(\s*<>\s*<DropdownMenuItem[^>]*disabled=\{isProjectCapReached\}/
        );
        expect(switcher).toMatch(/canAddProjectToTeam\(teamProjects\.length\)/);
        expect(switcher).toMatch(/addProjectCapReached/);
        expect(switcher).toMatch(
            /canAddProject && !isProjectCapReached && isAddOpen \? \(\s*<AddProjectDialog/
        );
    });

    it("Team crumb carries a Team switcher, hidden on phones with the crumb", () => {
        const topBar = readUi("top-bar.tsx");
        expect(topBar).toMatch(
            /\{team\.name\}\s*<\/Link>\s*<TeamSwitcher\s+className="max-sm:hidden"\s+teamId=\{teamId\}/
        );
    });

    it("Team switcher lists the user's Teams and switches via /teams/$teamId", () => {
        const switcher = readUi("team-switcher.tsx");
        expect(switcher).toMatch(/useTeams\(\)/);
        expect(switcher).toMatch(/teams\.map\(/);
        expect(switcher).toMatch(/to: "\/teams\/\$teamId"/);
        expect(switcher).toMatch(/to: "\/home"/);
        expect(switcher).toMatch(/aria-label=\{t\("teamSwitcher\.label"\)\}/);
    });

    it("Team switcher gates Create Team on the owned-Team cap", () => {
        const switcher = readUi("team-switcher.tsx");
        expect(switcher).toMatch(/!canCreateTeam\(teams, user\.id\)/);
        expect(switcher).toMatch(/disabled=\{isTeamCapReached\}/);
        expect(switcher).toMatch(/home:createTeamCapReached/);
        expect(switcher).toMatch(/<CreateTeamDialog\s+onCreated=\{goToTeam\}/);
    });

    it("shows Demo badge for Guest Mode sessions", () => {
        const topBar = readUi("top-bar.tsx");
        expect(topBar).toMatch(/demoAccountBadgeVisible/);
        expect(topBar).toMatch(/useIsGuest/);
        expect(topBar).toMatch(
            /DEMO_ACCOUNT_BADGE_I18N_KEY|guest\.demoAccount/
        );
        expect(topBar).not.toMatch(/isGuestSession/);
    });
});
