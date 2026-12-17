import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { CommandPaletteIntent } from "@/features/command-palette/model/rules";

import { useTasksUiStore } from "@/entities/task";
import { useBoardColumns } from "@/features/boards";
import { resolveCreateTaskColumnGate } from "@/features/command-palette/model/resolve-create-task-column-gate";
import { shouldRemindGuestCreateTask } from "@/features/command-palette/model/rules";
import { useCommandPaletteStore } from "@/features/command-palette/model/use-command-palette-store";
import { isGuest } from "@/features/guest-mode";
import {
    resolveActiveSprintFilterIds,
    resolveCreateTaskSprint,
    useBoardSprints,
    useSprintsUiStore,
} from "@/features/sprints";
import {
    maybeSelectCreatedTask,
    useCreateTask,
    useTaskDrawerPreferencesStore,
} from "@/features/tasks";

/**
 * Creates a Task from the palette in the Board's first column and the Active
 * Sprint its toolbar shows. Call it in the palette itself, not in the list
 * the dialog unmounts: `isCreating` has to outlive a close, or reopening
 * while a create is in flight would allow a second one.
 */
export function usePaletteCreateTask({
    boardId,
    projectId,
}: {
    boardId: null | string;
    projectId: null | string;
}) {
    const { t } = useTranslation(["command", "common"]);
    const guest = isGuest();
    const { columns, columnsError, columnsReady } = useBoardColumns(
        projectId ?? "",
        boardId ?? ""
    );
    const { createTask } = useCreateTask(projectId ?? "", boardId ?? "");
    const { data: sprints = [] } = useBoardSprints(boardId ?? "");
    const boardSprintScope = useSprintsUiStore(
        (state) => state.boardSprintScope
    );
    const selectedActiveSprintIds = useSprintsUiStore(
        (state) => state.selectedActiveSprintIds
    );
    const activeSprintIds = sprints
        .filter((sprint) => sprint.state === "active")
        .map((sprint) => sprint.id);
    const filteredActiveSprintIds = resolveActiveSprintFilterIds({
        activeSprintIds,
        selectedIds: selectedActiveSprintIds,
    });
    const createTaskSprint = resolveCreateTaskSprint({
        boardSprintScope,
        selectedActiveSprintIds: filteredActiveSprintIds,
    });
    const createSprintId =
        createTaskSprint.mode === "sprint"
            ? createTaskSprint.sprintId
            : undefined;
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const openAfterCreate = useTaskDrawerPreferencesStore(
        (state) => state.openAfterCreate
    );
    const close = useCommandPaletteStore((state) => state.close);
    const [isCreating, setIsCreating] = useState(false);
    const createColumnGate = resolveCreateTaskColumnGate(
        columnsReady,
        columns[0]?.id,
        columnsError
    );

    function runCreateTask(
        intent: Extract<CommandPaletteIntent, { type: "create-task" }>
    ) {
        if (isCreating || !projectId) return;
        if (createColumnGate === "loading") {
            toast.message(t("command:columnsLoading"));
            return;
        }
        if (createColumnGate === "error") {
            toast.error(t("command:columnsLoadFailed"));
            return;
        }
        if (createColumnGate === "empty") {
            toast.error(t("command:createTaskFailed"));
            return;
        }

        // Epics never join a Sprint — skip the Active Sprint scope for them.
        const isEpic = intent.taskType === "epic";
        if (!isEpic && createTaskSprint.mode === "pick") {
            toast.error(t("board:sprints.createPickRequired"));
            return;
        }

        const firstColumn = columns[0];
        if (!firstColumn) {
            toast.error(t("command:createTaskFailed"));
            return;
        }

        setIsCreating(true);
        void createTask(firstColumn.id, intent.title, {
            sprintId: isEpic ? undefined : createSprintId,
            taskType: intent.taskType,
        })
            .then((task) => {
                if (shouldRemindGuestCreateTask(guest)) {
                    toast.message(t("command:guestCreateReminder"));
                }
                maybeSelectCreatedTask(task.id, {
                    openAfterCreate,
                    selectTask,
                });
                close();
            })
            .catch(() => {
                toast.error(t("command:createTaskFailed"));
            })
            .finally(() => {
                setIsCreating(false);
            });
    }

    return {
        createDisabled: isCreating || createColumnGate === "loading",
        runCreateTask,
    };
}
