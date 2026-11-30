import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
    checkMigrationOrder,
    migrationVersion,
} from "./migration-order-check.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const base = [
    "20260813094558_early.sql",
    "20260813125841_latest.sql",
    "20260710120000_create_projects.sql",
];

describe("migrationVersion", () => {
    it("reads the timestamp prefix", () => {
        expect(migrationVersion("20260907115140_sticky-watch.sql")).toBe(
            "20260907115140"
        );
    });

    it("rejects other names", () => {
        expect(migrationVersion("2026_short.sql")).toBeUndefined();
        expect(migrationVersion("20260907115140_x.txt")).toBeUndefined();
        expect(migrationVersion("20260907115140.sql")).toBeUndefined();
    });

    it("accepts every migration in the repo", () => {
        for (const file of readdirSync(
            path.join(root, "supabase/migrations")
        )) {
            expect(migrationVersion(file), file).toBeDefined();
        }
    });
});

describe("checkMigrationOrder", () => {
    it("passes a migration newer than the base's latest", () => {
        const report = checkMigrationOrder(base, [
            ...base,
            "20261201120000_new.sql",
        ]);
        expect(report.ok).toBe(true);
        expect(report.lines).toEqual(["ok    20261201120000_new.sql"]);
    });

    it("fails a migration older than the base's latest", () => {
        const report = checkMigrationOrder(base, [
            ...base,
            "20260813100000_long_lived_branch.sql",
        ]);
        expect(report.ok).toBe(false);
        expect(report.lines[0]).toContain("is not after 20260813125841");
    });

    it("fails a migration with the same timestamp as the latest", () => {
        const report = checkMigrationOrder(base, [
            ...base,
            "20260813125841_twin.sql",
        ]);
        expect(report.ok).toBe(false);
    });

    it("fails a new file with a malformed name", () => {
        const report = checkMigrationOrder(base, [...base, "fix.sql"]);
        expect(report.ok).toBe(false);
        expect(report.lines[0]).toContain("fix.sql: name is not");
    });

    it("ignores base migrations the head does not have", () => {
        // A PR branch behind its base: newer base files are not "added".
        const report = checkMigrationOrder(
            [...base, "20261201120000_other_pr.sql"],
            base
        );
        expect(report).toEqual({ lines: ["No new migrations."], ok: true });
    });

    it("passes anything when the base has no migrations", () => {
        const report = checkMigrationOrder([], ["20260101000000_first.sql"]);
        expect(report.ok).toBe(true);
    });
});
