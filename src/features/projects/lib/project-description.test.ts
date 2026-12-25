import { describe, expect, it } from "vitest";

import { projectCardDescription } from "./project-description";

const web = { description: "Web client", id: 1 };
const api = { description: "Public API", id: 2 };
const bare = { description: null, id: 3 };

function project(description: null | string, repoIds: number[]) {
    return {
        description,
        repositories: repoIds.map((id) => ({ github_repo_id: id })),
    };
}

describe("projectCardDescription (BUG-364)", () => {
    it.each([
        {
            case: "the Project's own description over its repo's",
            expected: "Our tracker",
            project: project("Our tracker", [1]),
        },
        {
            case: "its repo's description when the Project has none",
            expected: "Web client",
            project: project(null, [1]),
        },
        {
            case: "its repo's description when the Project's is blank",
            expected: "Public API",
            project: project("   ", [2]),
        },
        {
            case: "the first linked repo with a description, in link order",
            expected: "Public API",
            project: project(null, [3, 2, 1]),
        },
        {
            case: "nothing when no linked repo has a description",
            expected: null,
            project: project(null, [3]),
        },
        {
            case: "nothing when the viewer's GitHub list lacks the repo",
            expected: null,
            project: project(null, [99]),
        },
        {
            case: "nothing for a Project without repositories",
            expected: null,
            project: project(null, []),
        },
    ])("shows $case", ({ expected, project }) => {
        expect(projectCardDescription(project, [web, api, bare])).toBe(
            expected
        );
    });
});
