import type { DatabaseClient } from "../_shared/database-client.ts";

/** One select the fake answered. */
export type FakeRead = { columns: string; filters: string[]; table: string };
export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
type Filter =
    | { column: ""; op: "or"; value: Filter[] }
    | { column: string; op: "eq" | "gt" | "in"; value: unknown };

type QueryResult = { data: unknown; error: null | { code: string } };

/**
 * In-memory stand-in for the PostgREST calls sync.ts makes: select / eq /
 * gt / in / or (of `eq` and `in` filters) / order / limit / maybeSingle, the embedded `task_git_links (...)`
 * select, insert, update, upsert on `task_id,repository_id,pr_number`, and
 * rpc. `task_git_links` rows get an id, and a second branch-only row for the
 * same Task × Repository × branch fails with 23505 like the unique index.
 * A select returns at most `maxRows` rows (PostgREST `max_rows`, 1000 in
 * `supabase/config.toml`), so an unpaged read past it loses rows as in prod.
 * `failUpdate` makes an `update` on the rows it picks, or an `upsert` of the
 * row it would write, fail like a DB error.
 * `reads` lists every select, in order, with its filters as `op column`
 * (`in id`; `or` for an `or()` filter).
 */
export function createFakeSupabase(
    tables: Tables,
    options: {
        failUpdate?: (table: string, row: Row) => boolean;
        maxRows?: number;
    } = {}
) {
    const maxRows = options.maxRows ?? 1000;
    const rpcCalls: { args: Row; name: string }[] = [];
    const reads: FakeRead[] = [];
    let nextLinkId = 1;
    const withLinkDefaults = (table: string, payload: Row): Row =>
        table === "task_git_links"
            ? {
                  branch_name: null,
                  id: `link-${nextLinkId++}`,
                  pr_number: null,
                  pr_state: null,
                  pr_url: null,
                  ...payload,
              }
            : { ...payload };

    class Query implements PromiseLike<QueryResult> {
        private filters: Filter[] = [];
        private limitTo: null | number = null;
        private op: "insert" | "select" | "update" | "upsert" = "select";
        private orderBy: { ascending: boolean; column: string }[] = [];
        private payload: Row = {};
        private selectColumns = "*";
        private single = false;

        constructor(private readonly table: string) {}

        eq(column: string, value: unknown) {
            this.filters.push({ column, op: "eq", value });
            return this;
        }

        gt(column: string, value: unknown) {
            this.filters.push({ column, op: "gt", value });
            return this;
        }

        in(column: string, values: unknown[]) {
            this.filters.push({ column, op: "in", value: values });
            return this;
        }

        insert(payload: Row) {
            this.op = "insert";
            this.payload = payload;
            return this;
        }

        limit(count: number) {
            this.limitTo = count;
            return this;
        }

        maybeSingle() {
            this.single = true;
            return this;
        }

        or(expression: string) {
            this.filters.push({
                column: "",
                op: "or",
                value: parseOr(expression),
            });
            return this;
        }

        order(column: string, options: { ascending?: boolean } = {}) {
            this.orderBy.push({
                ascending: options.ascending ?? true,
                column,
            });
            return this;
        }

        select(columns: string) {
            this.selectColumns = columns;
            return this;
        }

        // eslint-disable-next-line unicorn/no-thenable -- PostgREST builders are awaited
        then: PromiseLike<QueryResult>["then"] = (onFulfilled, onRejected) =>
            Promise.resolve(this.run()).then(onFulfilled, onRejected);

        update(payload: Row) {
            this.op = "update";
            this.payload = payload;
            return this;
        }

        upsert(payload: Row) {
            this.op = "upsert";
            this.payload = payload;
            return this;
        }

        private rows(): Row[] {
            const own = this.filters.filter(
                ({ column }) => !column.includes(".")
            );
            return (tables[this.table] ??= []).filter((row) =>
                own.every((filter) => matchesRow(row, filter))
            );
        }

        private run(): QueryResult {
            const table = (tables[this.table] ??= []);

            if (this.op === "insert") {
                const row = withLinkDefaults(this.table, this.payload);
                const duplicateBranchOnly =
                    this.table === "task_git_links" &&
                    row.pr_number == undefined &&
                    table.some(
                        (other) =>
                            other.pr_number == undefined &&
                            other.task_id === row.task_id &&
                            other.repository_id === row.repository_id &&
                            other.branch_name === row.branch_name
                    );
                if (duplicateBranchOnly) {
                    return { data: null, error: { code: "23505" } };
                }
                table.push(row);
                return { data: null, error: null };
            }

            if (this.op === "update") {
                const rows = this.rows();
                if (rows.some((row) => options.failUpdate?.(this.table, row))) {
                    return { data: null, error: { code: "57014" } };
                }
                for (const row of rows) Object.assign(row, this.payload);
                return { data: null, error: null };
            }

            if (this.op === "upsert") {
                if (options.failUpdate?.(this.table, this.payload)) {
                    return { data: null, error: { code: "57014" } };
                }
                const existing = table.find(
                    (row) =>
                        row.task_id === this.payload.task_id &&
                        row.repository_id === this.payload.repository_id &&
                        row.pr_number === this.payload.pr_number
                );
                if (existing) {
                    Object.assign(existing, this.payload);
                } else {
                    table.push(withLinkDefaults(this.table, this.payload));
                }
                return { data: null, error: null };
            }

            reads.push({
                columns: this.selectColumns,
                filters: this.filters.map(({ column, op }) =>
                    op === "or" ? op : `${op} ${column}`
                ),
                table: this.table,
            });
            let rows = this.rows().map((row) => ({ ...row }));

            if (this.selectColumns.includes("task_git_links (")) {
                const linkFilters = this.filters
                    .filter(({ column }) =>
                        column.startsWith("task_git_links.")
                    )
                    .map((filter) => ({
                        ...filter,
                        column: filter.column.split(".")[1],
                    }));
                rows = rows.map((row) => ({
                    ...row,
                    task_git_links: (tables.task_git_links ?? [])
                        .filter((link) => link.task_id === row.id)
                        .filter((link) =>
                            linkFilters.every((filter) =>
                                matches(link[filter.column], filter)
                            )
                        ),
                }));
            }

            if (this.orderBy.length > 0) {
                rows.sort((a, b) => {
                    for (const { ascending, column } of this.orderBy) {
                        const order = compare(a[column], b[column]);
                        if (order !== 0) return ascending ? order : -order;
                    }
                    return 0;
                });
            }

            if (this.limitTo !== null) rows = rows.slice(0, this.limitTo);
            rows = rows.slice(0, maxRows);

            return {
                data: this.single ? (rows[0] ?? null) : rows,
                error: null,
            };
        }
    }

    const client = {
        from: (table: string) => new Query(table),
        rpc: (name: string, arguments_: Row) => {
            rpcCalls.push({ args: arguments_, name });
            return Promise.resolve({ data: null, error: null });
        },
    };

    return { client: client as unknown as DatabaseClient, reads, rpcCalls };
}

