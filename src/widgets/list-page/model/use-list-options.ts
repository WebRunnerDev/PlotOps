import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import type {
    ListField,
    ListJqlNames,
    ListLiveReferences,
} from "@/features/list";
import type { ListBulkColumns } from "@/widgets/list-page/lib/list-bulk-action";

import { columnDisplayName } from "@/entities/board-column";
import { TASK_PRIORITIES, TASK_TYPES } from "@/entities/task";
import { useColumnsByBoardId, useProjectBoards } from "@/features/boards";
import {
    type ProjectCustomField,
    useProjectCustomFields,
} from "@/features/custom-fields";
import { isGuest } from "@/features/guest-mode";
import { useProjectLabels } from "@/features/labels";
import { LIST_BACKLOG_SPRINT, LIST_UNASSIGNED } from "@/features/list";
import {
    useProject,
    useProjectMembers,
    useProjectPeople,
} from "@/features/projects";
import {
    resolveSprintsProvider,
    type Sprint,
    sprintKeys,
} from "@/features/sprints";
import { useProjectEpics, useProjectTasks } from "@/features/tasks";
import { useTeamOwnerProfile } from "@/features/teams";
import {
    type QueryLoad,
    type QueryLoadView,
    resolveQueryLoadView,
    toQueryLoad,
} from "@/shared/lib/query-load-view";

