// Rule: a guard that derives its expectations from another source lists the
// shapes it parses and fails on any input it cannot classify, instead of
// skipping it. Here: `.channel(` calls in the source, which must each be
// matched by a `.subscribe(catchUpAfterReconnect(` call.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../.."
);

/** Source without comments, so prose that names `.channel(` is not a call. */
function code(file: string): string {
    return readFileSync(file, "utf8")
        .replaceAll(/\/\*[\s\S]*?\*\//g, "")
        .replaceAll(/^\s*\/\/.*$/gm, "");
}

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
            const source = code(file);
            // Any `.channel(` call, chained on its own line or inline
            // (`supabase.channel(…)`); `removeChannel(` is not one.
            const created = source.match(/\.channel\(/g)?.length ?? 0;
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
        // Only the wiring is checked here, not what each `onCatchUp` does:
        // which queries a channel invalidates is its hook's own business.
        expect(channels.length).toBeGreaterThanOrEqual(5);
        for (const channel of channels) {
            expect(channel.caughtUp, channel.file).toBe(channel.created);
        }
    });
});
