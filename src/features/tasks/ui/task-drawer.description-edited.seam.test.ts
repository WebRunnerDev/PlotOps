import { describe, expect, it } from "vitest";

import {
    readTaskDrawer,
    readTasksFile,
} from "@/features/tasks/ui/task-drawer.test-helper";

/** Each `updateTaskDetails(...)` call, up to its closing `);`. */
function detailWrites(source: string): string[] {
    const writes: string[] = [];
    let at = source.indexOf("updateTaskDetails(");
    while (at !== -1) {
        const close = source.indexOf(");", at);
        expect(close, "end of updateTaskDetails call").toBeGreaterThan(at);
        writes.push(source.slice(at, close));
        at = source.indexOf("updateTaskDetails(", close);
    }
    return writes;
}

/** The text from `head` to the first occurrence of `end` after `head`. */
function slice(source: string, head: string, end: string): string {
    const start = source.indexOf(head);
    expect(start, head).toBeGreaterThan(-1);
    const stop = source.indexOf(end, start + head.length);
    expect(stop, `end of ${head}`).toBeGreaterThan(start);
    return source.slice(start, stop);
}

describe("task drawer saves the Description only after an edit (#444)", () => {
    const source = readTaskDrawer();

    it("every save path goes through the edited check", () => {
        const commit = slice(
            source,
            "const commitDescription = async",
            "\n    };"
        );
        const idle = commit.indexOf("waitForIdle()");
        const check = commit.indexOf(
            "edited: descriptionEditedReference.current"
        );
        expect(idle, "waits for uploads first").toBeGreaterThan(-1);
        // Read after the wait: an upload's last update marks the edit.
        expect(check, "edited flag read after the wait").toBeGreaterThan(idle);
        expect(commit.indexOf("resolveDescriptionCommit(")).toBeGreaterThan(-1);

        // The drawer writes the Description in one place, the one above.
        const descriptionWrites = detailWrites(source).filter((write) =>
            write.includes("description")
        );
        expect(descriptionWrites, "Description writes").toHaveLength(1);
        expect(commit).toContain(descriptionWrites[0]);
    });

    it("only the person's edit marks the Description edited", () => {
        const draft = readTasksFile("model/use-task-draft.ts");
        const onChange = slice(
            draft,
            "const changeDescription = (value: string) => {",
            "\n    };"
        );
        expect(
            onChange.indexOf("descriptionEditedReference.current = true")
        ).toBeGreaterThan(-1);

        expect(readTasksFile("ui/task-drawer.tsx")).toMatch(
            /onChange:\s*draft\.changeDescription/
        );

        const opened = draft.lastIndexOf(
            "descriptionEditedReference.current = false",
            draft.indexOf("}, [task?.id]);")
        );
        expect(opened, "a newly opened Task starts unedited").toBeGreaterThan(
            draft.lastIndexOf("useEffect(", draft.indexOf("}, [task?.id]);"))
        );
    });
});
