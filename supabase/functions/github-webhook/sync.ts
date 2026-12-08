/**
 * GitHub PR and branch events → Git links and Task moves, across every
 * Team's Repository of one GitHub repository (ADR 0035, BUG-201).
 *
 * Reads: decide where an event runs with one narrow query (`findHolds`),
 * then read full candidate Tasks only for the Repositories that run. Do not
 * read every Repository's Tasks to answer a question one indexed query can.
 */
import type { DatabaseClient } from "../_shared/database-client.ts";

import {
    planClosePullRequestSync,
    shouldHandleClosedUnmergedPr,
} from "./close-sync.ts";
import {
    fetchBoardBaseBranch,
    fetchTaskGitLinks,
    findHolds,
    findRepositories,
    loadCandidateTasks,
    type RepositoryReference,
    writeBranchLink,
    writeGitLink,
} from "./git-links.ts";
import {
    type BoardColumnRow,
    type CandidateTask,
    findHold,
    type GitLinkBinding,
    type GitReferenceEvent,
    type HoldKind,
    matchTasks,
    planGitLinkBinding,
    type RepositoryHold,
    strongestHold,
    type TaskMatch,
} from "./match-task.ts";
import {
    type GitLinkPrState,
    isMergeSetComplete,
    mayMoveOnMerge,
    planMergeCompletion,
} from "./merge-sync.ts";
import {
    planReopenPullRequestSync,
    shouldHandleOpenedPr,
    shouldHandleReopenedPr,
} from "./reopen-sync.ts";

/** `create` webhook payload (a branch or tag was pushed). */
export type CreateBranchPayload = {
    ref?: string;
    ref_type?: string;
    repository?: { full_name?: string; id?: number };
};

/**
 * `scope` limits the run to one Repository (backfill of one Project);
 * `scope.candidates` are that Repository's Tasks as `loadCandidateTasks`
 * returned them, so a backfill reads them once rather than once per PR and
 * branch. `stateOnly` replays a missed merge / close: only Tasks bound to the
 * PR by number take its state, and no Task changes column (BUG-178).
 */
export type SyncOptions = {
    scope?: SyncScope;
    stateOnly?: boolean;
};

/**
 * `taskId` / `status` describe the first Task the event changed; `taskIds`
 * lists every one (a PR naming several task keys links to each of them,
 * unless another Team's Repository holds the PR or its head branch: see
 * `runInHoldingRepositories`). Skip reasons from there: `archived_task` (only an
 * archived Task holds the PR, so nothing changes) and `bound_elsewhere`
 * (a backfill leaves the PR or branch to another Team's Repository).
 */
export type SyncResult =
    | { ok: true; reason: string; skipped: true }
    | {
          ok: true;
          skipped: false;
          status: string;
          taskId: string;
          taskIds: string[];
      };

/**
 * One Repository to run in, with its Tasks as the caller read them
 * (`loadCandidateTasks`), and `siblings`: the other Teams' Repositories of the
 * same GitHub repository, which may hold the PR or branch more strongly.
 */
export type SyncScope = {
    candidates: CandidateTask[];
    repository: RepositoryReference;
    siblings: RepositoryReference[];
};

type Log = (fields: Record<string, unknown>) => void;

type PrState = "closed" | "merged" | "open";

/** `pr_state` transition planned from the Task match (open / reopen / close). */
type PrStateSync = {
    /**
     * Close / reopen: in a Repository that holds the PR number, only the
     * Tasks bound to it. Open (like merge) also links the Tasks the PR names.
     */
    boundOnly: boolean;
    plan: (
        match: null | TaskMatch,
        input: { headRef: string; prHtmlUrl: null | string; prNumber: number }
    ) =>
        | {
              binding: GitLinkBinding;
              skip: false;
              taskId: string;
              update: PrUpdate;
          }
        | { reason: string; skip: true };
    /** Skip reason when the payload is not this transition. */
    skipReason: string;
    syncedReason: string;
};

