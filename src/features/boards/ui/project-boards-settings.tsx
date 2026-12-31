import { skipToken, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { BaseBranchDraft } from "@/features/boards/lib/base-branch-draft";
import type { BoardSettingsRepository } from "@/features/boards/model/types";

import { taskKeys } from "@/entities/task";
import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import {
    buildCreateBoardInput,
    hasBlankBaseBranch,
    toBaseBranchDraft,
} from "@/features/boards/lib/base-branch-draft";
import { boardDeleteErrorMessage } from "@/features/boards/lib/board-delete-error";
import {
    useBoardMutations,
    useProjectBoards,
} from "@/features/boards/model/use-project-boards";
import { BoardSettingsCard } from "@/features/boards/ui/board-settings-card";
import {
    CheckboxField,
    FieldLabel,
} from "@/features/boards/ui/board-settings-fields";
import { RepositoryBaseBranchFields } from "@/features/boards/ui/repository-base-branch-fields";
import { isGuest } from "@/features/guest-mode";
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
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

type ProjectBoardsSettingsProperties = {
    projectId: string;
    /**
     * The Project's Repositories, oldest first. Development settings (Base
     * branch per Repository + Allowed head patterns) show only when non-empty.
     */
    repositories?: readonly BoardSettingsRepository[];
    showAutoAssignToCreator?: boolean;
};

export function ProjectBoardsSettings({
    projectId,
    repositories = [],
    showAutoAssignToCreator = false,
}: ProjectBoardsSettingsProperties) {
    const { t } = useTranslation("board");
    const showGitBranchSettings = repositories.length > 0;
    const navigate = useNavigate();
    const {
        data: boards = [],
        isError,
        isPending,
        refetch,
    } = useProjectBoards(projectId);
    const {
        createBoard,
        deleteBoard,
        isCreating,
        isDeleting,
        isUpdating,
        updateBoard,
    } = useBoardMutations(projectId);
    const [deleteId, setDeleteId] = useState<null | string>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [newName, setNewName] = useState("");
    const [newIsDevelopment, setNewIsDevelopment] = useState(
        showGitBranchSettings
    );
    const [newBaseBranches, setNewBaseBranches] = useState<BaseBranchDraft>(
        () => toBaseBranchDraft(repositories, [])
    );
    const [expandedId, setExpandedId] = useState<null | string>(null);

    const { data: hasTasks, isLoading: isCheckingTasks } = useQuery({
        queryFn: deleteId
            ? () => resolveBoardsProvider(isGuest()).boardHasTasks(deleteId)
            : skipToken,
        queryKey: taskKeys.boardHasTasks(projectId, deleteId ?? ""),
    });

    const openBoard = (boardId: string) => {
        setDeleteId(null);
        void navigate({
            params: { boardId, projectId },
            to: "/projects/$projectId/boards/$boardId",
        });
    };

    const openCreate = () => {
        setNewName("");
        setNewIsDevelopment(showGitBranchSettings);
        setNewBaseBranches(toBaseBranchDraft(repositories, []));
        setCreateOpen(true);
    };

    const handleCreate = async () => {
        await createBoard(
            newName.trim() || t("boards.defaultNewName"),
            buildCreateBoardInput(
                repositories,
                newIsDevelopment,
                newBaseBranches
            )
        );
        setCreateOpen(false);
        setNewName("");
        setNewIsDevelopment(showGitBranchSettings);
        setNewBaseBranches(toBaseBranchDraft(repositories, []));
        toast.success(t("boards.created"));
    };

    return (
        <section className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-h3">{t("boards.settingsTitle")}</h2>
                    <Button onClick={openCreate} size="sm" variant="outline">
                        <Plus data-icon="inline-start" />
                        {t("boards.addBoard")}
                    </Button>
                </div>
                <div aria-hidden className="h-px w-12 bg-primary/55" />
                <p className="text-ui text-muted-foreground">
                    {t("boards.settingsDescription")}
                </p>
            </div>

            {isPending ? (
                <div className="flex items-center gap-2 text-ui text-muted-foreground">
                    <Spinner className="size-4" />
                    {t("boards.loading")}
                </div>
            ) : isError ? (
                <div className="flex flex-col gap-3">
                    <Alert variant="destructive">
                        <AlertDescription>
                            {t("boardsLoadFailed")}
                        </AlertDescription>
                    </Alert>
                    <Button
                        onClick={() => void refetch()}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {t("git.retry")}
                    </Button>
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {boards.map((board) => (
                        <BoardSettingsCard
                            boardId={board.id}
                            canDelete={boards.length > 1}
                            expanded={expandedId === board.id}
                            initialAllowed={board.allowedHeadPatterns.join(
                                "\n"
                            )}
                            initialAutoAssignToCreator={
                                board.autoAssignToCreator
                            }
                            initialBaseBranches={board.repositoryBaseBranches}
                            initialDefaultTaskType={board.defaultTaskType}
                            initialIsDevelopment={board.isDevelopment}
                            initialMergeTargetColumnId={
                                board.mergeTargetColumnId
                            }
                            initialMergeTargetMode={board.mergeTargetMode}
                            initialName={board.name}
                            isSaving={isUpdating}
                            key={board.id}
                            onDelete={() => setDeleteId(board.id)}
                            onExpandedChange={(open) =>
                                setExpandedId(open ? board.id : null)
                            }
                            onSave={async (patch) => {
                                await updateBoard(board.id, patch);
                                toast.success(t("boards.saved"));
                            }}
                            projectId={projectId}
                            repositories={repositories}
                            showAutoAssignToCreator={showAutoAssignToCreator}
                        />
                    ))}
                </ul>
            )}

            <Dialog onOpenChange={setCreateOpen} open={createOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("boards.createTitle")}</DialogTitle>
                        <DialogDescription>
                            {t("boards.createDescription")}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-1.5">
                            <FieldLabel htmlFor="settings-board-name">
                                {t("boards.name")}
                            </FieldLabel>
                            <Input
                                id="settings-board-name"
                                onChange={(event) =>
                                    setNewName(event.target.value)
                                }
                                placeholder={t("boards.namePlaceholder")}
                                value={newName}
                            />
                        </div>
                        {showGitBranchSettings ? (
                            <>
                                <CheckboxField
                                    checked={newIsDevelopment}
                                    hint={t("boards.isDevelopmentHint")}
                                    id="settings-board-is-dev"
                                    label={t("boards.isDevelopment")}
                                    onCheckedChange={setNewIsDevelopment}
                                />
                                {newIsDevelopment ? (
                                    <RepositoryBaseBranchFields
                                        idPrefix="settings-board-base"
                                        onChange={(repositoryId, value) =>
                                            setNewBaseBranches((current) => ({
                                                ...current,
                                                [repositoryId]: value,
                                            }))
                                        }
                                        repositories={repositories}
                                        values={newBaseBranches}
                                    />
                                ) : undefined}
                            </>
                        ) : undefined}
                    </div>
                    <DialogFooter>
                        <Button
                            onClick={() => setCreateOpen(false)}
                            variant="ghost"
                        >
                            {t("boards.cancel")}
                        </Button>
                        <Button
                            disabled={
                                isCreating ||
                                (showGitBranchSettings &&
                                    newIsDevelopment &&
                                    hasBlankBaseBranch(
                                        repositories,
                                        newBaseBranches
                                    ))
                            }
                            onClick={() => void handleCreate()}
                            type="button"
                        >
                            {isCreating ? (
                                <Spinner data-icon="inline-start" />
                            ) : undefined}
                            {t("boards.createConfirm")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                cancelLabel={t("boards.cancel")}
                confirmDisabled={isCheckingTasks || !deleteId}
                confirmIcon={
                    isCheckingTasks ? (
                        <Spinner data-icon="inline-start" />
                    ) : hasTasks ? (
                        <ExternalLink data-icon="inline-start" />
                    ) : (
                        <Trash2 data-icon="inline-start" />
                    )
                }
                confirmLabel={
                    isCheckingTasks
                        ? t("boards.deleteChecking")
                        : hasTasks
                          ? t("boards.openBoard")
                          : t("boards.deleteConfirm")
                }
                confirmVariant={
                    isCheckingTasks || hasTasks ? "default" : "destructive"
                }
                description={
                    isCheckingTasks
                        ? t("boards.deleteChecking")
                        : hasTasks
                          ? t("boards.deleteHasTasks")
                          : t("boards.deleteDescription")
                }
                onCancel={() => setDeleteId(null)}
                onConfirm={async () => {
                    if (!deleteId) return;
                    if (hasTasks) {
                        openBoard(deleteId);
                        return;
                    }
                    try {
                        await deleteBoard(deleteId);
                        toast.success(t("boards.deleted"));
                    } catch (error) {
                        toast.error(boardDeleteErrorMessage(t, error));
                    } finally {
                        setDeleteId(null);
                    }
                }}
                open={Boolean(deleteId)}
                pending={isDeleting}
                size="default"
                title={
                    hasTasks
                        ? t("boards.deleteBlockedTitle")
                        : t("boards.deleteTitle")
                }
            />
        </section>
    );
}
