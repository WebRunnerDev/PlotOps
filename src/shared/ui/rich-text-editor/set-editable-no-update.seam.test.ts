import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.."
);

function sourceFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const full = path.join(directory, name);
        if (statSync(full).isDirectory()) return sourceFiles(full);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)
            ? [full]
            : [];
    });
}

/**
 * TipTap's `setEditable(editable)` emits `update` unless told not to, and
 * `onChange` reports that as the person's edit. The Task drawer turned the
 * Description editable while it still held "" and saved null on close
 * (prod incident 2026-12-08). Regression e2e:
 * `e2e/auth-description-slow-load.spec.ts` (local Supabase only).
 */
describe("setEditable never emits an update", () => {
    it("every call passes emitUpdate false", () => {
        const calls = sourceFiles(sourceRoot).flatMap((file) =>
            [
                ...readFileSync(file, "utf8").matchAll(
                    /\.setEditable\(([^)]*)\)/g
                ),
            ].map((match) => ({
                args: match[1],
                file: path.relative(sourceRoot, file),
            }))
        );
        expect(calls.length, "setEditable calls found").toBeGreaterThan(0);
        for (const call of calls) {
            expect(call.args, call.file).toMatch(/,\s*false\s*$/);
        }
    });
});
