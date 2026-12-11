import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { ListField } from "@/features/list";

import { columnDisplayName } from "@/entities/board-column";
import { useColumnsByBoardId, useProjectBoards } from "@/features/boards";
import {
    type ProjectCustomField,
    useProjectCustomFields,
} from "@/features/custom-fields";
import { isGuest } from "@/features/guest-mode";
import { useProjectLabels } from "@/features/labels";
import { LIST_BACKLOG_SPRINT } from "@/features/list";
import { useProjectPeople } from "@/features/projects";
import {
    resolveSprintsProvider,
    type Sprint,
    sprintKeys,
} from "@/features/sprints";
import {
    TASK_PRIORITIES,
    TASK_TYPES,
    useProjectEpics,
    useProjectTasks,
} from "@/features/tasks";

/** What the condition builder offers for each value field. */
export type ListOptions = {
    customFields: ProjectCustomField[];
    /** Some values are still on their way: no "Unknown", no "nothing to choose". */
    loading: boolean;
    values: Partial<Record<ListField, ListValueOption[]>>;
};

/** One value a condition can pick. */
export type ListValueOption = {
    label: string;
    value: string;
};

const NO_BOARDS: never[] = [];

const SPRINT_STATE_ORDER: Record<Sprint["state"], number> = {
    active: 0,
    canceled: 3,
    closed: 2,
    draft: 1,
};

/**
 * Every Board's Sprints in one array. Module-level, so TanStack keeps the
 * combined array while the results do not change.
 */
const allSprints = (results: Array<{ data?: Sprint[] }>): Sprint[] =>
    results.flatMap((result) => result.data ?? []);

/**
 * Values for the condition builder: Boards, columns by name, people, Labels,
 * Epics, Sprints of every Board, Parent Tasks and Custom fields. Ids in the URL
 * that no longer match an option still show, as "Unknown".
 */
export function useListOptions(projectId: string): ListOptions {
    const { t } = useTranslation("board");
    const { data: boardsData } = useProjectBoards(projectId);
    const boards = boardsData ?? NO_BOARDS;
    const columnsByBoardId = useColumnsByBoardId(projectId, boards);
    const people = useProjectPeople(projectId);
    const { isLoading: labelsLoading, labels } = useProjectLabels(projectId);
    const { epics, isLoading: epicsLoading } = useProjectEpics(projectId);
    const { data: projectTasks, isLoading: tasksLoading } =
        useProjectTasks(projectId);
    const { fields, isLoading: fieldsLoading } =
        useProjectCustomFields(projectId);
    const loading =
        boardsData === undefined ||
        labelsLoading ||
        epicsLoading ||
        tasksLoading ||
        fieldsLoading;
    const sprintsProvider = resolveSprintsProvider(isGuest());
    const sprints = useQueries({
        combine: allSprints,
        queries: boards.map((board) => ({
            queryFn: () => sprintsProvider.fetchBoardSprints(board.id),
            queryKey: sprintKeys.board(board.id),
        })),
    });

    return useMemo(() => {
        const boardName = new Map(
            boards.map((board) => [board.id, board.name])
        );
        const columnOptions = new Map<string, ListValueOption>();
        for (const board of boards) {
            for (const column of columnsByBoardId.get(board.id) ?? []) {
                const value = column.name.trim();
                const key = value.toLowerCase();
                if (!columnOptions.has(key)) {
                    columnOptions.set(key, {
                        label: columnDisplayName(column, t),
                        value,
                    });
                }
            }
        }

        const parentIds = new Set(
            (projectTasks ?? []).flatMap((task) =>
                task.parentId ? [task.parentId] : []
            )
        );
        const personOptions = people.map((person) => ({
            label: person.name,
            value: person.id,
        }));

        return {
            customFields: fields.filter((field) => !field.systemKey),
            loading,
            values: {
                assignee: personOptions,
                author: personOptions,
                board: boards.map((board) => ({
                    label: board.name,
                    value: board.id,
                })),
                column: [...columnOptions.values()],
                epic: epics.map((epic) => ({
                    label: `${epic.key} ${epic.title}`,
                    value: epic.id,
                })),
                label: labels.map((label) => ({
                    label: label.name,
                    value: label.id,
                })),
                parent: (projectTasks ?? [])
                    .filter((task) => parentIds.has(task.id))
                    .map((task) => ({
                        label: `${task.key} ${task.title}`,
                        value: task.id,
                    })),
                priority: TASK_PRIORITIES.map((priority) => ({
                    label: t(`priority.${priority}`),
                    value: priority,
                })),
                sprint: [
                    { label: t("sprints.backlog"), value: LIST_BACKLOG_SPRINT },
                    ...sprints
                        .toSorted(
                            (left, right) =>
                                SPRINT_STATE_ORDER[left.state] -
                                    SPRINT_STATE_ORDER[right.state] ||
                                right.createdAt.localeCompare(left.createdAt)
                        )
                        .map((sprint) => ({
                            label:
                                boards.length > 1
                                    ? `${sprint.name} · ${boardName.get(sprint.boardId) ?? ""}`
                                    : sprint.name,
                            value: sprint.id,
                        })),
                ],
                type: TASK_TYPES.map((type) => ({
                    label: t(`taskType.${type}`),
                    value: type,
                })),
            },
        };
    }, [
        boards,
        columnsByBoardId,
        epics,
        fields,
        labels,
        loading,
        people,
        projectTasks,
        sprints,
        t,
    ]);
}
