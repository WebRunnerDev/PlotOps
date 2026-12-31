import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Project } from "@/entities/project";
import type { GitHubRepo } from "@/features/projects/model/types";

import {
    canAddRepositoryToProject,
    PROJECT_REPOSITORIES_CAP,
    TEAM_PROJECTS_CAP,
} from "@/entities/project";
import { useAuth } from "@/features/auth";
import { GitHubReconnectButton } from "@/features/auth/ui";
import { useIsGuest } from "@/features/guest-mode";
import { GitHubMissingRepoScopeError } from "@/features/projects/api/github-api";
import {
    GitHubRepositoryAccessError,
    githubRepositoryAccessReason,
} from "@/features/projects/api/verify-github-repositories-api";
import {
    defaultProjectNameFromRepos,
    isValidProjectName,
    isValidProjectSlug,
    suggestProjectSlug,
} from "@/features/projects/model/build-create-project-input";
import { useGitHubRepos } from "@/features/projects/model/use-github-repos";
import { useCreateProject } from "@/features/projects/model/use-projects";
import { GithubAppPickerHint } from "@/features/projects/ui/github-app-picker-hint";
import { RepoOption } from "@/features/projects/ui/repo-option";
import { SuggestCollaboratorsStep } from "@/features/projects/ui/suggest-collaborators-step";
import { isAlreadyTaken } from "@/shared/lib/already-taken-error";
import { isCapExceeded } from "@/shared/lib/is-cap-exceeded";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/shared/shadcn/ui/dialog";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import { ScrollArea } from "@/shared/shadcn/ui/scroll-area";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type AddProjectDialogProperties = {
    accessToken: null | string;
    connectedProjects: Project[];
    onOpenChange: (open: boolean) => void;
    open: boolean;
    teamId: string;
    /** Null in Guest Mode, which has no Supabase user. */
    userId: null | string;
};

type CreateProjectMode = "github" | "name-only";

type DialogStep =
    | { kind: "create" }
    | { kind: "suggest-collaborators"; owner: string; repo: string };

