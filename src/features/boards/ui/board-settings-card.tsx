import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
    BoardDefaultTaskType,
    BoardMergeTargetMode,
    BoardRepositoryBaseBranch,
} from "@/entities/board";
import type { BaseBranchDraft } from "@/features/boards/lib/base-branch-draft";
import type {
    BoardSettingsRepository,
    UpdateBoardPatch,
} from "@/features/boards/model/types";

import { columnDisplayName } from "@/entities/board-column";
import { isWorkItemTaskType, WORK_ITEM_TASK_TYPES } from "@/entities/task";
import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { parseAllowedHeadPatterns } from "@/features/boards/lib/allowed-head-patterns";
import {
    fillBlankBaseBranches,
    fromBaseBranchDraft,
    hasBlankBaseBranch,
    summarizeBaseBranches,
    toBaseBranchDraft,
} from "@/features/boards/lib/base-branch-draft";
import {
    fromMergeTargetValue,
    toMergeTargetValue,
} from "@/features/boards/lib/merge-target-value";
import { boardColumnsQuery } from "@/features/boards/model/board-columns-query";
import {
    BoardSettingsSection,
    CheckboxField,
    FieldHint,
    FieldLabel,
} from "@/features/boards/ui/board-settings-fields";
import { RepositoryBaseBranchFields } from "@/features/boards/ui/repository-base-branch-fields";
import { isGuest } from "@/features/guest-mode";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@/shared/shadcn/ui/collapsible";
import { Input } from "@/shared/shadcn/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";
import { Textarea } from "@/shared/shadcn/ui/textarea";

