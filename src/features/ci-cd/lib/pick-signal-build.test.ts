import { describe, expect, it } from "vitest";

import type {
    BuildsRepository,
    ProjectBuild,
} from "@/features/ci-cd/model/types";

import { pickSignalBuild } from "@/features/ci-cd/lib/pick-signal-build";

const repositories = new Map<string, BuildsRepository>([
    ["web", { defaultBranch: "main", fullName: "demo/web", id: "web" }],
]);

function build(
    id: string,
    branch: string,
    status: ProjectBuild["status"]
): ProjectBuild {
    return {
        branch,
        commitMessage: "",
        commitSha: "",
        htmlUrl: "",
        id,
        repositoryId: "web",
        repositoryName: "web",
        startedAt: "2026-12-17T12:00:00Z",
        status,
        workflowName: "CI",
    };
}

describe("pickSignalBuild", () => {
    it.each(["running", "queued"] as const)(
        "a %s run comes before the default branch",
        (status) => {
            const builds = [
                build("1", "main", "success"),
                build("2", "feature", status),
            ];
            expect(pickSignalBuild(builds, repositories)?.id).toBe("2");
        }
    );

    it("with nothing in flight, the default branch's run", () => {
        const builds = [
            build("1", "feature", "failure"),
            build("2", "main", "success"),
        ];
        expect(pickSignalBuild(builds, repositories)?.id).toBe("2");
    });

    it("with no default branch run, the newest one", () => {
        const builds = [
            build("1", "feature", "failure"),
            build("2", "other", "success"),
        ];
        expect(pickSignalBuild(builds, repositories)?.id).toBe("1");
    });

    it("no runs, no signal", () => {
        expect(pickSignalBuild([], repositories)).toBeUndefined();
    });
});
