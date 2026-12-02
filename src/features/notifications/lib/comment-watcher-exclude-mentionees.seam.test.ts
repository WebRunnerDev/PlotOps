import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** Behaviour is covered by `supabase/tests/task_activity_and_notifications_test.sql`. */
describe("comment Watcher Mentionee exclude seam (ADR 0039)", () => {
    const migration = readFileSync(
        path.join(
            dirname,
            "../../../../supabase/migrations/20261130160000_task_activity_and_notifications_in_db.sql"
        ),
        "utf8"
    );

    it("fan-out unions per-event exclude_recipient_ids into Watcher rows", () => {
        expect(migration).toMatch(
            /create or replace function public\.fan_out_task_notifications/
        );
        expect(migration).toMatch(
            /exclude_ids := exclude_ids \|\| event_exclude_ids/
        );
    });

    it("a Comment excludes its Mentionees from `comment`", () => {
        const trigger = migration.match(
            /create or replace function public\.task_comments_notify\(\)[\s\S]*?\$\$;/
        )?.[0];
        expect(trigger).toBeDefined();
        expect(trigger).toMatch(/'kind', 'comment'/);
        expect(trigger).toMatch(
            /'exclude_recipient_ids', to_jsonb\(v_mentionees\)/
        );
    });
});
