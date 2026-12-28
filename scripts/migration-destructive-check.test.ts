import { describe, expect, it } from "vitest";

import {
    checkDestructive,
    destructiveStatements,
} from "./migration-destructive-check.ts";

describe("destructiveStatements", () => {
    it.each([
        ["drop table", "drop table if exists public.a;"],
        ["drop column", "alter table public.a drop column b;"],
        ["drop column without the word", "alter table public.a drop b;"],
        [
            "drop column after another action",
            "alter table a add column c int, drop column if exists b;",
        ],
        ["drop type", "drop type public.kind;"],
        ["drop schema", "DROP SCHEMA old CASCADE;"],
        ["drop view", "drop materialized view public.v;"],
        ["rename table", "alter table public.a rename to b;"],
        ["rename column", "alter table public.a rename column b to c;"],
        [
            "rename column without the word",
            "alter table public.a rename b to c;",
        ],
        ["rename enum value", "alter type kind rename value 'a' to 'b';"],
        ["rename function", "alter function public.f(int) rename to g;"],
        ["truncate", "truncate table public.a;"],
        ["column type", "alter table a alter column b type bigint;"],
        ["column type, long form", "alter table a alter b set data type text;"],
        ["a function that is gone", "drop function if exists public.f(uuid);"],
        [
            "a function dropped next to one created again",
            "drop function f(numeric(10, 2)), g(int); create function f() returns int language sql as $$ select 1 $$;",
        ],
        ["a type's attribute", "alter type t drop attribute x;"],
        ["an attribute's type", "alter type t alter attribute x type int;"],
        [
            "column type, quoted name with a space",
            'alter table a alter column "my col" type int;',
        ],
        [
            "a drop between names with an apostrophe",
            `create policy "Don't" on a; drop table b; create policy "Can't" on a;`,
        ],
        [
            "a drop after a name with dashes",
            'drop policy "a -- b" on a; drop table b;',
        ],
        [
            "a drop after an escape string",
            String.raw`select E'it\'s'; drop table a; select 'x';`,
        ],
        ["a drop after a nested comment", "/* a /* b */ c */ drop table a;"],
        ["inside a do block", "do $$ begin truncate public.a; end $$;"],
    ])("reports %s", (_, sql) => {
        expect(destructiveStatements(sql)).toHaveLength(1);
    });

    it.each([
        ["a policy", "drop policy if exists p on public.a;"],
        ["a trigger", "drop trigger t on public.a;"],
        ["an index", "drop index if exists public.i;"],
        ["a constraint", "alter table a drop constraint if exists c;"],
        ["a default", "alter table a alter column b drop default;"],
        ["not null", "alter table a alter column b drop not null;"],
        ["renaming a constraint", "alter table a rename constraint c to d;"],
        [
            "a column named type",
            "alter table a alter column type set not null;",
        ],
        ["a truncate grant", "revoke truncate, delete on public.a from anon;"],
        [
            "a truncate trigger",
            "create trigger t before truncate on a execute function f();",
        ],
        ["a line comment", "-- drop table a;\nselect 1;"],
        ["a block comment", "/* drop table a; */ select 1;"],
        ["a string", "comment on table a is 'drop table b; truncate c;';"],
        [
            "a function body, which runs later",
            "create function f() returns void language plpgsql as $$ begin truncate a; end $$;",
        ],
        [
            "a function the file creates again",
            "drop function public.f(int);\ncreate or replace function public.f(p int, q int) returns int language sql as $$ select 1 $$;",
        ],
    ])("lets %s through", (_, sql) => {
        expect(destructiveStatements(sql)).toEqual([]);
    });

    it("gives the line of the statement in the file", () => {
        expect(
            destructiveStatements(
                "-- first\nselect 'a\nb';\n\nalter table public.a\n  drop column b;"
            )
        ).toEqual([{ line: 5, text: "alter table public.a drop column b" }]);
    });
});

describe("checkDestructive", () => {
    const files = [
        { name: "1_safe.sql", sql: "select 1;" },
        { name: "2_drop.sql", sql: "drop table a;" },
    ];

    it("fails without the label and names the file and line", () => {
        const report = checkDestructive(files, false);
        expect(report.ok).toBe(false);
        expect(report.lines).toEqual([
            "ok    1_safe.sql",
            "FAIL  2_drop.sql:1  drop table a",
        ]);
    });

    it("passes with the label and still lists the statement", () => {
        const report = checkDestructive(files, true);
        expect(report.ok).toBe(true);
        expect(report.lines).toContain("allow 2_drop.sql:1  drop table a");
    });

    it("says so when the PR adds no migration", () => {
        expect(checkDestructive([], false)).toEqual({
            lines: ["No new migrations."],
            ok: true,
        });
    });
});