export function BoardSettingsCard({
    boardId,
    canDelete,
    expanded,
    initialAllowed,
    initialAutoAssignToCreator,
    initialBaseBranches,
    initialDefaultTaskType,
    initialIsDevelopment,
    initialMergeTargetColumnId,
    initialMergeTargetMode,
    initialName,
    isSaving,
    onDelete,
    onExpandedChange,
    onSave,
    projectId,
    repositories,
    showAutoAssignToCreator,
}: {
    boardId: string;
    canDelete: boolean;
    expanded: boolean;
    initialAllowed: string;
    initialAutoAssignToCreator: boolean;
    initialBaseBranches: readonly BoardRepositoryBaseBranch[];
    initialDefaultTaskType: BoardDefaultTaskType;
    initialIsDevelopment: boolean;
    initialMergeTargetColumnId: null | string;
    initialMergeTargetMode: BoardMergeTargetMode;
    initialName: string;
    isSaving: boolean;
    onDelete: () => void;
    onExpandedChange: (open: boolean) => void;
    onSave: (patch: UpdateBoardPatch) => Promise<void>;
    projectId: string;
    repositories: readonly BoardSettingsRepository[];
    showAutoAssignToCreator: boolean;
}) {
    const { t } = useTranslation("board");
    const showGitBranchSettings = repositories.length > 0;
    // Keyed by value, not identity: a Board refetch must not reset the draft.
    const initialBaseKey = JSON.stringify(
        toBaseBranchDraft(repositories, initialBaseBranches)
    );
    const initialBase = useMemo(
        () => JSON.parse(initialBaseKey) as BaseBranchDraft,
        [initialBaseKey]
    );
    const [name, setName] = useState(initialName);
    const [isDevelopment, setIsDevelopment] = useState(initialIsDevelopment);
    const [baseBranches, setBaseBranches] =
        useState<BaseBranchDraft>(initialBase);
    const [defaultTaskType, setDefaultTaskType] = useState(
        initialDefaultTaskType
    );
    const [autoAssignToCreator, setAutoAssignToCreator] = useState(
        initialAutoAssignToCreator
    );
    const [allowedRaw, setAllowedRaw] = useState(initialAllowed);
    const initialMergeTarget = toMergeTargetValue(
        initialMergeTargetMode,
        initialMergeTargetColumnId
    );
    const [mergeTarget, setMergeTarget] = useState(initialMergeTarget);

    useEffect(() => {
        setName(initialName);
        setIsDevelopment(initialIsDevelopment);
        setBaseBranches(initialBase);
        setDefaultTaskType(initialDefaultTaskType);
        setAutoAssignToCreator(initialAutoAssignToCreator);
        setAllowedRaw(initialAllowed);
        setMergeTarget(initialMergeTarget);
    }, [
        initialAllowed,
        initialAutoAssignToCreator,
        initialBase,
        initialDefaultTaskType,
        initialIsDevelopment,
        initialMergeTarget,
        initialName,
    ]);

    const showDevelopmentFields = showGitBranchSettings && isDevelopment;

    const columnsQuery = useQuery({
        ...boardColumnsQuery(
            resolveBoardsProvider(isGuest()),
            projectId,
            boardId
        ),
        enabled: expanded && showDevelopmentFields,
    });
    const columns = columnsQuery.data ?? [];
    const mergeTargetColumn = columns.find(
        (column) => toMergeTargetValue("column", column.id) === mergeTarget
    );
    const mergeTargetLabel =
        mergeTarget === "last_column"
            ? t("boards.mergeTargetLastColumn")
            : mergeTarget === "none"
              ? t("boards.mergeTargetNone")
              : mergeTargetColumn
                ? columnDisplayName(mergeTargetColumn, t)
                : "…";

    const dirty =
        name.trim() !== initialName ||
        (showGitBranchSettings && isDevelopment !== initialIsDevelopment) ||
        (showDevelopmentFields &&
            (mergeTarget !== initialMergeTarget ||
                parseAllowedHeadPatterns(allowedRaw).join("\n") !==
                    parseAllowedHeadPatterns(initialAllowed).join("\n") ||
                repositories.some(
                    (repository) =>
                        (baseBranches[repository.id] ?? "").trim() !==
                        (initialBase[repository.id] ?? "")
                ))) ||
        defaultTaskType !== initialDefaultTaskType ||
        (showAutoAssignToCreator &&
            autoAssignToCreator !== initialAutoAssignToCreator);

    const branchSummary = summarizeBaseBranches(repositories, baseBranches);
    const branchTone =
        branchSummary === "main" || branchSummary === "master"
            ? "border-transparent bg-emerald-500/20 text-emerald-400"
            : "border-transparent bg-sky-500/20 text-sky-400";

    return (
        <li>
            <Collapsible onOpenChange={onExpandedChange} open={expanded}>
                <div className="rounded-md border border-border bg-card">
                    <CollapsibleTrigger className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50">
                        <ChevronDown
                            aria-hidden
                            className={cn(
                                "size-4 shrink-0 text-muted-foreground transition-transform",
                                expanded ? "" : "-rotate-90"
                            )}
                        />
                        <span className="min-w-0 flex-1 truncate text-ui font-medium">
                            {initialName || name || t("boards.defaultNewName")}
                        </span>
                        {dirty ? (
                            <Badge
                                className="shrink-0 rounded-sm font-mono text-[0.625rem]"
                                variant="outline"
                            >
                                {t("boards.unsaved")}
                            </Badge>
                        ) : undefined}
                        <Badge
                            className="shrink-0 rounded-sm px-1.5 font-mono text-[0.625rem]"
                            variant="outline"
                        >
                            {t(`taskType.${defaultTaskType}`)}
                        </Badge>
                        {showGitBranchSettings && isDevelopment ? (
                            <Badge
                                className={cn(
                                    "shrink-0 rounded-sm px-1.5 font-mono text-[0.625rem]",
                                    branchTone
                                )}
                                variant="secondary"
                            >
                                {branchSummary || "—"}
                            </Badge>
                        ) : undefined}
                    </CollapsibleTrigger>

                    <CollapsibleContent>
                        <BoardSettingsSection
                            title={t("boards.sectionGeneral")}
                        >
                            <div className="flex flex-col gap-1.5 sm:max-w-md">
                                <FieldLabel htmlFor={`board-name-${boardId}`}>
                                    {t("boards.name")}
                                </FieldLabel>
                                <Input
                                    id={`board-name-${boardId}`}
                                    onChange={(event) =>
                                        setName(event.target.value)
                                    }
                                    value={name}
                                />
                            </div>
                        </BoardSettingsSection>

                        {showGitBranchSettings ? (
                            <BoardSettingsSection
                                title={t("boards.sectionGit")}
                            >
                                <CheckboxField
                                    checked={isDevelopment}
                                    hint={t("boards.isDevelopmentHint")}
                                    id={`board-is-dev-${boardId}`}
                                    label={t("boards.isDevelopment")}
                                    onCheckedChange={(next) => {
                                        setIsDevelopment(next);
                                        if (next) {
                                            setBaseBranches((current) =>
                                                fillBlankBaseBranches(
                                                    repositories,
                                                    current
                                                )
                                            );
                                        }
                                    }}
                                />
                                {showDevelopmentFields ? (
                                    <>
                                        <div className="sm:max-w-md">
                                            <RepositoryBaseBranchFields
                                                idPrefix={`board-base-${boardId}`}
                                                onChange={(
                                                    repositoryId,
                                                    value
                                                ) =>
                                                    setBaseBranches(
                                                        (current) => ({
                                                            ...current,
                                                            [repositoryId]:
                                                                value,
                                                        })
                                                    )
                                                }
                                                repositories={repositories}
                                                stacked
                                                values={baseBranches}
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1.5 sm:max-w-md">
                                            <FieldLabel
                                                htmlFor={`board-patterns-${boardId}`}
                                            >
                                                {t("boards.allowedPatterns")}
                                            </FieldLabel>
                                            <Textarea
                                                aria-describedby={`board-patterns-${boardId}-hint`}
                                                className="min-h-24 font-mono text-sm"
                                                id={`board-patterns-${boardId}`}
                                                onChange={(event) =>
                                                    setAllowedRaw(
                                                        event.target.value
                                                    )
                                                }
                                                placeholder={"feature/*\nfix/*"}
                                                value={allowedRaw}
                                            />
                                            <FieldHint
                                                id={`board-patterns-${boardId}-hint`}
                                            >
                                                {t(
                                                    "boards.allowedPatternsHint"
                                                )}
                                            </FieldHint>
                                        </div>
                                        <div className="flex flex-col gap-1.5 sm:max-w-md">
                                            <FieldLabel
                                                htmlFor={`board-merge-target-${boardId}`}
                                            >
                                                {t("boards.mergeTarget")}
                                            </FieldLabel>
                                            <Select
                                                disabled={
                                                    columnsQuery.isPending
                                                }
                                                onValueChange={(value) => {
                                                    if (
                                                        typeof value ===
                                                        "string"
                                                    ) {
                                                        setMergeTarget(value);
                                                    }
                                                }}
                                                value={mergeTarget}
                                            >
                                                <SelectTrigger
                                                    aria-describedby={`board-merge-target-${boardId}-hint`}
                                                    className="w-full"
                                                    id={`board-merge-target-${boardId}`}
                                                >
                                                    <span className="min-w-0 truncate">
                                                        {mergeTargetLabel}
                                                    </span>
                                                </SelectTrigger>
                                                <SelectContent
                                                    alignItemWithTrigger={false}
                                                >
                                                    <SelectItem value="last_column">
                                                        {t(
                                                            "boards.mergeTargetLastColumn"
                                                        )}
                                                    </SelectItem>
                                                    {columns.map((column) => (
                                                        <SelectItem
                                                            key={column.id}
                                                            value={toMergeTargetValue(
                                                                "column",
                                                                column.id
                                                            )}
                                                        >
                                                            {columnDisplayName(
                                                                column,
                                                                t
                                                            )}
                                                        </SelectItem>
                                                    ))}
                                                    <SelectItem value="none">
                                                        {t(
                                                            "boards.mergeTargetNone"
                                                        )}
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <FieldHint
                                                id={`board-merge-target-${boardId}-hint`}
                                            >
                                                {columnsQuery.isError
                                                    ? t(
                                                          "boards.mergeTargetLoadFailed"
                                                      )
                                                    : t(
                                                          "boards.mergeTargetHint"
                                                      )}
                                            </FieldHint>
                                        </div>
                                    </>
                                ) : undefined}
                            </BoardSettingsSection>
                        ) : undefined}

                        <BoardSettingsSection
                            title={t("boards.sectionNewTasks")}
                        >
                            <div className="flex flex-col gap-1.5 sm:max-w-md">
                                <FieldLabel
                                    htmlFor={`board-default-type-${boardId}`}
                                >
                                    {t("boards.defaultTaskType")}
                                </FieldLabel>
                                <Select
                                    onValueChange={(value) => {
                                        if (isWorkItemTaskType(value)) {
                                            setDefaultTaskType(value);
                                        }
                                    }}
                                    value={defaultTaskType}
                                >
                                    <SelectTrigger
                                        aria-describedby={`board-default-type-${boardId}-hint`}
                                        className="w-full"
                                        id={`board-default-type-${boardId}`}
                                    >
                                        <span>
                                            {t(`taskType.${defaultTaskType}`)}
                                        </span>
                                    </SelectTrigger>
                                    <SelectContent alignItemWithTrigger={false}>
                                        {WORK_ITEM_TASK_TYPES.map((type) => (
                                            <SelectItem key={type} value={type}>
                                                {t(`taskType.${type}`)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FieldHint
                                    id={`board-default-type-${boardId}-hint`}
                                >
                                    {t("boards.defaultTaskTypeHint")}
                                </FieldHint>
                            </div>
                            {showAutoAssignToCreator ? (
                                <CheckboxField
                                    checked={autoAssignToCreator}
                                    hint={t("boards.autoAssignToMeHint")}
                                    id={`board-auto-assign-${boardId}`}
                                    label={t("boards.autoAssignToMe")}
                                    onCheckedChange={setAutoAssignToCreator}
                                />
                            ) : undefined}
                        </BoardSettingsSection>

                        <div className="border-t border-border px-3.5 py-3">
                            <Button
                                disabled={
                                    !dirty ||
                                    isSaving ||
                                    !name.trim() ||
                                    (showDevelopmentFields &&
                                        hasBlankBaseBranch(
                                            repositories,
                                            baseBranches
                                        ))
                                }
                                onClick={() =>
                                    void onSave({
                                        ...(showGitBranchSettings
                                            ? isDevelopment
                                                ? {
                                                      allowed_head_patterns:
                                                          parseAllowedHeadPatterns(
                                                              allowedRaw
                                                          ),
                                                      is_development: true,
                                                      repository_base_branches:
                                                          fromBaseBranchDraft(
                                                              repositories,
                                                              baseBranches
                                                          ),
                                                      ...fromMergeTargetValue(
                                                          mergeTarget
                                                      ),
                                                  }
                                                : {
                                                      is_development: false,
                                                  }
                                            : {}),
                                        ...(showAutoAssignToCreator
                                            ? {
                                                  auto_assign_to_creator:
                                                      autoAssignToCreator,
                                              }
                                            : {}),
                                        default_task_type: defaultTaskType,
                                        name: name.trim(),
                                    })
                                }
                                size="sm"
                                variant={dirty ? "default" : "secondary"}
                            >
                                {t("boards.save")}
                            </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-3.5 py-3">
                            <Button
                                aria-describedby={
                                    canDelete
                                        ? undefined
                                        : `board-delete-${boardId}-hint`
                                }
                                className="-ml-2.5 text-muted-foreground hover:text-destructive"
                                disabled={!canDelete}
                                onClick={onDelete}
                                size="sm"
                                variant="ghost"
                            >
                                <Trash2 data-icon="inline-start" />
                                {t("boards.delete")}
                            </Button>
                            {canDelete ? undefined : (
                                <FieldHint id={`board-delete-${boardId}-hint`}>
                                    {t("boards.deleteLastBoard")}
                                </FieldHint>
                            )}
                        </div>
                    </CollapsibleContent>
                </div>
            </Collapsible>
        </li>
    );
}
