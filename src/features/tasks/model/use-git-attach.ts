import { normalizeGitReference } from "@domain/task-key";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskPullRequest } from "@/entities/task";
import type {
    GitLinkAttachKind,
    GitLinkChange,
    GitLinkRepository,
    GitLinkTarget,
} from "@/features/tasks/lib/task-git-links";

import { useAuth } from "@/features/auth";
import { matchesAllowedHeadPatterns } from "@/features/boards";
import { fetchPullRequest, isGitHubApiError } from "@/features/git-integration";
import { findCommitInRepositories } from "@/features/tasks/lib/find-commit-in-repositories";
import { isSharedBranch } from "@/features/tasks/lib/format-branch";
import { parseCommitSha } from "@/features/tasks/lib/parse-commit-sha";
import { parsePrNumber } from "@/features/tasks/lib/parse-pr";
import {
    findGitLink,
    newGitLinkId,
    pickDefaultRepositoryId,
    planAttachPr,
} from "@/features/tasks/lib/task-git-links";
import { useGitLinkRepositoryStore } from "@/features/tasks/model/git-link-repository-store";

/** What the "+ Link" menu opened: a branch, a PR or a commit form. */
export type AttachKind = "commit" | GitLinkAttachKind;

type GitAttachOptions = {
    /** Board-level Allowed head patterns — shared by every Repository. */
    allowedHeadPatterns: string[];
    boardId: string;
    canEdit: boolean;
    githubToken: null | string;
    /** Write one Git link; a new `linkId` adds one (ADR 0036). */
    onGitLinkChange: (target: GitLinkTarget, change: GitLinkChange) => void;
    onLinkedCommitChange: (linkedCommitSha: null | string) => void;
    repositories: GitLinkRepository[];
    task: Task;
};

type PendingBranch = { branchName: string; repositoryId: string };

/**
 * The "+ Link" form: what it adds, the draft and the GitHub lookup, and a
 * branch waiting for an answer about the Allowed head patterns. Call it in
 * the panel: the form unmounts with the edit right, a lookup in flight is
 * dropped when the form closes or the Task changes.
 */
