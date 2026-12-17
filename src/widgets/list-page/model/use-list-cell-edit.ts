import {
    type InfiniteData,
    type QueryClient,
    useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { ListPage, ListTask } from "@/features/list";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { notificationsKeys } from "@/features/notifications";
import {
    EPIC_RULE_TOAST_KEY,
    epicRefusalFromError,
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
    resolveTasksProvider,
    taskDoneRefusalFromError,
    toastTaskDoneRefusal,
} from "@/features/tasks";
import {
    editedListRow,
    type ListCellEdit,
    nextLabelIds,
    revertedListRow,
} from "@/widgets/list-page/lib/list-cell-edit";

/**
 * Save one List cell: the row shows the new value at once, in every List
 * query of the Project that holds it, and the Task gets the write the Task
 * panel sends for that field. The List is not fetched again, so the row
 * stays in place even when it no longer meets the query; the Boards, the
 * Task panel and Activity are. A refused or failed write puts the field back
 * on the row, keeping any other cell's edit, and throws.
 */
export async function editListCell({
    edit,
    guest,
    projectId,
    queryClient,
    task,
}: {
    edit: ListCellEdit;
    guest: boolean;
    projectId: string;
    queryClient: QueryClient;
    /** The row as it read before the edit. */
    task: ListTask;
}): Promise<void> {
    // A List fetch on its way would bring the old value back over the new.
    await queryClient.cancelQueries({ queryKey: taskKeys.listAll(projectId) });
    const now = new Date().toISOString();
    setListRow(queryClient, projectId, task.id, (row) =>
        editedListRow(row, edit, now)
    );
    try {
        await writeListCell(guest, task.id, edit);
    } catch (error) {
        setListRow(queryClient, projectId, task.id, (row) =>
            revertedListRow(row, task, edit)
        );
        throw error;
    } finally {
        void queryClient.invalidateQueries({
            predicate: (query) => query.queryKey[1] !== "list",
            queryKey: taskKeys.all,
        });
        if (edit.kind === "assignee") {
            // A new Assignee is enrolled as a Watcher.
            void queryClient.invalidateQueries({
                queryKey: notificationsKeys.all,
            });
        }
    }
}

/**
 * The List's cell edits: `edit` saves one (see {@link editListCell}) and
 * says why when it fails, as the Task panel does; `isSaving` tells a cell
 * whose save is on its way.
 */
export function useListCellEdit(projectId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());

    const edit = useCallback(
        async (task: ListTask, cellEdit: ListCellEdit) => {
            const savingKey = cellKey(task.id, cellEdit.kind);
            setSaving((current) => new Set(current).add(savingKey));
            try {
                await editListCell({
                    edit: cellEdit,
                    guest: isGuest(),
                    projectId,
                    queryClient,
                    task,
                });
            } catch (error) {
                const doneReason = taskDoneRefusalFromError(error);
                if (doneReason) {
                    toastTaskDoneRefusal(t, doneReason);
                    return;
                }
                const parentReason = parentGateRefusalFromError(error);
                const epicReason = epicRefusalFromError(error);
                toast.error(
                    parentReason
                        ? t(PARENT_GATE_TOAST_KEY[parentReason])
                        : epicReason
                          ? t(EPIC_RULE_TOAST_KEY[epicReason])
                          : t("list.cell.saveFailed", {
                                field: t(`list.columns.${cellEdit.kind}`),
                                key: task.key,
                            })
                );
            } finally {
                setSaving((current) => {
                    const next = new Set(current);
                    next.delete(savingKey);
                    return next;
                });
            }
        },
        [projectId, queryClient, t]
    );

    const isSaving = useCallback(
        (taskId: string, kind: ListCellEdit["kind"]) =>
            saving.has(cellKey(taskId, kind)),
        [saving]
    );

    return { edit, isSaving };
}

function cellKey(taskId: string, kind: ListCellEdit["kind"]): string {
    return `${taskId}:${kind}`;
}

/** Change the row with this id in every cached List query of the Project. */
function setListRow(
    queryClient: QueryClient,
    projectId: string,
    taskId: string,
    change: (row: ListTask) => ListTask
) {
    queryClient.setQueriesData<InfiniteData<ListPage>>(
        { queryKey: taskKeys.listAll(projectId) },
        (data) =>
            data && {
                ...data,
                pages: data.pages.map((page) =>
                    page.tasks.some((row) => row.id === taskId)
                        ? {
                              ...page,
                              tasks: page.tasks.map((row) =>
                                  row.id === taskId ? change(row) : row
                              ),
                          }
                        : page
                ),
            }
    );
}

/**
 * The Task panel's write for one field. A Labels write is built from the
 * Labels the Task has right before it, so one added meanwhile stays; it
 * sends nothing when they already read as wanted.
 */
async function writeListCell(
    guest: boolean,
    taskId: string,
    edit: ListCellEdit
): Promise<void> {
    const tasksProvider = resolveTasksProvider(guest);
    switch (edit.kind) {
        case "assignee": {
            await tasksProvider.updateTaskDetails(taskId, {
                assignee_id: edit.assignee?.id ?? null,
            });
            return;
        }
        case "deadline": {
            await tasksProvider.updateTaskDetails(taskId, {
                deadline: edit.deadline,
            });
            return;
        }
        case "estimate": {
            await tasksProvider.updateTaskDetails(taskId, {
                estimate: edit.estimate,
            });
            return;
        }
        case "labels": {
            const current = await tasksProvider.fetchTaskLabelIds(taskId);
            const next = nextLabelIds(current, edit);
            const same =
                next.length === current.length &&
                next.every((id) => current.includes(id));
            if (!same) {
                await tasksProvider.updateTaskDetails(taskId, {}, next);
            }
            return;
        }
        case "priority": {
            await tasksProvider.updateTaskDetails(taskId, {
                priority: edit.priority,
            });
            return;
        }
        case "status": {
            await tasksProvider.updateTaskRecord(taskId, {
                status: edit.column.id,
            });
            return;
        }
    }
}
