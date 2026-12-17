import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = path.resolve(import.meta.dirname, "../../..");

describe("Guest demo seed chunk", () => {
    it("is imported only on demand, by its loader", () => {
        const importers = globSync("**/*.{ts,tsx}", { cwd: SOURCE })
            .filter((file) => !/\.test\.tsx?$/.test(file))
            .flatMap((file) =>
                [
                    ...readFileSync(path.join(SOURCE, file), "utf8").matchAll(
                        /(?:from |import ?\(?)"[^"]*\/guest-demo-seed"/g
                    ),
                ].map(([statement]) => `${path.basename(file)}: ${statement}`)
            );

        expect(importers).toEqual([
            'load-guest-demo-seed.ts: import("./guest-demo-seed"',
        ]);
    });
});
