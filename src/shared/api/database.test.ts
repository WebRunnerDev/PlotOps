import { describe, expectTypeOf, it } from "vitest";

import type { Database } from "@/shared/api/database";

// Type-level spec, checked by `npm run typecheck` (tsconfig.app.test.json covers
// src tests); at runtime `expectTypeOf` is a no-op.

type Functions = Database["public"]["Functions"];
type Row<F extends keyof Functions> =
    Functions[F]["Returns"] extends (infer R)[] ? R : never;

describe("Database (generated types + nullable overrides)", () => {
    it("lets project_epics return null archived_at and epic_color", () => {
        expectTypeOf<Row<"project_epics">["archived_at"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Row<"project_epics">["epic_color"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Row<"project_epics">["id"]>().toEqualTypeOf<string>();
    });

    it("lets list_notifications_for_recipient return a missing actor and unread rows", () => {
        type Notification = Row<"list_notifications_for_recipient">;
        expectTypeOf<Notification["actor_avatar_url"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Notification["actor_first_name"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Notification["actor_id"]>().toEqualTypeOf<null | string>();
        expectTypeOf<Notification["actor_last_name"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Notification["actor_username"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Notification["read_at"]>().toEqualTypeOf<null | string>();
        expectTypeOf<Notification["recipient_id"]>().toEqualTypeOf<string>();
    });

    it("accepts null for set_board_done_column p_column_id (clears Done)", () => {
        type Arguments = Functions["set_board_done_column"]["Args"];
        expectTypeOf<Arguments["p_column_id"]>().toEqualTypeOf<null | string>();
        expectTypeOf<Arguments["p_board_id"]>().toEqualTypeOf<string>();
    });

    it("accepts null for create_board_with_columns p_base_branch (no base branch)", () => {
        type Arguments = Functions["create_board_with_columns"]["Args"];
        expectTypeOf<Arguments["p_base_branch"]>().toEqualTypeOf<
            null | string
        >();
        expectTypeOf<Arguments["p_name"]>().toEqualTypeOf<string>();
        // Optional args stay optional.
        expectTypeOf<Arguments>().toHaveProperty("p_is_development");
        expectTypeOf<{
            p_base_branch: null;
            p_name: string;
            p_project_id: string;
        }>().toExtend<Arguments>();
    });
});
