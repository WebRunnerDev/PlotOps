import { useSyncExternalStore } from "react";

import {
    safeGetItem,
    safeRemoveItem,
    safeSetItem,
} from "@/shared/lib/safe-storage";

import type {
    GuestGitLink,
    GuestPullRequest,
    GuestRepository,
    GuestSandbox,
} from "../model/types";

import {
    recordGuestStatusChanges,
    withGuestDemoStatusHistory,
} from "./guest-status-history";
import { loadGuestDemoSeed } from "./load-guest-demo-seed";

/** Synthetic chrome identity for a Guest Session — not a Supabase user. */
export type GuestDisplayIdentity = {
    firstName: string;
    lastName: string;
    username: string;
};

/**
 * Internal sessionStorage key for the Guest Session signal + sandbox.
 * Not part of the public guest-mode contract — do not assert in callers/tests.
 */
const GUEST_SESSION_STORAGE_KEY = "plotops_guest_session";

const SYNTHETIC_GUEST_IDENTITY: GuestDisplayIdentity = {
    firstName: "Demo",
    lastName: "Guest",
    username: "guest",
};

const guestSessionListeners = new Set<() => void>();

/** Goes up on every leave, so a start still loading its seed can tell. */
let leaveCount = 0;

type StoredGuestSession = {
    identity: GuestDisplayIdentity;
    sandbox: GuestSandbox;
};

export function getGuestDisplayIdentity(): GuestDisplayIdentity | null {
    return readSession()?.identity ?? null;
}

/** Deep-cloned sandbox for the active Guest Session, or null when not Guest. */
export function getGuestSandbox(): GuestSandbox | null {
    const session = readSession();
    if (!session) {
        return null;
    }
    const sandbox = structuredClone(session.sandbox);
    if (!Array.isArray(sandbox.comments)) {
        sandbox.comments = [];
    }
    if (!Array.isArray(sandbox.taskLinks)) {
        sandbox.taskLinks = [];
    }
    if (!Array.isArray(sandbox.customFieldDefinitions)) {
        sandbox.customFieldDefinitions = [];
    }
    if (!Array.isArray(sandbox.customFieldValues)) {
        sandbox.customFieldValues = [];
    }
    if (!Array.isArray(sandbox.taskWatchers)) {
        sandbox.taskWatchers = [];
    }
    if (!Array.isArray(sandbox.savedFilters)) {
        sandbox.savedFilters = [];
    }
    if (!Array.isArray(sandbox.statusChanges)) {
        // Sessions stored before flow reports: demo history, kept on write.
        withGuestDemoStatusHistory(sandbox);
    }
    ensureGuestDescriptionFields(sandbox);
    migrateGuestTaskTypes(sandbox);
    migrateGuestRepositories(sandbox);
    ensureGuestGitLinkIds(sandbox);
    return sandbox;
}

/**
 * Id for a Guest Git link saved without one (the seed, sessions before
 * ADR 0036). Positional, and stored on the next sandbox write.
 */
export function guestGitLinkId(taskId: string, index: number): string {
    return `${taskId}:git:${index}`;
}

/** True when a Guest Session is active in this browser session. */
export function isGuest(): boolean {
    return readSession() !== null;
}

export function leaveGuestSession(): void {
    leaveCount += 1;
    safeRemoveItem("sessionStorage", GUEST_SESSION_STORAGE_KEY);
    notifyGuestSessionListeners();
}

/**
 * Reclone the clean seed while staying in Guest Mode.
 * No-op when no Guest Session is active, or when it ends while the seed loads.
 */
export async function resetGuestSession(): Promise<GuestDisplayIdentity | null> {
    if (!isGuest()) {
        return null;
    }
    const sandbox = await freshGuestSandbox();
    return isGuest() ? persistSession(SYNTHETIC_GUEST_IDENTITY, sandbox) : null;
}

/**
 * Start a Guest Session once the seed has loaded. Null, and no session, when
 * meanwhile `signal` aborts or `leaveGuestSession` runs (a real sign-in in
 * another tab, ADR 0018). Rejects when the seed cannot be downloaded.
 */
export async function startGuestSession(
    signal?: AbortSignal
): Promise<GuestDisplayIdentity | null> {
    const leavesBefore = leaveCount;
    const sandbox = await freshGuestSandbox();
    if (signal?.aborted || leaveCount !== leavesBefore) return null;
    return persistSession(SYNTHETIC_GUEST_IDENTITY, sandbox);
}

/** Subscribe to Guest Session start / leave / reset / sandbox writes. */
export function subscribeGuestSession(listener: () => void): () => void {
    guestSessionListeners.add(listener);
    return () => {
        guestSessionListeners.delete(listener);
    };
}

