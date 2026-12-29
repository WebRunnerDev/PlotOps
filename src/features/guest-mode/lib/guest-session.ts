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

import { storedGuestSessionSchema } from "./guest-session-schema";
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

/** The last stored value read, parsed: hooks ask for it on every render. */
let lastRead: undefined | { raw: string; session: null | StoredGuestSession };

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
    return session ? structuredClone(session.sandbox) : null;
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

/** Projects start counting Task keys from the highest number they hold. */
function ensureLastTaskNumbers(sandbox: GuestSandbox): void {
    if (sandbox.lastTaskNumbers) return;
    const lastNumbers: Record<string, number> = {};
    for (const task of sandbox.tasks) {
        const number = Number(/-(\d+)$/.exec(task.key)?.[1] ?? 0);
        lastNumbers[task.projectId] = Math.max(
            lastNumbers[task.projectId] ?? 0,
            number
        );
    }
    sandbox.lastTaskNumbers = lastNumbers;
}

async function freshGuestSandbox(): Promise<GuestSandbox> {
    return withGuestDemoStatusHistory(await loadGuestDemoSeed());
}

function isLegacyFeatureType(value: string): boolean {
    return value === "feature";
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

/**
 * A session in today's shape, or null when it is broken beyond the known
 * older shapes: then nobody is a Guest, and the next start stores a new one.
 */
function parseSession(raw: string): null | StoredGuestSession {
    try {
        const session = JSON.parse(raw) as StoredGuestSession;
        // Throws on a sandbox too broken to walk.
        upgradeSandbox(session.sandbox);
        return storedGuestSessionSchema.safeParse(session).success
            ? session
            : null;
    } catch {
        return null;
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

/** The stored session. Shared between reads: clone before changing it. */
function readSession(): null | StoredGuestSession {
    const raw = safeGetItem("sessionStorage", GUEST_SESSION_STORAGE_KEY);
    if (!raw) {
        return null;
    }
    if (lastRead?.raw !== raw) {
        lastRead = { raw, session: parseSession(raw) };
    }
    return lastRead.session;
}

/** Bring a sandbox an older release stored to today's shape, in place. */
function upgradeSandbox(sandbox: GuestSandbox): void {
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
    ensureLastTaskNumbers(sandbox);
}
