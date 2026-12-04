import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** The text from `head` to the first line after it that starts with `end`. */
function slice(source: string, head: string, end: string): string {
    const start = source.indexOf(head);
    expect(start, head).toBeGreaterThan(-1);
    const stop = source.indexOf(end, start + head.length);
    expect(stop, `end of ${head}`).toBeGreaterThan(start);
    return source.slice(start, stop);
}

describe("task drawer saves the Description only after an edit (#444)", () => {
    const source = readFileSync(path.join(dirname, "task-drawer.tsx"), "utf8");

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
    });

    it("only the person's edit marks the Description edited", () => {
        const onChange = slice(
            source,
            "onChange: (value) => {",
            "\n                                                    },"
        );
        expect(
            onChange.indexOf("descriptionEditedReference.current = true")
        ).toBeGreaterThan(-1);

        const opened = source.lastIndexOf(
            "descriptionEditedReference.current = false",
            source.indexOf("}, [task?.id]);")
        );
        expect(opened, "a newly opened Task starts unedited").toBeGreaterThan(
            source.lastIndexOf("useEffect(", source.indexOf("}, [task?.id]);"))
        );
    });
});
