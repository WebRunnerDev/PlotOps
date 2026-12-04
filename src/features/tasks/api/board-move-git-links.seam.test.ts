import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "../../../..");

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

describe("Board move keeps Git links (ADR 0035)", () => {
    it("moves only the tasks rows — task_git_links stay keyed by task_id", () => {
        const api = read("src/features/tasks/api/tasks-api.ts");
        const move = api.match(
            /export async function moveTaskTreeToBoard\([\s\S]*?\n\}\n/
        )?.[0];
        const rpc = read(
            "supabase/migrations/20261203140000_move_task_tree_to_board.sql"
        );

        expect(move).toBeDefined();
        expect(move).toMatch(/"move_task_tree_to_board"/);
        expect(move).not.toMatch(/task_git_links|branch_name|pr_number/);
        expect(rpc).toMatch(/update public\.tasks/);
        expect(rpc).not.toMatch(/task_git_links|branch_name|pr_number/);
    });
});