/**
 * Read–mutate–write the active Guest sandbox.
 * Throws when no Guest Session is active (fail-closed).
 */
export function updateGuestSandbox(
    mutator: (sandbox: GuestSandbox) => void
): GuestSandbox {
    const sandbox = getGuestSandbox();
    if (!sandbox) {
        throw new Error("No Guest Session");
    }
    mutator(sandbox);
    writeGuestSandbox(sandbox);
    return sandbox;
}

/** React hook — tracks {@link isGuest} across lifecycle mutations. */
export function useIsGuest(): boolean {
    return useSyncExternalStore(subscribeGuestSession, isGuest, () => false);
}

/**
 * Replace the sandbox for the active Guest Session (deep-cloned on write).
 * No-op when no Guest Session is active — fail-closed for non-Guest callers.
 */
export function writeGuestSandbox(sandbox: GuestSandbox): void {
    const session = readSession();
    if (!session) {
        return;
    }
    const next = structuredClone(sandbox);
    recordGuestStatusChanges(session.sandbox, next);
    persistSession(session.identity, next);
}

function ensureGuestDescriptionFields(sandbox: GuestSandbox): void {
    const projectIds = new Set(sandbox.projects.map((project) => project.id));
    for (const projectId of projectIds) {
        const hasDescription = sandbox.customFieldDefinitions.some(
            (field) =>
                field.projectId === projectId &&
                field.systemKey === "description"
        );
        if (hasDescription) continue;

        const namedDescription = sandbox.customFieldDefinitions.find(
            (field) =>
                field.projectId === projectId &&
                !field.systemKey &&
                field.name.toLowerCase() === "description"
        );
        if (namedDescription) {
            namedDescription.systemKey = "description";
            continue;
        }

        for (const field of sandbox.customFieldDefinitions) {
            if (field.projectId === projectId && !field.systemKey) {
                field.position += 1;
            }
        }

        let name = "Description";
        if (
            sandbox.customFieldDefinitions.some(
                (field) =>
                    field.projectId === projectId &&
                    field.name.toLowerCase() === name.toLowerCase()
            )
        ) {
            name = "Task description";
        }

        sandbox.customFieldDefinitions.push({
            appliesTo: ["epic", "story", "task", "bug"],
            id: crypto.randomUUID(),
            name,
            position: 0,
            projectId,
            systemKey: "description",
        });
    }
}

function ensureGuestGitLinkIds(sandbox: GuestSandbox): void {
    for (const task of sandbox.tasks) {
        for (const [index, link] of (task.gitLinks ?? []).entries()) {
            link.id ??= guestGitLinkId(task.id, index);
        }
    }
}

async function freshGuestSandbox(): Promise<GuestSandbox> {
    return withGuestDemoStatusHistory(await loadGuestDemoSeed());
}

function isGuestSandbox(value: unknown): value is GuestSandbox {
    if (!value || typeof value !== "object") {
        return false;
    }
    const record = value as Record<string, unknown>;
    // Older sessions omit `comments` — treat as empty (migrate on read).
    const commentsOk =
        record.comments === undefined || Array.isArray(record.comments);
    const taskLinksOk =
        record.taskLinks === undefined || Array.isArray(record.taskLinks);
    const taskWatchersOk =
        record.taskWatchers === undefined || Array.isArray(record.taskWatchers);
    const customFieldsOk =
        record.customFieldDefinitions === undefined ||
        Array.isArray(record.customFieldDefinitions);
    const customFieldValuesOk =
        record.customFieldValues === undefined ||
        Array.isArray(record.customFieldValues);
    return (
        commentsOk &&
        taskLinksOk &&
        taskWatchersOk &&
        customFieldsOk &&
        customFieldValuesOk &&
        Array.isArray(record.teams) &&
        Array.isArray(record.projects) &&
        Array.isArray(record.boards) &&
        Array.isArray(record.tasks) &&
        Array.isArray(record.sprints) &&
        Array.isArray(record.activity) &&
        Array.isArray(record.notifications) &&
        Array.isArray(record.labels)
    );
}

function isLegacyFeatureType(value: string): boolean {
    return value === "feature";
}

function isStoredGuestSession(value: unknown): value is StoredGuestSession {
    if (!value || typeof value !== "object") {
        return false;
    }
    const record = value as Record<string, unknown>;
    const identity = record.identity;
    if (!identity || typeof identity !== "object") {
        return false;
    }
    const id = identity as Record<string, unknown>;
    if (
        typeof id.firstName !== "string" ||
        typeof id.lastName !== "string" ||
        typeof id.username !== "string"
    ) {
        return false;
    }
    return isGuestSandbox(record.sandbox);
}

