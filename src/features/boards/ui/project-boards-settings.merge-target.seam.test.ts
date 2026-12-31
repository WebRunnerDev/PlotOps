import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("ProjectBoardsSettings merge target", () => {
    it("saves the merge target and offers the last column and no move", () => {
        const source = readFileSync(
            path.join(dirname, "board-settings-card.tsx"),
            "utf8"
        );

        expect(source).toMatch(
            /\.\.\.fromMergeTargetValue\(\s*mergeTarget\s*\)/
        );
        expect(source).toMatch(/value="last_column"/);
        expect(source).toMatch(/value="none"/);
    });

    it("has en and ru strings", () => {
        for (const locale of ["en", "ru"]) {
            const strings = JSON.parse(
                readFileSync(
                    path.join(
                        dirname,
                        `../../../app/locales/board/${locale}.json`
                    ),
                    "utf8"
                )
            ) as { boards: Record<string, string> };

            for (const key of [
                "mergeTarget",
                "mergeTargetHint",
                "mergeTargetLastColumn",
                "mergeTargetLoadFailed",
                "mergeTargetNone",
            ]) {
                expect(strings.boards[key], `${locale}.${key}`).toBeTruthy();
            }
        }
    });
});
