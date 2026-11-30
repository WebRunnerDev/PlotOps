import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("use-task-comments Notification seam (ADR 0039)", () => {
    const source = readFileSync(
        path.join(dirname, "use-task-comments.ts"),
        "utf8"
    );

    it("leaves `comment` and `mention` fan-out to the database trigger", () => {
        expect(source).not.toMatch(/notify\w*BestEffort/);
        expect(source).not.toMatch(
            /createNotificationsFor|createTaskNotifications/
        );
    });

    it("Comment create still refreshes the auto-enrolled Watchers", () => {
        const createFunction = source.match(
            /export function useCreateTaskComment[\s\S]*?^export function /m
        )?.[0];
        expect(createFunction).toBeDefined();
        expect(createFunction).toMatch(/taskWatchers/);
    });
});