export function useGitAttach({
    allowedHeadPatterns,
    boardId,
    canEdit,
    githubToken,
    onGitLinkChange,
    onLinkedCommitChange,
    repositories,
    task,
}: GitAttachOptions) {
    const { t } = useTranslation("board");
    const { user } = useAuth();
    const lastRepositoryId = useGitLinkRepositoryStore((state) =>
        state.lastRepositoryId(user?.id, boardId)
    );
    const setLastRepositoryId = useGitLinkRepositoryStore(
        (state) => state.setLastRepositoryId
    );

    const [attach, setAttach] = useState<AttachKind | null>(null);
    const [chosenRepositoryId, setChosenRepositoryId] = useState<
        string | undefined
    >();
    const [draft, setDraft] = useState("");
    const [attachLoading, setAttachLoading] = useState(false);
    const [pendingBranch, setPendingBranch] = useState<null | PendingBranch>(
        null
    );
    const lookupAbort = useRef<AbortController | undefined>(undefined);
    const lookupGeneration = useRef(0);

    const closeAttach = () => {
        lookupAbort.current?.abort();
        lookupAbort.current = undefined;
        lookupGeneration.current += 1;
        setAttach(null);
        setChosenRepositoryId(undefined);
        setDraft("");
        setAttachLoading(false);
    };

    useEffect(() => {
        lookupAbort.current?.abort();
        lookupAbort.current = undefined;
        lookupGeneration.current += 1;
        setAttach(null);
        setChosenRepositoryId(undefined);
        setDraft("");
        setAttachLoading(false);
        setPendingBranch(null);
    }, [task.id]);

    // Any Repository takes another branch / PR (ADR 0036); commits search all.
    const attachRepositoryId = pickDefaultRepositoryId(
        repositories,
        chosenRepositoryId ?? lastRepositoryId
    );
    const attachRepository = repositories.find(
        (repository) => repository.id === attachRepositoryId
    );

    const changeGitLink = (target: GitLinkTarget, change: GitLinkChange) => {
        if (!task.gitLinks?.some((link) => link.id === target.linkId)) {
            setLastRepositoryId(user?.id, boardId, target.repositoryId);
        }
        onGitLinkChange(target, change);
    };

    /** A branch is a new Git link unless this Repository already holds it. */
    const linkBranch = (repositoryId: string, branchName: string) => {
        if (findGitLink(task.gitLinks, repositoryId, { branchName })) {
            toast.message(
                t("github.branchAlreadyLinked", { branch: branchName })
            );
            return;
        }
        changeGitLink({ linkId: newGitLinkId(), repositoryId }, { branchName });
        if (isSharedBranch(branchName)) {
            toast.message(
                t("github.sharedLinkedToast", { branch: branchName })
            );
        }
    };

    /** Allowed head patterns apply to every Repository (they live on the Board). */
    const requestBranch = (repositoryId: string, branchName: string) => {
        if (!canEdit) return;
        if (!matchesAllowedHeadPatterns(branchName, allowedHeadPatterns)) {
            setPendingBranch({ branchName, repositoryId });
            return;
        }
        linkBranch(repositoryId, branchName);
    };

    const openAttach = (kind: AttachKind) => {
        closeAttach();
        setAttach(kind);
    };

    const handleLinkBranchConfirm = () => {
        if (!canEdit || !attachRepository) return;
        const next = normalizeGitReference(draft);
        if (!next) {
            toast.error(t("github.branchRequired"));
            return;
        }
        const repositoryId = attachRepository.id;
        closeAttach();
        requestBranch(repositoryId, next);
    };

    const handleLinkPrConfirm = async () => {
        if (!canEdit || !attachRepository) return;
        const number = parsePrNumber(draft);
        if (number == undefined) {
            toast.error(t("github.prRequired"));
            return;
        }
        if (!githubToken) {
            toast.error(t("github.prNeedsGithub"));
            return;
        }

        lookupAbort.current?.abort();
        const controller = new AbortController();
        lookupAbort.current = controller;
        const generation = ++lookupGeneration.current;
        const repository = attachRepository;

        setAttachLoading(true);
        try {
            const remote = await fetchPullRequest(
                repository.fullName,
                number,
                githubToken,
                controller.signal
            );
            if (generation !== lookupGeneration.current) return;

            const nextPr: TaskPullRequest = {
                number: remote.number,
                state: remote.merged_at ? "merged" : remote.state,
                url: remote.url,
            };
            const plan = planAttachPr(task.gitLinks, repository.id, {
                headRef: remote.head_ref,
                number: nextPr.number,
            });
            if (plan.kind === "duplicate") {
                closeAttach();
                toast.message(
                    t("github.prAlreadyLinked", { number: nextPr.number })
                );
                return;
            }
            // The PR joins the branch-only Git link on its head, else adds one.
            changeGitLink(
                {
                    linkId:
                        plan.kind === "join" ? plan.link.id : newGitLinkId(),
                    repositoryId: repository.id,
                },
                { pr: nextPr }
            );
            closeAttach();
            toast.success(t("github.prLinkedToast", { number: nextPr.number }));
        } catch (error) {
            if (generation !== lookupGeneration.current) return;
            if (controller.signal.aborted) return;

            if (isGitHubApiError(error)) {
                switch (error.status) {
                    case 401:
                    case 403: {
                        toast.error(t("github.prAuthFailed"));

                        break;
                    }
                    case 404: {
                        toast.error(t("github.prNotFound", { number }));

                        break;
                    }
                    case 429: {
                        toast.error(t("github.prRateLimited"));

                        break;
                    }
                    default: {
                        toast.error(t("github.prLinkFailed", { number }));
                    }
                }
            } else {
                toast.error(t("github.prLinkFailed", { number }));
            }
        } finally {
            if (generation === lookupGeneration.current) {
                setAttachLoading(false);
            }
        }
    };

    const handleLinkCommitConfirm = async () => {
        if (!canEdit) return;
        const sha = parseCommitSha(draft);
        if (!sha) {
            toast.error(t("github.commitRequired"));
            return;
        }
        if (!githubToken || repositories.length === 0) {
            toast.error(t("github.commitNeedsGithub"));
            return;
        }

        lookupAbort.current?.abort();
        const controller = new AbortController();
        lookupAbort.current = controller;
        const generation = ++lookupGeneration.current;

        setAttachLoading(true);
        try {
            const remote = await findCommitInRepositories(
                repositories,
                sha,
                githubToken,
                controller.signal
            );
            if (generation !== lookupGeneration.current) return;

            onLinkedCommitChange(remote.sha);
            closeAttach();
            toast.success(
                t("github.commitLinkedToast", {
                    sha: remote.sha.slice(0, 7),
                })
            );
        } catch (error) {
            if (generation !== lookupGeneration.current) return;
            if (controller.signal.aborted) return;

            if (isGitHubApiError(error)) {
                switch (error.status) {
                    case 401:
                    case 403: {
                        toast.error(t("github.commitAuthFailed"));

                        break;
                    }
                    case 404: {
                        toast.error(t("github.commitNotFound", { sha }));

                        break;
                    }
                    case 429: {
                        toast.error(t("github.commitRateLimited"));

                        break;
                    }
                    default: {
                        toast.error(t("github.commitLinkFailed", { sha }));
                    }
                }
            } else {
                toast.error(t("github.commitLinkFailed", { sha }));
            }
        } finally {
            if (generation === lookupGeneration.current) {
                setAttachLoading(false);
            }
        }
    };

    const handleAttachConfirm = () => {
        switch (attach) {
            case "branch": {
                handleLinkBranchConfirm();
                break;
            }
            case "commit": {
                void handleLinkCommitConfirm();
                break;
            }
            case null: {
                break;
            }
            case "pr": {
                void handleLinkPrConfirm();
                break;
            }
        }
    };

    const chooseRepository = (repositoryId: string) => {
        setChosenRepositoryId(repositoryId);
        setLastRepositoryId(user?.id, boardId, repositoryId);
    };

    const confirmPendingBranch = () => {
        if (!canEdit || !pendingBranch) return;
        const next = pendingBranch;
        setPendingBranch(null);
        linkBranch(next.repositoryId, next.branchName);
    };

    const dismissPendingBranch = () => {
        setPendingBranch(null);
    };

    return {
        attach,
        attachLoading,
        attachRepository,
        changeGitLink,
        chooseRepository,
        closeAttach,
        confirmPendingBranch,
        dismissPendingBranch,
        draft,
        handleAttachConfirm,
        openAttach,
        pendingBranch,
        setDraft,
    };
}
