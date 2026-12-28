import { expect, type Locator, type Page, test } from "@playwright/test";

import {
    AUTH_E2E_USERS,
    authE2ESkipReason,
    isAuthE2EEnabled,
    runLocalSql,
    signInAs,
} from "./helpers/auth-harness";
import { dragLiveRegion } from "./helpers/drag";

/**
 * The core flows through the real PostgREST, RPCs and RLS: create a Task, drag
 * it on the Board, start and complete a Sprint, accept a Team invite. Each
 * starts with a sign-in. The Guest specs cover the same screens on in-memory
 * providers, so they cannot see a broken grant, policy or function.
 *
 * Each test builds its own throwaway Team in local Postgres and deletes it, and
 * checks the result in Postgres: the screen alone may show an optimistic cache.
 */

const OWNER = AUTH_E2E_USERS.a;
const JOINER = AUTH_E2E_USERS.c;

const TEAM_ID = "c0000000-0000-4000-8000-0000000000b1";
const PROJECT_ID = "c0000000-0000-4000-8000-0000000000b2";
const SPRINT_ID = "c0000000-0000-4000-8000-0000000000b3";

function column(page: Page, columnId: string): Locator {
    return page.locator(`section[data-column-id="${columnId}"]`);
}

/** Throwaway Team of User A with one Project. Returns its default Board's id. */
function createWorkspace(): string {
    deleteWorkspace();
    runLocalSql(`
        insert into public.teams (id, owner_id, name)
        values ('${TEAM_ID}', '${OWNER.id}', 'E2E Core Flows');
        insert into public.projects (id, team_id, name, slug)
        values ('${PROJECT_ID}', '${TEAM_ID}', 'E2E Core Project', 'e2e-core');
    `);
    return runLocalSql(
        `select id from public.boards where project_id = '${PROJECT_ID}';`
    );
}

function deleteWorkspace(): void {
    runLocalSql(`
        delete from public.projects where id = '${PROJECT_ID}';
        delete from public.teams where id = '${TEAM_ID}';
    `);
}

function insertTask(
    boardId: string,
    title: string,
    values: { sprintId?: string; status: string }
): void {
    const sprint = values.sprintId ? `'${values.sprintId}'` : "null";
    runLocalSql(`
        insert into public.tasks
            (project_id, board_id, title, status, position, author_id, sprint_id)
        values
            ('${PROJECT_ID}', '${boardId}', '${title}', '${values.status}', 0,
             '${OWNER.id}', ${sprint});
    `);
}

function taskCard(scope: Locator, title: string): Locator {
    return scope.getByRole("button", { name: new RegExp(`: ${title}`) });
}

test.describe("Core flows on local Supabase (TASK-274)", () => {
    // One Team id for all, so one at a time even with several workers.
    test.describe.configure({ mode: "default" });

    test.beforeEach(() => {
        test.skip(!isAuthE2EEnabled(), authE2ESkipReason());
        test.setTimeout(120_000);
    });

    test.afterEach(() => {
        if (isAuthE2EEnabled()) deleteWorkspace();
    });

    test("a Task typed into a column is saved there", async ({ page }) => {
        const boardId = createWorkspace();
        await signInAs(page, "a");
        await page.goto(`/projects/${PROJECT_ID}/boards/${boardId}`);

        const todo = column(page, "todo");
        await todo.getByRole("button", { name: "Add task" }).click();
        const title = todo.getByRole("textbox", { name: "Task title…" });
        await title.fill("Created in e2e");
        await title.press("Enter");

        await expect
            .poll(() =>
                runLocalSql(
                    `select title, status, author_id from public.tasks where project_id = '${PROJECT_ID}';`
                )
            )
            .toBe(`Created in e2e|todo|${OWNER.id}`);
        await page.reload();
        // By attribute: the new Task's drawer may be open over the Board, which
        // hides the Board from role lookups.
        await expect(
            todo.locator('[data-task-card-open][aria-label*="Created in e2e"]')
        ).toBeVisible({ timeout: 30_000 });
    });

    test("a card dragged to another column stays there after a reload", async ({
        page,
    }) => {
        const boardId = createWorkspace();
        insertTask(boardId, "Dragged in e2e", { status: "todo" });
        await page.setViewportSize({ height: 900, width: 1800 });
        await signInAs(page, "a");
        await page.goto(`/projects/${PROJECT_ID}/boards/${boardId}`);

        const card = taskCard(column(page, "todo"), "Dragged in e2e");
        // Waits until the card is under the mouse: the boot screen lies over the
        // Board for a moment after the cards are there.
        await card.hover({ timeout: 30_000 });
        const from = await card.boundingBox();
        const to = await column(page, "in_progress").boundingBox();
        if (!from || !to) throw new Error("the card or column is not laid out");
        const x = from.x + from.width / 2;
        const y = from.y + from.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 30, y + 10, { steps: 4 });
        await expect(dragLiveRegion(page)).toContainText("Picked up");
        await page.mouse.move(to.x + to.width / 2, to.y + 200, { steps: 12 });
        await page.mouse.up();

        await expect
            .poll(() =>
                runLocalSql(
                    `select status from public.tasks where project_id = '${PROJECT_ID}';`
                )
            )
            .toBe("in_progress");
        await page.reload();
        await expect(
            taskCard(column(page, "in_progress"), "Dragged in e2e")
        ).toBeVisible({ timeout: 30_000 });
    });

    test("a draft Sprint starts, then completes with its done Task", async ({
        page,
    }) => {
        const boardId = createWorkspace();
        runLocalSql(`
            insert into public.sprints (id, project_id, board_id, name, state)
            values ('${SPRINT_ID}', '${PROJECT_ID}', '${boardId}', 'E2E Sprint', 'draft');
        `);
        insertTask(boardId, "Done in e2e", {
            sprintId: SPRINT_ID,
            status: "done",
        });
        const sprintState = () =>
            runLocalSql(
                `select state from public.sprints where id = '${SPRINT_ID}';`
            );
        await signInAs(page, "a");
        await page.goto(`/projects/${PROJECT_ID}/boards/${boardId}/backlog`);

        const dialog = page.getByRole("dialog");
        await page.getByRole("button", { exact: true, name: "Start" }).click();
        await dialog.getByRole("button", { name: "Start sprint" }).click();
        await expect(
            page.getByText("Sprint “E2E Sprint” started")
        ).toBeVisible();
        expect(sprintState()).toBe("active");

        await expect(dialog).toBeHidden();
        await page.getByRole("button", { name: "Complete sprint" }).click();
        await dialog.getByRole("button", { name: "Complete sprint" }).click();
        await expect(
            page.getByText("Sprint “E2E Sprint” completed")
        ).toBeVisible();
        expect(sprintState()).toBe("closed");
    });

    test("an open invite link adds the signed-in person to the Team", async ({
        page,
    }) => {
        createWorkspace();
        const token = runLocalSql(`
            insert into public.team_invites (team_id, role, invited_by, kind)
            values ('${TEAM_ID}', 'contributor', '${OWNER.id}', 'open')
            returning token;
        `).split("\n")[0];
        await signInAs(page, "c");
        await page.goto(`/invite/${token}`);

        await expect(
            page.getByRole("heading", { name: "E2E Core Flows" })
        ).toBeVisible();
        await page.getByRole("button", { name: "Accept invite" }).click();

        await expect
            .poll(() =>
                runLocalSql(
                    `select user_id, role from public.team_members where team_id = '${TEAM_ID}';`
                )
            )
            .toBe(`${JOINER.id}|contributor`);
        await expect(page).not.toHaveURL(/\/invite\//);
    });
});