function compare(a: unknown, b: unknown): number {
    if (typeof a === "number" && typeof b === "number") return a - b;
    const left = String(a);
    const right = String(b);
    if (left === right) return 0;
    return left < right ? -1 : 1;
}

function matches(cell: unknown, filter: Filter): boolean {
    if (filter.op === "or") throw new Error("Use matchesRow for or()");
    if (filter.op === "in") return (filter.value as unknown[]).includes(cell);
    if (filter.op === "gt") return compare(cell, filter.value) > 0;
    return cell === filter.value;
}

function matchesRow(row: Row, filter: Filter): boolean {
    if (filter.op !== "or") return matches(row[filter.column], filter);
    return filter.value.some((inner) => {
        const cell = row[inner.column];
        return matches(cell == undefined ? cell : String(cell), inner);
    });
}

/**
 * `a.eq.1,b.in.("x,y",z)` → filters that compare as text, like PostgREST
 * reading them from the query string.
 */
function parseOr(expression: string): Filter[] {
    return splitTopLevel(expression).map((part) => {
        const [column, op, ...rest] = part.split(".");
        const raw = rest.join(".");
        if (op === "eq") return { column, op: "eq", value: unquote(raw) };
        if (op === "in") {
            return {
                column,
                op: "in",
                value: splitTopLevel(raw.slice(1, -1)).map((item) =>
                    unquote(item)
                ),
            };
        }
        throw new Error(`Fake or() does not support ${part}`);
    });
}

/** Split on commas outside double quotes and parentheses. */
function splitTopLevel(text: string): string[] {
    const parts: string[] = [];
    let current = "";
    let depth = 0;
    let quoted = false;
    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (quoted && char === "\\") {
            current += char + text[++index];
            continue;
        }
        if (char === '"') quoted = !quoted;
        if (!quoted && char === "(") depth++;
        if (!quoted && char === ")") depth--;
        if (!quoted && depth === 0 && char === ",") {
            parts.push(current);
            current = "";
            continue;
        }
        current += char;
    }
    if (current) parts.push(current);
    return parts;
}

function unquote(value: string): string {
    return value.startsWith('"') && value.endsWith('"')
        ? value.slice(1, -1).replaceAll(/\\(.)/g, "$1")
        : value;
}
