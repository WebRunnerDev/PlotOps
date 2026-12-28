type DbError = { code: string; message: string };

type Filter = [string, ...unknown[]];

type Write = {
    filters: Filter[];
    op: "delete" | "insert" | "update" | "upsert";
    options?: unknown;
    table: string;
    values?: unknown;
};

/**
 * A stand-in for the user's Supabase client in MCP tool tests. Table rows are
 * returned for every select; filters are recorded, not applied. A write
 * returns `tables["table:op"]`, else the table's rows. `readErrors[table]`
 * fails every select of a table, `writeErrors[table]` every write. A select's
 * `count` is `counts[table]`, else the number of rows. A Storage download
 * returns `objects[path]` from the `task-media` bucket, else "Object not found".
 *
 * Rule: since rows come back for any filter, a test that relies on a read
 * asserts that read's filters (`queries[…].filters`), e.g. the Task id it
 * looks up; else a read of the wrong row passes.
 */
export function scriptedSupabase(
    tables: Record<string, unknown[]>,
    scripted: {
        counts?: Record<string, number>;
        objects?: Record<string, Blob>;
        readErrors?: Record<string, DbError>;
        rpcData?: Record<string, unknown>;
        rpcErrors?: Record<string, DbError>;
        writeErrors?: Record<string, DbError>;
    } = {}
) {
    const queries: { filters: Filter[]; select?: string; table: string }[] = [];
    const rpcs: { args?: Record<string, unknown>; fn: string }[] = [];
    const writes: Write[] = [];
    const downloads: { bucket: string; path: string }[] = [];
    /** Selects and RPCs in call order, e.g. `select tasks board_id`, `rpc set_task_parent`. */
    const calls: string[] = [];

    const builder = (table: string, filters: Filter[], write?: Write) => {
        const errors = write ? scripted.writeErrors : scripted.readErrors;
        const error = errors?.[table] ?? null;
        const rows = write
            ? (tables[`${table}:${write.op}`] ?? tables[table] ?? [])
            : (tables[table] ?? []);
        const data = error ? null : rows;
        const count = scripted.counts?.[table] ?? data?.length ?? null;
        const query: object = Object.assign(
            Promise.resolve({ count, data, error }),
            Object.fromEntries(
                [
                    "eq",
                    "in",
                    "is",
                    "limit",
                    "neq",
                    "not",
                    "or",
                    "order",
                    "range",
                    "select",
                ].map((method) => [
                    method,
                    (...args: unknown[]) => {
                        filters.push([method, ...args]);
                        return query;
                    },
                ])
            ),
            {
                single: () =>
                    Promise.resolve({ data: data?.[0] ?? null, error }),
            }
        );
        return query;
    };

    const write =
        (table: string, op: Write["op"]) =>
        (values?: unknown, options?: unknown) => {
            const entry: Write = { filters: [], op, options, table, values };
            writes.push(entry);
            return builder(table, entry.filters, entry);
        };

    const supabase = {
        from: (table: string) => ({
            delete: write(table, "delete"),
            insert: write(table, "insert"),
            select: (select?: string) => {
                const filters: Filter[] = [];
                queries.push({ filters, select, table });
                calls.push(`select ${table} ${select ?? "*"}`);
                return builder(table, filters);
            },
            update: write(table, "update"),
            upsert: write(table, "upsert"),
        }),
        rpc: (fn: string, args?: Record<string, unknown>) => {
            rpcs.push({ args, fn });
            calls.push(`rpc ${fn}`);
            const error = scripted.rpcErrors?.[fn] ?? null;
            const data =
                fn in (scripted.rpcData ?? {})
                    ? scripted.rpcData?.[fn]
                    : fn === "create_task"
                      ? TASK_ID
                      : null;
            return Promise.resolve({ data: error ? null : data, error });
        },
        storage: {
            from: (bucket: string) => ({
                download: (path: string) => {
                    downloads.push({ bucket, path });
                    const blob =
                        bucket === "task-media"
                            ? scripted.objects?.[path]
                            : undefined;
                    return Promise.resolve(
                        blob
                            ? { data: blob, error: null }
                            : {
                                  data: null,
                                  error: { message: "Object not found" },
                              }
                    );
                },
            }),
        },
    };
    return {
        calls,
        downloads,
        queries,
        rpcs,
        supabase: supabase as never,
        writes,
    };
}

/** The id `create_task` returns unless `rpcData` scripts another. */
export const TASK_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