type PrUpdate = {
    pr_number: number;
    pr_state: PrState;
    pr_url: null | string;
};

type PullRequestEvent = {
    baseRef: null | string;
    body: null | string;
    headRef: string;
    prHtmlUrl: null | string;
    prNumber: number;
    repoFullName: null | string;
    repoId: number;
    title: null | string;
};

type PullRequestPayload = {
    action?: string;
    pull_request?: {
        base?: { ref?: string };
        body?: null | string;
        head?: { ref?: string };
        html_url?: string;
        merged?: boolean;
        number?: number;
        state?: string;
        title?: string;
    };
    repository?: {
        full_name?: string;
        id?: number;
    };
};

/** What `runInHoldingRepositories` needs to resolve, match and log a delivery. */
type RepositoryEvent = GitReferenceEvent & {
    repoFullName: null | string;
    repoId: number;
};

/** The Tasks an event matched in one Repository, and how it holds the event. */
type RepositoryMatches = {
    hold: RepositoryHold | undefined;
    matches: TaskMatch[];
    repository: RepositoryReference;
};

const CLOSED_SYNC: PrStateSync = {
    boundOnly: true,
    plan: planClosePullRequestSync,
    skipReason: "not_closed_unmerged_pr",
    syncedReason: "closed_pr_synced",
};

const OPENED_SYNC: PrStateSync = {
    boundOnly: false,
    plan: planReopenPullRequestSync,
    skipReason: "not_opened_pr",
    syncedReason: "opened_pr_synced",
};

const REOPENED_SYNC: PrStateSync = {
    boundOnly: true,
    plan: planReopenPullRequestSync,
    skipReason: "not_reopened_pr",
    syncedReason: "reopened_pr_synced",
};

type Move = {
    position: number;
    to: { id: string; name: string };
};

const NO_TASK: SyncResult = { ok: true, reason: "no_task", skipped: true };

const ARCHIVED_TASK: SyncResult = {
    ok: true,
    reason: "archived_task",
    skipped: true,
};

/** PostgREST errors are plain objects, not `Error`s — keep their message. */
export function describeError(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (error && typeof error === "object" && "message" in error) {
        return String((error as { message: unknown }).message);
    }
    return typeof error === "object" ? JSON.stringify(error) : String(error);
}

/**
 * Closed without merge — `pr_state=closed`. The PR leaves the merge set, so
 * the Task moves when its remaining PRs are all merged.
 */
export async function syncClosedPullRequest(
    supabase: DatabaseClient,
    payload: PullRequestPayload,
    log: Log,
    options: SyncOptions = {}
): Promise<SyncResult> {
    if (!shouldHandleClosedUnmergedPr(payload)) {
        return { ok: true, reason: CLOSED_SYNC.skipReason, skipped: true };
    }

    return syncPrState(supabase, payload, log, CLOSED_SYNC, options);
}

/**
 * Branch pushed (`create`, ref_type=branch) — every Task whose key is in the
 * branch name and that has no Git link with this branch gets a new
 * branch-only one (ADR 0036), in the Repository that already holds the
 * branch, or in the first that matches when none does (see
 * `runInHoldingRepositories`). A PR opened from it later joins that link (`bind`).
 */
