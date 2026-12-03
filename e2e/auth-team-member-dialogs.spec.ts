import { expect, type Locator, type Page, test } from "@playwright/test";
import { execFileSync } from "node:child_process";

import {
    AUTH_E2E_USERS,
    authE2ESkipReason,
    isAuthE2EEnabled,
    signInAs,
} from "./helpers/auth-harness";

/**
 * Team member confirm dialogs (#441): Remove, Make Owner, Leave.
 *
 * Each test builds its own throwaway Team in local Postgres (the Guest demo
 * has one Member, so it has nothing to remove) and deletes it afterwards:
 * the seeded E2E Auth Team, its Members and their Watches stay untouched.
 */

const USER_A = AUTH_E2E_USERS.a;
const USER_B = AUTH_E2E_USERS.b;

const TEAMS = {
    leave: "c0000000-0000-4000-8000-0000000000a3",
    remove: "c0000000-0000-4000-8000-0000000000a1",
    transfer: "c0000000-0000-4000-8000-0000000000a2",
} as const;

const CANCEL = /^(Cancel|Отмена)$/;

/** Throwaway Team owned by `ownerId`, with `member` as its only Member. */
function createTeam(
    teamId: string,
    ownerId: string,
    member: { role: string; userId: string }
): void {
    runSql(`
        delete from public.teams where id = '${teamId}';
        insert into public.teams (id, owner_id, name)
        values ('${teamId}', '${ownerId}', 'E2E Member Dialogs');
        insert into public.team_members (team_id, user_id, role)
        values ('${teamId}', '${member.userId}', '${member.role}');
    `);
}

function deleteTeam(teamId: string): void {
    runSql(`delete from public.teams where id = '${teamId}';`);
}

function memberRow(page: Page, name: string): Locator {
    return page
        .getByRole("listitem")
        .filter({ has: page.getByText(name, { exact: false }) });
}

async function openTeamSettings(page: Page, teamId: string): Promise<void> {
    await signInAs(page, "a");
    await page.goto(`/teams/${teamId}/settings`);
    await expect(
        page.getByRole("heading", {
            name: /^(Team Members|Участники Команды)$/,
        })
    ).toBeVisible({ timeout: 45_000 });
}

/** Single-value query against local Postgres (`-At`: bare value). */
function queryValue(sql: string): string {
    return runSql(sql, ["-At"]).trim();
}

function roleBadge(row: Locator): Locator {
    return row.locator('[data-slot="badge"]');
}

function runSql(sql: string, flags: string[] = []): string {
    return execFileSync(
        "docker",
        [
            "exec",
            "-i",
            "supabase_db_PlotOps",
            "psql",
            "-U",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            ...flags,
            "-c",
            sql,
        ],
        { encoding: "utf8", stdio: "pipe" }
    );
}