export function AddProjectDialog({
    accessToken,
    connectedProjects,
    onOpenChange,
    open,
    teamId,
    userId,
}: AddProjectDialogProperties) {
    const { t } = useTranslation("home");
    const { githubTokenRestoring } = useAuth();
    const guest = useIsGuest();
    const [mode, setMode] = useState<CreateProjectMode>("github");
    const [step, setStep] = useState<DialogStep>({ kind: "create" });
    const [search, setSearch] = useState("");
    const [name, setName] = useState("");
    const [slug, setSlug] = useState("");
    const [slugTouched, setSlugTouched] = useState(false);
    const [selectedRepos, setSelectedRepos] = useState<GitHubRepo[]>([]);
    const [repoProjectName, setRepoProjectName] = useState("");
    const [repoProjectNameTouched, setRepoProjectNameTouched] = useState(false);
    const createProject = useCreateProject();
    const {
        data: repos = [],
        error,
        isLoading,
    } = useGitHubRepos(accessToken, userId);

    useEffect(() => {
        if (!open) {
            setMode("github");
            setStep({ kind: "create" });
            setSearch("");
            setName("");
            setSlug("");
            setSlugTouched(false);
            setSelectedRepos([]);
            setRepoProjectName("");
            setRepoProjectNameTouched(false);
        }
    }, [open]);

    /** github_repo_id → name of the Team's Project that already links it. */
    const linkedProjectByRepoId = useMemo(() => {
        const linked = new Map<number, string>();
        for (const project of connectedProjects) {
            for (const repo of project.repositories) {
                linked.set(repo.github_repo_id, project.name);
            }
        }
        return linked;
    }, [connectedProjects]);

    const visibleRepos = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return repos;

        return repos.filter(
            (repo) =>
                repo.full_name.toLowerCase().includes(query) ||
                repo.description?.toLowerCase().includes(query)
        );
    }, [repos, search]);

    const selectedRepoIds = useMemo(
        () => new Set(selectedRepos.map((repo) => repo.id)),
        [selectedRepos]
    );
    const repoCapReached = !canAddRepositoryToProject(selectedRepos.length, {
        isGuest: guest,
    });

    const toggleRepo = (repo: GitHubRepo, checked: boolean) => {
        const next = checked
            ? selectedRepoIds.has(repo.id) ||
              !canAddRepositoryToProject(selectedRepos.length, {
                  isGuest: guest,
              })
                ? selectedRepos
                : [...selectedRepos, repo]
            : selectedRepos.filter((selected) => selected.id !== repo.id);
        setSelectedRepos(next);
        if (!repoProjectNameTouched) {
            setRepoProjectName(defaultProjectNameFromRepos(next));
        }
    };

    const canSubmitRepos =
        selectedRepos.length > 0 &&
        isValidProjectName(repoProjectName) &&
        !createProject.isPending;

    const canSubmitNameOnly =
        isValidProjectName(name) &&
        isValidProjectSlug(slug) &&
        !createProject.isPending;

    const handleReposSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!canSubmitRepos) return;
        const [first] = selectedRepos;

        try {
            await createProject.mutateAsync({
                mode: "github",
                name: repoProjectName,
                repos: selectedRepos,
                teamId,
            });
            if (accessToken && first) {
                setStep({
                    kind: "suggest-collaborators",
                    owner: first.owner.login,
                    repo: first.name,
                });
                return;
            }
            onOpenChange(false);
        } catch (connectError) {
            const accessReason = githubRepositoryAccessReason(connectError);
            toast.error(
                accessReason === "no_access"
                    ? t("createProjectNoAccess", {
                          repositories:
                              connectError instanceof
                              GitHubRepositoryAccessError
                                  ? connectError.repositories.join(", ")
                                  : selectedRepos
                                        .map((repo) => repo.full_name)
                                        .join(", "),
                      })
                    : accessReason === "unavailable"
                      ? t("createProjectVerifyUnavailable")
                      : isCapExceeded(connectError, "team_projects_cap")
                        ? t("addProjectCapReached", { cap: TEAM_PROJECTS_CAP })
                        : isCapExceeded(
                                connectError,
                                "project_repositories_cap"
                            )
                          ? t("createProjectRepoCapReached", {
                                cap: PROJECT_REPOSITORIES_CAP,
                            })
                          : isAlreadyTaken(connectError)
                            ? t("createProjectDuplicate")
                            : t("createProjectFailed")
            );
        }
    };

    const handleNameOnlySubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!canSubmitNameOnly) return;

        try {
            await createProject.mutateAsync({
                mode: "name-only",
                name,
                slug,
                teamId,
            });
            onOpenChange(false);
        } catch (createError) {
            toast.error(
                isCapExceeded(createError, "team_projects_cap")
                    ? t("addProjectCapReached", { cap: TEAM_PROJECTS_CAP })
                    : isAlreadyTaken(createError)
                      ? t("createProjectSlugDuplicate")
                      : t("createNameOnlyProjectFailed")
            );
        }
    };

    const missingRepoScope = error instanceof GitHubMissingRepoScopeError;
    // Guest Mode lists the fake demo account's repositories, no token needed.
    const hasGitHubToken = guest || Boolean(accessToken);
    const suggesting =
        step.kind === "suggest-collaborators" && Boolean(accessToken);

    return (
        <Dialog
            onOpenChange={(next) => {
                if (!next && createProject.isPending) return;
                onOpenChange(next);
            }}
            open={open}
        >
            <DialogContent
                className={
                    mode === "github" && !suggesting
                        ? "flex h-[min(80vh,640px)] max-h-[min(80vh,640px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
                        : "flex max-h-[min(80vh,640px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
                }
            >
                <DialogHeader className="border-b border-border px-4 py-3">
                    <DialogTitle>
                        {suggesting
                            ? t("collaboratorSuggestTitle")
                            : t("addProjectTitle")}
                    </DialogTitle>
                    <DialogDescription>
                        {suggesting
                            ? t("collaboratorSuggestSubtitle", {
                                  repo: `${step.owner}/${step.repo}`,
                              })
                            : t("addProjectSubtitle")}
                    </DialogDescription>
                </DialogHeader>

                {suggesting && accessToken ? (
                    <SuggestCollaboratorsStep
                        accessToken={accessToken}
                        onDone={() => onOpenChange(false)}
                        owner={step.owner}
                        repo={step.repo}
                        teamId={teamId}
                    />
                ) : (
                    <>
                        <div
                            aria-label={t("createProjectModeLabel")}
                            className="flex flex-wrap gap-2 border-b border-border px-4 py-3"
                            role="group"
                        >
                            {(
                                [
                                    ["github", t("createProjectModeGitHub")],
                                    [
                                        "name-only",
                                        t("createProjectModeNameOnly"),
                                    ],
                                ] as const
                            ).map(([value, label]) => (
                                <Button
                                    aria-pressed={mode === value}
                                    disabled={createProject.isPending}
                                    key={value}
                                    onClick={() => {
                                        setMode(value);
                                    }}
                                    size="sm"
                                    type="button"
                                    variant={
                                        mode === value ? "default" : "outline"
                                    }
                                >
                                    {label}
                                </Button>
                            ))}
                        </div>

                        {mode === "github" ? (
                            <>
                                {hasGitHubToken ? (
                                    <form
                                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                                        onSubmit={(event) =>
                                            void handleReposSubmit(event)
                                        }
                                    >
                                        <div className="flex shrink-0 flex-col gap-2 border-b border-border px-4 py-3">
                                            <Input
                                                aria-label={t(
                                                    "searchReposLabel"
                                                )}
                                                onChange={(event) =>
                                                    setSearch(
                                                        event.target.value
                                                    )
                                                }
                                                placeholder={t("searchRepos")}
                                                type="search"
                                                value={search}
                                            />
                                            <p
                                                aria-live="polite"
                                                className="text-meta text-muted-foreground"
                                            >
                                                {repoCapReached
                                                    ? t(
                                                          "createProjectReposCapHint",
                                                          {
                                                              cap: PROJECT_REPOSITORIES_CAP,
                                                          }
                                                      )
                                                    : guest
                                                      ? t(
                                                            "createProjectReposSelectedUncapped",
                                                            {
                                                                count: selectedRepos.length,
                                                            }
                                                        )
                                                      : t(
                                                            "createProjectReposSelected",
                                                            {
                                                                cap: PROJECT_REPOSITORIES_CAP,
                                                                count: selectedRepos.length,
                                                            }
                                                        )}
                                            </p>
                                            {error ? undefined : (
                                                <GithubAppPickerHint
                                                    accessToken={accessToken}
                                                    userId={userId}
                                                />
                                            )}
                                        </div>

                                        <ScrollArea className="min-h-0 flex-1">
                                            <div className="p-2 pr-3">
                                                {isLoading && (
                                                    <div className="flex items-center justify-center gap-2 px-3 py-8 text-sm text-muted-foreground">
                                                        <Spinner />
                                                        {t("loadingRepos")}
                                                    </div>
                                                )}

                                                {error && (
                                                    <Alert
                                                        className="mx-2"
                                                        variant="destructive"
                                                    >
                                                        <AlertDescription className="flex flex-col gap-3">
                                                            <span>
                                                                {missingRepoScope
                                                                    ? t(
                                                                          "reposScopeError"
                                                                      )
                                                                    : t(
                                                                          "reposError"
                                                                      )}
                                                            </span>
                                                            {missingRepoScope && (
                                                                <GitHubReconnectButton
                                                                    className="self-start"
                                                                    size="sm"
                                                                />
                                                            )}
                                                        </AlertDescription>
                                                    </Alert>
                                                )}

                                                {!isLoading &&
                                                    !error &&
                                                    visibleRepos.length ===
                                                        0 && (
                                                        <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                                                            {t("noReposFound")}
                                                        </p>
                                                    )}

                                                <ul className="flex flex-col gap-1">
                                                    {visibleRepos.map(
                                                        (repo) => (
                                                            <RepoOption
                                                                checked={selectedRepoIds.has(
                                                                    repo.id
                                                                )}
                                                                disabled={
                                                                    createProject.isPending
                                                                }
                                                                key={repo.id}
                                                                linkedProjectName={linkedProjectByRepoId.get(
                                                                    repo.id
                                                                )}
                                                                onToggle={(
                                                                    checked
                                                                ) => {
                                                                    toggleRepo(
                                                                        repo,
                                                                        checked
                                                                    );
                                                                }}
                                                                repo={repo}
                                                                selectionFull={
                                                                    repoCapReached
                                                                }
                                                            />
                                                        )
                                                    )}
                                                </ul>
                                            </div>
                                        </ScrollArea>

                                        <div className="flex shrink-0 flex-col gap-3 border-t border-border px-4 py-3">
                                            <div className="flex flex-col gap-2">
                                                <Label htmlFor="repo-project-name">
                                                    {t("projectNameLabel")}
                                                </Label>
                                                <Input
                                                    disabled={
                                                        createProject.isPending ||
                                                        selectedRepos.length ===
                                                            0
                                                    }
                                                    id="repo-project-name"
                                                    onChange={(event) => {
                                                        setRepoProjectNameTouched(
                                                            true
                                                        );
                                                        setRepoProjectName(
                                                            event.target.value
                                                        );
                                                    }}
                                                    placeholder={t(
                                                        selectedRepos.length > 1
                                                            ? "createProjectReposNameRequired"
                                                            : "createProjectReposNamePlaceholder"
                                                    )}
                                                    value={repoProjectName}
                                                />
                                                {selectedRepos.length > 1 ? (
                                                    <p className="text-meta text-muted-foreground">
                                                        {t(
                                                            "createProjectReposNameHint"
                                                        )}
                                                    </p>
                                                ) : undefined}
                                            </div>
                                            <DialogFooter className="px-0 sm:justify-end">
                                                <Button
                                                    disabled={
                                                        createProject.isPending
                                                    }
                                                    onClick={() =>
                                                        onOpenChange(false)
                                                    }
                                                    type="button"
                                                    variant="outline"
                                                >
                                                    {t("createProjectCancel")}
                                                </Button>
                                                <Button
                                                    disabled={!canSubmitRepos}
                                                    type="submit"
                                                >
                                                    {createProject.isPending ? (
                                                        <Spinner data-icon="inline-start" />
                                                    ) : null}
                                                    {t(
                                                        "createProjectReposConfirm",
                                                        {
                                                            count: selectedRepos.length,
                                                        }
                                                    )}
                                                </Button>
                                            </DialogFooter>
                                        </div>
                                    </form>
                                ) : (
                                    <div className="flex flex-1 flex-col gap-3 p-4">
                                        {githubTokenRestoring ? undefined : (
                                            <Alert>
                                                <AlertDescription>
                                                    {t("githubRequired")}
                                                </AlertDescription>
                                            </Alert>
                                        )}
                                        <GitHubReconnectButton className="self-start" />
                                    </div>
                                )}
                            </>
                        ) : (
                            <form
                                className="flex flex-col gap-4 p-4"
                                onSubmit={(event) =>
                                    void handleNameOnlySubmit(event)
                                }
                            >
                                <div className="flex flex-col gap-2">
                                    <Label htmlFor="project-name">
                                        {t("projectNameLabel")}
                                    </Label>
                                    <Input
                                        autoFocus
                                        disabled={createProject.isPending}
                                        id="project-name"
                                        onChange={(event) => {
                                            const nextName = event.target.value;
                                            setName(nextName);
                                            if (!slugTouched) {
                                                setSlug(
                                                    suggestProjectSlug(nextName)
                                                );
                                            }
                                        }}
                                        placeholder={t(
                                            "projectNamePlaceholder"
                                        )}
                                        value={name}
                                    />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <Label htmlFor="project-slug">
                                        {t("projectSlugLabel")}
                                    </Label>
                                    <Input
                                        className="font-mono"
                                        disabled={createProject.isPending}
                                        id="project-slug"
                                        onChange={(event) => {
                                            setSlugTouched(true);
                                            setSlug(event.target.value);
                                        }}
                                        placeholder={t(
                                            "projectSlugPlaceholder"
                                        )}
                                        spellCheck={false}
                                        value={slug}
                                    />
                                    <p className="text-meta text-muted-foreground">
                                        {t("projectSlugHint")}
                                    </p>
                                </div>
                                <DialogFooter className="px-0 sm:justify-end">
                                    <Button
                                        disabled={createProject.isPending}
                                        onClick={() => onOpenChange(false)}
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("createProjectCancel")}
                                    </Button>
                                    <Button
                                        disabled={!canSubmitNameOnly}
                                        type="submit"
                                    >
                                        {createProject.isPending ? (
                                            <Spinner data-icon="inline-start" />
                                        ) : null}
                                        {t("createNameOnlyProjectConfirm")}
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