export async function syncCreatedBranch(
    supabase: DatabaseClient,
    payload: CreateBranchPayload,
    log: Log,
    options: SyncOptions = {}
): Promise<SyncResult> {
    const branchName = payload.ref?.trim();
    const repoId = payload.repository?.id;

    if (
        payload.ref_type !== "branch" ||
        !branchName ||
        typeof repoId !== "number"
    ) {
        return { ok: true, reason: "not_branch_create", skipped: true };
    }

    const event: RepositoryEvent = {
        headRef: branchName,
        repoFullName: payload.repository?.full_name ?? null,
        repoId,
    };

    return runInHoldingRepositories(
        supabase,
        event,
        log,
        options,
        (repository, matches) =>
            applyEach(matches, log, async (match) => {
                const binding = planGitLinkBinding(match, {
                    headRef: branchName,
                });

                if (binding !== "auto_link") {
                    const reason =
                        binding === "linked" ? "already_linked" : binding;
                    log({ reason, taskId: match.task.id });
                    return { ok: true, reason, skipped: true };
                }

                const { task } = match;
                await writeBranchLink(
                    supabase,
                    task.id,
                    repository,
                    branchName
                );

                const { error: activityError } = await supabase
                    .from("activity_log")
                    .insert({
                        action: "updated",
                        metadata: {
                            auto_link: { key: match.key ?? task.task_key },
                            changes: [
                                { field: "branch", from: null, to: branchName },
                            ],
                            source: "github_webhook",
                        },
                        project_id: repository.project_id,
                        task_id: task.id,
                        user_id: null,
                    });

                if (activityError) {
                    throw activityError;
                }

                log({
                    autoLinked: true,
                    branch: branchName,
                    projectId: repository.project_id,
                    reason: "branch_linked",
                    taskId: task.id,
                });

                return {
                    ok: true,
                    skipped: false,
                    status: task.status,
                    taskId: task.id,
                    taskIds: [task.id],
                };
            })
    );
}

/**
 * Merged — `pr_state=merged` when the PR targets the Board's Base branch for
 * this Repository; the Task moves once every PR in its merge set is merged.
 */
export async function syncMergedPullRequest(
    supabase: DatabaseClient,
    payload: PullRequestPayload,
    log: Log,
    options: SyncOptions = {}
): Promise<SyncResult> {
    const event = readPullRequestEvent(payload);

    if (
        payload.action !== "closed" ||
        payload.pull_request?.merged !== true ||
        !event?.baseRef
    ) {
        return { ok: true, reason: "not_merged_pr", skipped: true };
    }

    return runInHoldingRepositories(
        supabase,
        event,
        log,
        options,
        (repository, matches) =>
            syncMergedInRepository(
                supabase,
                event,
                repository,
                matches,
                log,
                options
            )
    );
}

/**
 * Opened — `pr_state=open` only; auto-links every Task whose key is in the
 * head branch, PR title or PR body, in the Repository that holds the PR,
 * else in the one that holds its head branch, else in the first that matches
 * (see `runInHoldingRepositories`).
 */
export async function syncOpenedPullRequest(
    supabase: DatabaseClient,
    payload: PullRequestPayload,
    log: Log,
    options: SyncOptions = {}
): Promise<SyncResult> {
    if (!shouldHandleOpenedPr(payload)) {
        return { ok: true, reason: OPENED_SYNC.skipReason, skipped: true };
    }

    return syncPrState(supabase, payload, log, OPENED_SYNC, options);
}

/** Reopened — `pr_state` back to `open` only (no column move). */
export async function syncReopenedPullRequest(
    supabase: DatabaseClient,
    payload: PullRequestPayload,
    log: Log,
    options: SyncOptions = {}
): Promise<SyncResult> {
    if (!shouldHandleReopenedPr(payload)) {
        return { ok: true, reason: REOPENED_SYNC.skipReason, skipped: true };
    }

    return syncPrState(supabase, payload, log, REOPENED_SYNC, options);
}

/**
 * Run `apply` for each match in turn (see `runEach`), logging each Task that
 * failed.
 */
async function applyEach(
    matches: TaskMatch[],
    log: Log,
    apply: (match: TaskMatch) => Promise<SyncResult>
): Promise<SyncResult> {
    if (matches.length === 0) {
        return NO_TASK;
    }

    return runEach(matches, apply, (match, error) =>
        log({
            error: describeError(error),
            reason: "task_sync_failed",
            taskId: match.task.id,
        })
    );
}