/** What the condition builder offers for each value field. */
export type ListOptions = {
    /**
     * Every Board's columns, for the empty List to tell when the ticked
     * columns are Done columns that «Not Done» hides; `[]` while they load.
     */
    boardColumns: ReadonlyArray<{ isDone: boolean; name: string }>;
    /** Board names by Board id. */
    boardNames: ReadonlyMap<string, string>;
    /**
     * Each Board's columns by Board id, for a bulk move to a column and a
     * row's column cell.
     */
    columnsByBoardId: ListBulkColumns;
    customFields: ProjectCustomField[];
    /** Names the query language reads and prints; the viewer is the page's. */
    jqlNames: Omit<ListJqlNames, "meId">;
    /**
     * What still exists, for conditions that name a deleted or archived thing
     * or a person who left (`findRemovedReferences`); `undefined` until every
     * source has loaded, so nothing reads as removed while it loads.
     */
    live: ListLiveReferences | undefined;
    /** Load of the sources behind `live`: on `error` the List runs without it. */
    liveLoad: QueryLoadView<string>["kind"];
    /**
     * Whether the values are all here, still on their way or failed: until
     * `ready`, no "Unknown" and no "nothing to choose". The columns count
     * too (TASK-322).
     */
    load: QueryLoadView<string>["kind"];
    /** Asks again for the values that failed. */
    retry: () => void;
    /** Every Board's Sprints; `[]` while they load. */
    sprints: readonly Sprint[];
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

type SprintResults = {
    /** One load per Board, named `sprints:<boardId>`. */
    loads: Record<string, QueryLoad>;
    refetchFailed: () => void;
    sprints: Sprint[];
};

/**
 * Every Board's Sprints in one array, with each Board's request for the load
 * view. Module-level, so TanStack keeps the combined result while the results
 * do not change.
 */
const allSprints = (
    results: Array<UseQueryResult<Sprint[]>>
): SprintResults => ({
    loads: Object.fromEntries(
        results.map((result, index) => [
            `sprints:${index}`,
            toQueryLoad(result),
        ])
    ),
    refetchFailed: () => {
        for (const result of results) {
            if (result.isError) void result.refetch();
        }
    },
    sprints: results.flatMap((result) => result.data ?? []),
});

/**
 * Values for the condition builder: Boards, columns by name, people, Labels,
 * Epics, Sprints of every Board, Parent Tasks and Custom fields. Ids in the URL
 * that no longer match an option still show, as "Unknown".
 */
export function useListOptions(projectId: string): ListOptions {
    const { t } = useTranslation("board");
    const boardsQuery = useProjectBoards(projectId);
    const boards = boardsQuery.data ?? NO_BOARDS;
    const columnsApi = useColumnsByBoardId(projectId, boards);
    const { columnsByBoardId } = columnsApi;
    const people = useProjectPeople(projectId);
    const labelsApi = useProjectLabels(projectId);
    const labels = labelsApi.labels;
    const epicsQuery = useProjectEpics(projectId);
    const epics = epicsQuery.epics;
    const tasksQuery = useProjectTasks(projectId);
    const projectTasks = tasksQuery.data;
    const fieldsApi = useProjectCustomFields(projectId);
    const fields = fieldsApi.fields;
    const sprintsProvider = resolveSprintsProvider(isGuest());
    const sprintResults = useQueries({
        combine: allSprints,
        queries: boards.map((board) => ({
            queryFn: () => sprintsProvider.fetchBoardSprints(board.id),
            queryKey: sprintKeys.board(board.id),
        })),
    });
    const sprints = sprintResults.sprints;
    const guest = isGuest();
    const { data: project } = useProject(projectId);
    const membersQuery = useProjectMembers(projectId);
    const ownerQuery = useTeamOwnerProfile(
        guest ? undefined : project?.owner_id
    );
    // Guest people come from the sandbox at once; real ones from two queries.
    const peopleLoads: Record<string, QueryLoad> = guest
        ? {}
        : {
              members: toQueryLoad(membersQuery),
              owner: toQueryLoad(ownerQuery),
          };
    const referencesLoad = resolveQueryLoadView({
        boards: toQueryLoad(boardsQuery),
        epics: toQueryLoad(epicsQuery),
        fields: fieldsApi.load,
        labels: labelsApi.load,
        ...peopleLoads,
        ...sprintResults.loads,
    }).kind;

    const load = resolveQueryLoadView({
        boards: toQueryLoad(boardsQuery),
        columns: columnsApi.load,
        epics: toQueryLoad(epicsQuery),
        fields: fieldsApi.load,
        labels: labelsApi.load,
        tasks: toQueryLoad(tasksQuery),
        ...peopleLoads,
        ...sprintResults.loads,
    }).kind;
    // Every query's own refetch: the hooks' objects change on each render.
    const refetchBoards = boardsQuery.refetch;
    const refetchColumns = columnsApi.refetch;
    const refetchEpics = epicsQuery.refetch;
    const refetchTasks = tasksQuery.refetch;
    const refetchFields = fieldsApi.refetch;
    const refetchLabels = labelsApi.refetch;
    const refetchSprints = sprintResults.refetchFailed;
    const refetchMembers = membersQuery.refetch;
    const refetchOwner = ownerQuery.refetch;
    const boardsFailed = boardsQuery.isError;
    const columnsFailed = columnsApi.load.isError;
    const epicsFailed = epicsQuery.isError;
    const tasksFailed = tasksQuery.isError;
    const fieldsFailed = fieldsApi.load.isError;
    const labelsFailed = labelsApi.load.isError;
    const membersFailed = membersQuery.isError;
    const ownerFailed = ownerQuery.isError;
    const retry = useCallback(() => {
        if (boardsFailed) void refetchBoards();
        if (columnsFailed) void refetchColumns();
        if (epicsFailed) void refetchEpics();
        if (tasksFailed) void refetchTasks();
        if (fieldsFailed) void refetchFields();
        if (labelsFailed) void refetchLabels();
        if (membersFailed) void refetchMembers();
        if (ownerFailed) void refetchOwner();
        refetchSprints();
    }, [
        boardsFailed,
        columnsFailed,
        epicsFailed,
        fieldsFailed,
        labelsFailed,
        membersFailed,
        ownerFailed,
        refetchBoards,
        refetchColumns,
        refetchEpics,
        refetchFields,
        refetchLabels,
        refetchMembers,
        refetchOwner,
        refetchSprints,
        refetchTasks,
        tasksFailed,
    ]);

    return useMemo(() => {
        const boardName = new Map(
            boards.map((board) => [board.id, board.name])
        );
        const columnOptions = new Map<string, ListValueOption>();
        const boardColumns = boards.flatMap(
            (board) => columnsByBoardId.get(board.id) ?? []
        );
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

        const liveEpics = epics.filter((epic) => epic.archivedAt === undefined);
        const peopleIds = new Set(people.map((person) => person.id));

        const customFields = fields.filter((field) => !field.systemKey);
        const parents = (projectTasks ?? []).filter((task) =>
            parentIds.has(task.id)
        );

        return {
            boardColumns,
            boardNames: boardName,
            columnsByBoardId,
            customFields,
            jqlNames: {
                boards: boards.map((board) => ({
                    id: board.id,
                    name: board.name,
                })),
                columns: [...columnOptions.values()].map(
                    (option) => option.value
                ),
                customFields: customFields.map((field) => ({
                    id: field.id,
                    name: field.name,
                })),
                epics: liveEpics.map((epic) => ({
                    id: epic.id,
                    key: epic.key,
                    title: epic.title,
                })),
                labels: labels.map((label) => ({
                    id: label.id,
                    name: label.name,
                })),
                parents: parents.map((task) => ({
                    id: task.id,
                    key: task.key,
                    title: task.title,
                })),
                people: people.map((person) => ({
                    id: person.id,
                    name: person.name,
                })),
                sprints: sprints.map((sprint) => ({
                    id: sprint.id,
                    name: sprint.name,
                })),
            },
            live:
                referencesLoad === "ready"
                    ? {
                          assignee: peopleIds,
                          author: peopleIds,
                          board: new Set(boards.map((board) => board.id)),
                          custom: new Set(fields.map((field) => field.id)),
                          epic: new Set(liveEpics.map((epic) => epic.id)),
                          label: new Set(labels.map((label) => label.id)),
                          sprint: new Set(sprints.map((sprint) => sprint.id)),
                      }
                    : undefined,
            liveLoad: referencesLoad,
            load,
            retry,
            sprints,
            values: {
                assignee: [
                    { label: t("fields.memberNone"), value: LIST_UNASSIGNED },
                    ...personOptions,
                ],
                author: personOptions,
                board: boards.map((board) => ({
                    label: board.name,
                    value: board.id,
                })),
                column: [...columnOptions.values()],
                // An archived Epic is not applied (CONTEXT.md, Saved filter).
                epic: liveEpics.map((epic) => ({
                    label: `${epic.key} ${epic.title}`,
                    value: epic.id,
                })),
                label: labels.map((label) => ({
                    label: label.name,
                    value: label.id,
                })),
                parent: parents.map((task) => ({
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
        load,
        people,
        projectTasks,
        referencesLoad,
        retry,
        sprints,
        t,
    ]);
}
