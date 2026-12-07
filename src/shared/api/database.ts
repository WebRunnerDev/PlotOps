// Relative import, no `@/` alias: the MCP worker (tsconfig.mcp.json, no
// paths) imports this file's types too.
import type { Database as GeneratedDatabase, Json } from "./database.types";

export type { Json } from "./database.types";

/** The generated schema with `NullableRpcFields` widened to `| null`. */
export type Database = {
    [S in keyof GeneratedDatabase]: S extends "public"
        ? {
              [K in keyof GeneratedDatabase[S]]: K extends "Functions"
                  ? Functions
                  : GeneratedDatabase[S][K];
          }
        : GeneratedDatabase[S];
};

type Checked<
    T extends {
        [F in keyof T]: F extends keyof GeneratedFunctions
            ? {
                  Args?: keyof GeneratedFunctions[F]["Args"];
                  Returns?: keyof RowOf<GeneratedFunctions[F]["Returns"]>;
              }
            : never;
    },
> = T;

type Functions = {
    [F in keyof GeneratedFunctions]: F extends keyof NullableRpcFields
        ? WidenFunction<GeneratedFunctions[F], NullableRpcFields[F]>
        : GeneratedFunctions[F];
};

type GeneratedFunctions = GeneratedDatabase["public"]["Functions"];

/**
 * RPC columns and args that are nullable in SQL but printed non-null by
 * `supabase gen types`: it marks every `returns table (...)` column and every
 * plain argument as non-null. Since TASK-262 `database.types.ts` stays
 * byte-for-byte as generated and cannot carry hand edits: widen them here.
 * Add an entry as `rpc_name: { Args?: "p_arg"; Returns?: "column" }` (unions
 * of names); a name the RPC does not have fails `npm run typecheck`.
 */
type NullableRpcFields = Checked<{
    create_board_with_columns: {
        // `boards.base_branch` is nullable; null = no base branch.
        Args: "p_base_branch";
    };
    list_notifications_for_recipient: {
        // Actor comes from a left join on profiles; read_at is null if unread.
        Returns:
            | "actor_avatar_url"
            | "actor_first_name"
            | "actor_id"
            | "actor_last_name"
            | "actor_username"
            | "read_at";
    };
    project_epics: {
        // Straight from nullable `tasks.archived_at` / `tasks.epic_color`.
        Returns: "archived_at" | "epic_color";
    };
    set_board_done_column: {
        // null clears the board's Done column.
        Args: "p_column_id";
    };
}>;

type RowOf<Returns> = Returns extends readonly (infer Row)[] ? Row : Returns;

type WidenFunction<Function_, Fields> = {
    [P in keyof Function_]: P extends "Args"
        ? Fields extends { Args: infer Keys }
            ? WidenKeys<Function_[P], Keys>
            : Function_[P]
        : P extends "Returns"
          ? Fields extends { Returns: infer Keys }
              ? WidenReturns<Function_[P], Keys>
              : Function_[P]
          : Function_[P];
};

type WidenKeys<T, Keys> = {
    [P in keyof T]: P extends Keys ? null | T[P] : T[P];
};

type WidenReturns<Returns, Keys> = Returns extends readonly (infer Row)[]
    ? WidenKeys<Row, Keys>[]
    : WidenKeys<Returns, Keys>;

/** Assert app values as Supabase `Json` for RPC / jsonb columns. */
export function asJson(value: unknown): Json {
    return value as Json;
}
