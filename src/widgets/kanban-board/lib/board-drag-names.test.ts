import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";
import { columnTaskDropId } from "@/features/tasks";

import { boardDragNames } from "./board-drag-names";

const COLUMNS = [
    { id: "todo", name: "To Do" },
    { id: "review", name: "Code review" },
];
const TASKS = [
    { id: "t1", key: "FEAT-1", status: "todo" },
    { id: "t2", key: "FEAT-2", status: "review" },
];

describe("boardDragNames", () => {
    const en = boardDragNames({
        columns: COLUMNS,
        t: localeTranslator("en", "board"),
        tasks: TASKS,
    });
    const ru = boardDragNames({
        columns: COLUMNS,
        t: localeTranslator("ru", "board"),
        tasks: TASKS,
    });

    it("names a dragged Task by its key", () => {
        expect(en.nameOf("t1")).toBe("FEAT-1");
    });

    it("names a dragged column by its status in English", () => {
        expect(en.nameOf("review")).toBe("status “Code review”");
    });

    it("names a dragged column by its status in Russian", () => {
        expect(ru.nameOf("review")).toBe("«Code review»");
    });

    it("names a Task under the drag with its status", () => {
        expect(en.targetOf("t2")).toBe("FEAT-2 in status “Code review”");
    });

    it("names a column's task list under the drag by its status", () => {
        expect(ru.targetOf(columnTaskDropId("review"))).toBe(
            "статус «Code review»"
        );
    });

    it("names a default column in the viewer's language", () => {
        expect(ru.targetOf("todo")).toBe("статус «К выполнению»");
    });
});