/**
 * Write the PR change (if any) to the Task's Git link and move the Task to
 * its merge target column when this event completes the merge set. The PR
 * change is logged here; the move's Activity row and Notifications come from
 * the `tasks` trigger (ADR 0039, `source: github_webhook`).
 */
async function applyPrEvent(
    supabase: DatabaseClient,
    input: {
        binding: GitLinkBinding;
        headRef: string;
        log: Log;
        match: TaskMatch;
        /** False for a `stateOnly` replay: the Task keeps its column. */
        mayMove: boolean;
        prUpdate: null | PrUpdate;
        repository: RepositoryReference;
        syncedReason: string;
    }
): Promise<SyncResult> {
    const { log, match, prUpdate, repository } = input;
    const { task } = match;
    const autoLinked = input.binding === "auto_link";
    const projectId = repository.project_id;

    // Every Git link of the Task (all Repositories) as it stands after this
    // event: the matched link takes the incoming PR state, a new one is added.
    const existingLink = autoLinked ? undefined : match.link;
    const storedLinks = await fetchTaskGitLinks(supabase, task.id);
    const links: GitLinkPrState[] = prUpdate
        ? [
              ...storedLinks.filter((link) => link.id !== existingLink?.id),
              prUpdate,
          ]
        : storedLinks;

    const move = input.mayMove
        ? await planMove(supabase, task, links, log)
        : undefined;

    if (!prUpdate && !move) {
        // A state-only replay plans no move: no PR change means already synced.
        const reason =
            move === null || !input.mayMove ? "already_synced" : "pending_prs";
        log({ reason, taskId: task.id });
        return { ok: true, reason, skipped: true };
    }

    // Git link first: a retry after a failed move sees this PR merged and
    // the Task still off its target column, so it finishes the move.
    if (prUpdate) {
        await writeGitLink(
            supabase,
            task.id,
            repository,
            prUpdate,
            existingLink
                ? { linkId: existingLink.id }
                : { branchName: input.headRef }
        );
    }

    if (move) {
        const { error: updateError } = await supabase
            .from("tasks")
            .update({ position: move.position, status: move.to.id })
            .eq("id", task.id);

        if (updateError) {
            throw updateError;
        }
    }

    if (prUpdate) {
        const { error: activityError } = await supabase
            .from("activity_log")
            .insert({
                action: "updated",
                metadata: {
                    ...(autoLinked
                        ? { auto_link: { key: match.key ?? task.task_key } }
                        : {}),
                    changes: [
                        {
                            field: "pr",
                            from: existingLink?.pr_number
                                ? {
                                      number: existingLink.pr_number,
                                      state: existingLink.pr_state ?? "open",
                                  }
                                : null,
                            to: {
                                number: prUpdate.pr_number,
                                state: prUpdate.pr_state,
                            },
                        },
                    ],
                    source: "github_webhook",
                },
                project_id: projectId,
                task_id: task.id,
                user_id: null,
            });

        if (activityError) {
            throw activityError;
        }
    }

    const status = move?.to.id ?? task.status;

    log({
        ...(autoLinked ? { autoLinked: true } : {}),
        moved: Boolean(move),
        projectId,
        reason: input.syncedReason,
        status,
        taskId: task.id,
    });

    return {
        ok: true,
        skipped: false,
        status,
        taskId: task.id,
        taskIds: [task.id],
    };
}

/** `entries` as an async iterable, for `runFirstMatch`. */
async function* each<Item>(entries: Item[]): AsyncIterable<Item> {
    yield* entries;
}

/** The Task's Git link holds the event's PR number. */
function isBoundToPr(match: TaskMatch): boolean {
    return match.by === "pr";
}

/**
 * `Move` when the merge set is complete and the Task is off its merge target
 * column; `null` when complete but staying put; `undefined` while pending.
 */
