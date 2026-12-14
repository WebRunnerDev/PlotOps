import { describe, expect, it } from "vitest";

import {
    leavingPeopleNames,
    movedProjectSlug,
    projectMoveBlock,
    projectMoveRefusal,
    type ProjectMoveTarget,
} from "./project-move";

function target(partial: Partial<ProjectMoveTarget> = {}): ProjectMoveTarget {
    return {
        leavingUserIds: [],
        newSlug: "web",
        projectCount: 3,
        takenRepositories: [],
        teamId: "team-b",
        teamName: "Team B",
        ...partial,
    };
}

describe("projectMoveBlock", () => {
    it.each([
        { expected: null, projectCount: 0 },
        { expected: null, projectCount: 9 },
        { expected: { kind: "teamFull" }, projectCount: 10 },
        { expected: { kind: "teamFull" }, projectCount: 11 },
    ])(
        "a target Team holding $projectCount Projects → $expected",
        ({ expected, projectCount }) => {
            expect(projectMoveBlock(target({ projectCount }))).toEqual(
                expected
            );
        }
    );

    it("names the GitHub repositories the target Team already links", () => {
        expect(
            projectMoveBlock(
                target({ takenRepositories: ["acme/api", "acme/web"] })
            )
        ).toEqual({
            kind: "repositoryTaken",
            repositories: ["acme/api", "acme/web"],
        });
    });

    it("reports the full Team first when both rules refuse the move", () => {
        expect(
            projectMoveBlock(
                target({ projectCount: 10, takenRepositories: ["acme/web"] })
            )
        ).toEqual({ kind: "teamFull" });
    });
});

describe("projectMoveRefusal", () => {
    it.each([
        { error: { hint: "team_projects_cap" }, expected: "teamFull" },
        {
            error: { hint: "project_move_repository_taken" },
            expected: "repositoryTaken",
        },
        {
            error: { code: "42501", hint: "project_move_source_owner" },
            expected: "sourceOwnerLost",
        },
        {
            error: { code: "42501", hint: "project_move_target_admin" },
            expected: "targetAdminLost",
        },
        { error: { code: "42501" }, expected: null },
        { error: new Error("network"), expected: null },
        { error: null, expected: null },
    ])("$error → $expected", ({ error, expected }) => {
        expect(projectMoveRefusal(error)).toBe(expected);
    });
});

describe("leavingPeopleNames", () => {
    const members = [
        {
            profile: { first_name: "Zoe", last_name: "Ng", username: "zoe" },
            user_id: "u-zoe",
        },
        {
            profile: { first_name: null, last_name: null, username: "anna" },
            user_id: "u-anna",
        },
        { profile: null, user_id: "u-nameless" },
    ];

    it("lists the Display names of the people who lose access, sorted", () => {
        expect(
            leavingPeopleNames(["u-zoe", "u-anna"], members, "Unknown")
        ).toEqual(["anna", "Zoe Ng"]);
    });

    it("names a person without a profile or not in the list by the fallback", () => {
        expect(
            leavingPeopleNames(["u-nameless", "u-gone"], members, "Unknown")
        ).toEqual(["Unknown", "Unknown"]);
    });
});

describe("movedProjectSlug", () => {
    it("is the suffixed slug when the target Team already uses the Project's", () => {
        expect(movedProjectSlug("web", target({ newSlug: "web-2" }))).toBe(
            "web-2"
        );
    });

    it("is null when the Project keeps its slug in the target Team", () => {
        expect(movedProjectSlug("web", target({ newSlug: "web" }))).toBeNull();
    });
});