/** Id a pre-ADR 0035 session's single Repository gets on migration. */
function legacyRepositoryId(projectId: string): string {
    return `${projectId}:repo`;
}

/**
 * Sessions saved before multi-repo Projects (ADR 0035) hold one repository
 * on the Project (`github*`), one Base branch on the Board and one
 * branch / PR on the Task. Move them into `repositories`,
 * `repositoryBaseBranches` and `gitLinks`, keyed `<projectId>:repo`.
 */
function migrateGuestRepositories(sandbox: GuestSandbox): void {
    const defaultBranchByProject = new Map<string, string>();

    for (const project of sandbox.projects) {
        const legacy = project as typeof project & {
            githubDefaultBranch?: null | string;
            githubFullName?: null | string;
            githubHtmlUrl?: null | string;
            githubRepoId?: null | number;
        };
        if (!Array.isArray(project.repositories)) {
            const repositories: GuestRepository[] = [];
            if (legacy.githubRepoId != undefined && legacy.githubFullName) {
                repositories.push({
                    defaultBranch: legacy.githubDefaultBranch ?? "main",
                    fullName: legacy.githubFullName,
                    githubRepoId: legacy.githubRepoId,
                    htmlUrl:
                        legacy.githubHtmlUrl ??
                        `https://github.com/${legacy.githubFullName}`,
                    id: legacyRepositoryId(project.id),
                });
            }
            project.repositories = repositories;
        }
        delete legacy.githubDefaultBranch;
        delete legacy.githubFullName;
        delete legacy.githubHtmlUrl;
        delete legacy.githubRepoId;
        const [first] = project.repositories;
        if (first) defaultBranchByProject.set(project.id, first.defaultBranch);
    }

    for (const board of sandbox.boards) {
        const legacy = board as typeof board & { baseBranch?: null | string };
        if (!Array.isArray(board.repositoryBaseBranches)) {
            const baseBranch = legacy.baseBranch?.trim();
            if (board.isDevelopment === undefined) {
                board.isDevelopment = Boolean(baseBranch);
            }
            board.repositoryBaseBranches =
                board.isDevelopment &&
                baseBranch &&
                defaultBranchByProject.has(board.projectId)
                    ? [
                          {
                              baseBranch,
                              repositoryId: legacyRepositoryId(board.projectId),
                          },
                      ]
                    : [];
        }
        delete legacy.baseBranch;
    }

    for (const task of sandbox.tasks) {
        const legacy = task as typeof task & {
            branchName?: string;
            pr?: GuestPullRequest;
        };
        if (task.gitLinks === undefined && (legacy.branchName || legacy.pr)) {
            const link: GuestGitLink = {
                repositoryId: legacyRepositoryId(task.projectId),
            };
            if (legacy.branchName) link.branchName = legacy.branchName;
            if (legacy.pr) link.pr = legacy.pr;
            task.gitLinks = [link];
        }
        delete legacy.branchName;
        delete legacy.pr;
    }
}

/**
 * Sessions saved before Task types v2 (ADR 0031) still say `feature`:
 * rename to `story`, and let the system Description apply to Epics.
 */
function migrateGuestTaskTypes(sandbox: GuestSandbox): void {
    for (const task of sandbox.tasks) {
        if (isLegacyFeatureType(task.type)) task.type = "story";
    }
    for (const board of sandbox.boards) {
        if (isLegacyFeatureType(board.defaultTaskType))
            board.defaultTaskType = "story";
    }
    for (const field of sandbox.customFieldDefinitions) {
        field.appliesTo = field.appliesTo.map((type) =>
            isLegacyFeatureType(type) ? "story" : type
        );
        if (
            field.systemKey === "description" &&
            !field.appliesTo.includes("epic")
        ) {
            field.appliesTo = ["epic", ...field.appliesTo];
        }
    }
}

function notifyGuestSessionListeners(): void {
    for (const listener of guestSessionListeners) {
        listener();
    }
}

function persistSession(
    identity: GuestDisplayIdentity,
    sandbox: GuestSandbox
): GuestDisplayIdentity {
    const session: StoredGuestSession = {
        identity: { ...identity },
        sandbox: structuredClone(sandbox),
    };
    safeSetItem(
        "sessionStorage",
        GUEST_SESSION_STORAGE_KEY,
        JSON.stringify(session)
    );
    notifyGuestSessionListeners();
    return session.identity;
}

function readSession(): null | StoredGuestSession {
    const raw = safeGetItem("sessionStorage", GUEST_SESSION_STORAGE_KEY);
    if (!raw) {
        return null;
    }

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isStoredGuestSession(parsed)) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}
