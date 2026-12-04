import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("useSprintMutations moveTasks rollback seam", () => {
    it("rolls back only its own Sprint move, not the whole Board cache", () => {
        const source = readFileSync(
            path.join(dirname, "use-sprints.ts"),
            "utf8"
        );
        const start = source.indexOf("const moveTasks = useMutation");
        const end = source.indexOf("const moveTasksToSprint", start);
        expect(start, "moveTasks").toBeGreaterThan(-1);
        const body = source.slice(start, end);

        expect(body.indexOf("showSprintMembershipMove(")).toBeGreaterThan(-1);
        expect(body.indexOf("context?.rollback()")).toBeGreaterThan(-1);
        expect(body.indexOf("setQueryData(")).toBe(-1);
        // showSprintMembershipMove cancels the Board fetch itself; a second
        // cancel here would only repeat it.
        expect(body.indexOf("cancelQueries(")).toBe(-1);
    });
});