test.describe("Team member actions confirm first (#441)", () => {
    // User A owns two of these Teams and joins the third: run them one at a
    // time to stay under the owned-Team cap. "default", not "serial": one
    // failure doesn't skip the others.
    test.describe.configure({ mode: "default" });

    test.beforeEach(() => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);
    });

    test("Remove names the Member; Cancel keeps them, Remove removes", async ({
        page,
    }) => {
        createTeam(TEAMS.remove, USER_A.id, {
            role: "viewer",
            userId: USER_B.id,
        });
        try {
            await openTeamSettings(page, TEAMS.remove);
            const row = memberRow(page, USER_B.displayName);
            const removeButton = row.getByRole("button", {
                name: /^(Remove|Удалить)$/,
            });
            const dialog = page.getByRole("alertdialog");

            await removeButton.click();
            await expect(dialog).toBeVisible();
            await expect(dialog).toContainText(USER_B.displayName);
            await dialog.getByRole("button", { name: CANCEL }).click();
            await expect(dialog).toBeHidden();
            await expect(row).toBeVisible();
            expect(
                queryValue(
                    `select count(*) from public.team_members where team_id = '${TEAMS.remove}' and user_id = '${USER_B.id}';`
                )
            ).toBe("1");

            await removeButton.click();
            await dialog
                .getByRole("button", { name: /^(Remove|Удалить)$/ })
                .click();
            await expect(dialog).toBeHidden({ timeout: 15_000 });
            await expect(row).toHaveCount(0, { timeout: 15_000 });
            expect(
                queryValue(
                    `select count(*) from public.team_members where team_id = '${TEAMS.remove}' and user_id = '${USER_B.id}';`
                )
            ).toBe("0");
        } finally {
            deleteTeam(TEAMS.remove);
        }
    });

    test("Make Owner names the Member; Cancel keeps roles, Make Owner swaps them", async ({
        page,
    }) => {
        createTeam(TEAMS.transfer, USER_A.id, {
            role: "viewer",
            userId: USER_B.id,
        });
        try {
            await openTeamSettings(page, TEAMS.transfer);
            const bravo = memberRow(page, USER_B.displayName);
            const alpha = memberRow(page, USER_A.displayName);
            const makeOwner = bravo.getByRole("button", {
                name: /^(Make Owner|Сделать владельцем)$/,
            });
            const dialog = page.getByRole("alertdialog");

            await expect(roleBadge(alpha)).toHaveText(/^owner$/i);
            await makeOwner.click();
            await expect(dialog).toBeVisible();
            await expect(dialog).toContainText(USER_B.displayName);
            await dialog.getByRole("button", { name: CANCEL }).click();
            await expect(dialog).toBeHidden();
            await expect(roleBadge(alpha)).toHaveText(/^owner$/i);
            await expect(roleBadge(bravo)).toHaveText(/^viewer$/i);
            expect(
                queryValue(
                    `select owner_id from public.teams where id = '${TEAMS.transfer}';`
                )
            ).toBe(USER_A.id);

            await makeOwner.click();
            await dialog
                .getByRole("button", {
                    name: /^(Make Owner|Сделать владельцем)$/,
                })
                .click();
            await expect(dialog).toBeHidden({ timeout: 15_000 });
            await expect(roleBadge(bravo)).toHaveText(/^owner$/i, {
                timeout: 15_000,
            });
            await expect(roleBadge(alpha)).toHaveText(/^admin$/i, {
                timeout: 15_000,
            });
            expect(
                queryValue(
                    `select owner_id from public.teams where id = '${TEAMS.transfer}';`
                )
            ).toBe(USER_B.id);
            expect(
                queryValue(
                    `select role from public.team_members where team_id = '${TEAMS.transfer}' and user_id = '${USER_A.id}';`
                )
            ).toBe("admin");
        } finally {
            deleteTeam(TEAMS.transfer);
        }
    });

    test("Leave asks first; Cancel stays, Leave leaves the Team", async ({
        page,
    }) => {
        // User B owns this one; User A is a Contributor who can leave.
        createTeam(TEAMS.leave, USER_B.id, {
            role: "contributor",
            userId: USER_A.id,
        });
        try {
            await openTeamSettings(page, TEAMS.leave);
            const alpha = memberRow(page, USER_A.displayName);
            const leave = alpha.getByRole("button", {
                name: /^(Leave|Выйти)$/,
            });
            const dialog = page.getByRole("alertdialog");

            await leave.click();
            await expect(dialog).toBeVisible();
            await expect(dialog).toContainText(
                /Leave this Team\?|Выйти из Команды\?/
            );
            await dialog.getByRole("button", { name: CANCEL }).click();
            await expect(dialog).toBeHidden();
            await expect(leave).toBeVisible();
            expect(
                queryValue(
                    `select count(*) from public.team_members where team_id = '${TEAMS.leave}' and user_id = '${USER_A.id}';`
                )
            ).toBe("1");

            await leave.click();
            await dialog
                .getByRole("button", { name: /^(Leave|Выйти)$/ })
                .click();
            await expect(
                page.getByText(/You left the Team|Вы вышли из Команды/)
            ).toBeVisible({ timeout: 15_000 });
            expect(
                queryValue(
                    `select count(*) from public.team_members where team_id = '${TEAMS.leave}' and user_id = '${USER_A.id}';`
                )
            ).toBe("0");
        } finally {
            deleteTeam(TEAMS.leave);
        }
    });
});
