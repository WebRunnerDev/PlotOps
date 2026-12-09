import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../.."
);

function sourceFiles(): string[] {
    return readdirSync(sourceRoot, { recursive: true, withFileTypes: true })
        .filter(
            (entry) =>
                entry.isFile() &&
                /\.tsx?$/.test(entry.name) &&
                !/\.test\.tsx?$/.test(entry.name)
        )
        .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("Realtime channels catch up after a reconnect", () => {
    it("subscribes every Realtime channel with catchUpAfterReconnect", () => {
        const channels = sourceFiles().flatMap((file) => {
            const source = readFileSync(file, "utf8");
            const created = source.match(/^\s*\.channel\(/gm)?.length ?? 0;
            if (created === 0) return [];
            const caughtUp =
                source.match(/\.subscribe\(\s*catchUpAfterReconnect\(/g)
                    ?.length ?? 0;
            return [
                { caughtUp, created, file: path.relative(sourceRoot, file) },
            ];
        });

        // The five channels: Board Columns, Custom Fields, Labels,
        // Notifications, Tasks. Fewer means this scan stopped finding them.
        expect(channels.length).toBeGreaterThanOrEqual(5);
        for (const channel of channels) {
            expect(channel.caughtUp, channel.file).toBe(channel.created);
        }
    });
});