async function planMove(
    supabase: DatabaseClient,
    task: CandidateTask,
    links: GitLinkPrState[],
    log: Log
): Promise<Move | null | undefined> {
    // Cheap check first: board and columns are read only for a complete set.
    if (!isMergeSetComplete(links)) {
        return undefined;
    }

    const { data: board, error: boardError } = await supabase
        .from("boards")
        .select("id, merge_target_mode, merge_target_column_id")
        .eq("id", task.board_id)
        .maybeSingle();

    if (boardError) {
        throw boardError;
    }

    if (!board) {
        log({ reason: "no_board", taskId: task.id });
        return null;
    }

    const { data: columns, error: columnsError } = await supabase
        .from("board_columns")
        .select("id, position, is_done, name")
        .eq("board_id", task.board_id);

    if (columnsError) {
        throw columnsError;
    }

    const columnRows = (columns ?? []) as (BoardColumnRow & { name: string })[];
    const plan = planMergeCompletion({
        board,
        columns: columnRows,
        links,
        status: task.status,
    });

    if (plan.kind !== "complete" || !plan.moveTo) {
        return null;
    }

    const { data: maxPosRows, error: maxPosError } = await supabase
        .from("tasks")
        .select("position")
        .eq("board_id", task.board_id)
        .eq("status", plan.moveTo)
        .order("position", { ascending: false })
        .limit(1);

    if (maxPosError) {
        throw maxPosError;
    }

    const toColumn = columnRows.find((column) => column.id === plan.moveTo);

    return {
        position: (maxPosRows?.[0]?.position ?? -1) + 1,
        to: { id: plan.moveTo, name: toColumn?.name ?? plan.moveTo },
    };
}

function readPullRequestEvent(
    payload: PullRequestPayload
): null | PullRequestEvent {
    const pr = payload.pull_request;
    const repoId = payload.repository?.id;
    const prNumber = pr?.number;
    const headReference = pr?.head?.ref;

    if (
        typeof prNumber !== "number" ||
        !headReference ||
        typeof repoId !== "number"
    ) {
        return null;
    }

    return {
        baseRef: pr?.base?.ref ?? null,
        body: pr?.body ?? null,
        headRef: headReference,
        prHtmlUrl: pr?.html_url ?? null,
        prNumber,
        repoFullName: payload.repository?.full_name ?? null,
        repoId,
        title: pr?.title ?? null,
    };
}

/** A `stateOnly` replay touches only Tasks bound to the PR by number. */
function replayableMatches(
    matches: TaskMatch[],
    options: SyncOptions
): TaskMatch[] {
    return options.stateOnly
        ? matches.filter((match) => isBoundToPr(match))
        : matches;
}

/**
 * Run `apply` for each item in turn. Skipped when every item skipped (the
 * first skip reason wins); otherwise the first change, listing every Task
 * changed. One item's failure does not stop the others: `onFailure` sees
 * each, and the first is rethrown after the rest ran, so the delivery still
 * fails and a redelivery (which skips the Tasks already synced) can finish it.
 */
async function runEach<Item>(
    items: Item[],
    apply: (item: Item) => Promise<SyncResult>,
    onFailure: (item: Item, error: unknown) => void
): Promise<SyncResult> {
    const results: SyncResult[] = [];
    const failures: unknown[] = [];
    for (const item of items) {
        try {
            results.push(await apply(item));
        } catch (error) {
            onFailure(item, error);
            failures.push(error);
        }
    }
    if (failures.length > 0) {
        throw failures[0];
    }

    const changed = results.flatMap((result) =>
        result.skipped ? [] : [result]
    );
    const [first] = changed;
    if (!first) {
        return results[0] ?? NO_TASK;
    }

    return { ...first, taskIds: changed.flatMap((result) => result.taskIds) };
}

/**
 * Resolve Repository first (ADR 0035): the GitHub repo id maps to at most one
 * Repository per Team, and their task keys and branch names may collide.
 * So the event runs only in the Repositories that hold it most strongly
 * (`linkHold`): a Git link with the PR number, else a Git link with the head
 * branch (the only hold a pushed branch has). One read (`findHolds`) finds
 * them across every Team's Repository; only their Tasks are read. There,
 * open and merge also take the Tasks the PR names by branch or task key (so a
 * redelivery after a partly failed one links the rest); in a Repository that
 * holds the PR number, close / reopen (`boundOnly`) take only the bound
 * Tasks. Archived Tasks hold too but take no change: when nothing else there
 * may take it, the result is `archived_task`. When no Repository holds the
 * PR or branch, Repositories are read one by one until one has a task-key
 * match, and it takes the event. A run limited to one Repository (`scope`,
 * backfill) links nothing (`bound_elsewhere`) when another Team's Repository
 * holds it more strongly: the PR number, or the branch while nothing here
 * holds either.
 */
async function runInHoldingRepositories(
    supabase: DatabaseClient,
    event: RepositoryEvent,
    log: Log,
    options: SyncOptions & { boundOnly?: boolean },
    run: (
        repository: RepositoryReference,
        matches: TaskMatch[]
    ) => Promise<SyncResult>
): Promise<SyncResult> {
    const { scope } = options;
    const repositories = scope
        ? [scope.repository]
        : await findRepositories(supabase, [event.repoId]);

    if (repositories.length === 0) {
        log({
            reason: "no_project",
            repo: event.repoFullName,
            repoId: event.repoId,
        });
        return { ok: true, reason: "no_project", skipped: true };
    }

    const reference =
        event.prNumber === undefined
            ? { ref: event.headRef }
            : { pr: event.prNumber };

    const matchIn = async (
        repository: RepositoryReference,
        candidates?: CandidateTask[]
    ): Promise<RepositoryMatches> => {
        const tasks =
            candidates ?? (await loadCandidateTasks(supabase, repository));
        return {
            hold: findHold(tasks, event),
            matches: replayableMatches(matchTasks(tasks, event), options),
            repository,
        };
    };

    // The first Repository that holds a matching Task takes the event.
    const runFirstMatch = async (entries: AsyncIterable<RepositoryMatches>) => {
        for await (const { matches, repository } of entries) {
            const result = await run(repository, matches);
            if (!result.skipped || result.reason !== "no_task") {
                return result;
            }
        }

        log({ ...reference, reason: "no_task", repo: event.repoFullName });
        return NO_TASK;
    };

    // Every Repository holding the event as strongly as `by` runs it.
    const runHolding = (entries: RepositoryMatches[], by: HoldKind) =>
        runEach(
            entries,
            ({ hold, matches, repository }) => {
                const runnable =
                    options.boundOnly && by === "pr"
                        ? matches.filter((match) => isBoundToPr(match))
                        : matches;
                // Only an archived Task holds it here: it takes no change,
                // and the Repository still keeps the PR from the others.
                if (runnable.length === 0 && hold?.archivedOnly) {
                    log({
                        ...reference,
                        reason: "archived_task",
                        repo: event.repoFullName,
                    });
                    return Promise.resolve(ARCHIVED_TASK);
                }
                return run(repository, runnable);
            },
            // `applyEach` already logged the Task that failed.
            () => {}
        );

    if (scope) {
        const here = await matchIn(scope.repository, scope.candidates);
        // A run limited to one Repository has not looked at the others:
        // another Team's Repository may hold the PR more strongly (its
        // number, or its branch while nothing here holds either), and then
        // it is not linked here.
        if (here.hold?.by !== "pr" && here.matches.length > 0) {
            const holdsElsewhere = await findHolds(
                supabase,
                scope.siblings.map((sibling) => sibling.id),
                event
            );
            const elsewhere = strongestHold(holdsElsewhere.values());
            if (elsewhere === "pr" || (elsewhere && !here.hold)) {
                log({
                    ...reference,
                    heldBy: elsewhere,
                    reason: "bound_elsewhere",
                    repo: event.repoFullName,
                });
                return { ok: true, reason: "bound_elsewhere", skipped: true };
            }
        }
        return here.hold
            ? runHolding([here], here.hold.by)
            : runFirstMatch(each([here]));
    }

    // One Repository: its own Tasks say whether it holds the event.
    if (repositories.length === 1) {
        const [only] = repositories;
        const here = await matchIn(only);
        return here.hold
            ? runHolding([here], here.hold.by)
            : runFirstMatch(each([here]));
    }

    const holds = await findHolds(
        supabase,
        repositories.map((repository) => repository.id),
        event
    );
    const strongest = strongestHold(holds.values());
    if (strongest) {
        const holding: RepositoryMatches[] = [];
        for (const repository of repositories) {
            if (holds.get(repository.id) === strongest) {
                holding.push(await matchIn(repository));
            }
        }
        return runHolding(holding, strongest);
    }

    return runFirstMatch(
        (async function* () {
            for (const repository of repositories) {
                yield await matchIn(repository);
            }
        })()
    );
}

async function syncMergedInRepository(
    supabase: DatabaseClient,
    event: PullRequestEvent,
    repository: RepositoryReference,
    matches: TaskMatch[],
    log: Log,
    options: SyncOptions
): Promise<SyncResult> {
    return applyEach(matches, log, async (match) => {
        const binding = planGitLinkBinding(match, event);
        if (binding === "dismissed") {
            log({ reason: "dismissed", taskId: match.task.id });
            return { ok: true, reason: "dismissed", skipped: true };
        }

        const { task } = match;
        const boardBase = await fetchBoardBaseBranch(
            supabase,
            task.board_id,
            repository.id
        );

        // A merge elsewhere leaves the PR open here, so the merge set stays pending.
        if (boardBase !== event.baseRef) {
            log({
                base: event.baseRef,
                boardBase,
                reason: "wrong_base",
                taskId: task.id,
            });
            return { ok: true, reason: "wrong_base", skipped: true };
        }

        return applyPrEvent(supabase, {
            binding,
            headRef: event.headRef,
            log,
            match,
            mayMove: !options.stateOnly && mayMoveOnMerge(task, event),
            prUpdate:
                binding === "linked" && match.link?.pr_state === "merged"
                    ? null
                    : {
                          pr_number: event.prNumber,
                          pr_state: "merged",
                          pr_url: event.prHtmlUrl,
                      },
            repository,
            syncedReason: "synced",
        });
    });
}

async function syncPrState(
    supabase: DatabaseClient,
    payload: PullRequestPayload,
    log: Log,
    sync: PrStateSync,
    options: SyncOptions
): Promise<SyncResult> {
    const event = readPullRequestEvent(payload);

    if (!event) {
        return { ok: true, reason: sync.skipReason, skipped: true };
    }

    return runInHoldingRepositories(
        supabase,
        event,
        log,
        { ...options, boundOnly: sync.boundOnly },
        (repository, matches) =>
            applyEach(matches, log, async (match) => {
                const plan = sync.plan(match, {
                    headRef: event.headRef,
                    prHtmlUrl: event.prHtmlUrl,
                    prNumber: event.prNumber,
                });

                if (plan.skip) {
                    log({ reason: plan.reason, taskId: match.task.id });
                    return { ok: true, reason: plan.reason, skipped: true };
                }

                return applyPrEvent(supabase, {
                    binding: plan.binding,
                    headRef: event.headRef,
                    log,
                    match,
                    // An Epic never moves with its PRs (TASK-189).
                    mayMove:
                        !options.stateOnly && match.task.task_type !== "epic",
                    prUpdate: plan.update,
                    repository,
                    syncedReason: sync.syncedReason,
                });
            })
    );
}
