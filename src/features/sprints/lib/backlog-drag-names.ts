import type { UniqueIdentifier } from "@dnd-kit/core";

import {
    backlogDragTaskId,
    parseDropTarget,
    parseEpicDropTarget,
} from "@/features/sprints/lib/backlog-drop-target";

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Names for the Backlog's drag announcements (`dragAnnouncements`): a dragged
 * Task by its key; under the drag, a Sprint, the Backlog or an Epic.
 */
export function backlogDragNames({
    epics,
    sprints,
    t,
    tasks,
}: {
    epics: ReadonlyMap<string, { title: string }>;
    sprints: ReadonlyArray<{ id: string; name: string }>;
    t: Translate;
    tasks: ReadonlyArray<{ id: string; key: string }>;
}) {
    return {
        nameOf: (id: UniqueIdentifier) =>
            tasks.find((task) => task.id === backlogDragTaskId(id))?.key,
        targetOf: (id: UniqueIdentifier) => {
            const epicId = parseEpicDropTarget(id);
            if (epicId !== undefined) {
                const epic = epics.get(epicId);
                return epic ? t("dnd.epic", { name: epic.title }) : undefined;
            }
            const target = parseDropTarget(id);
            if (target?.kind === "backlog") return t("sprints.backlog");
            const sprint = sprints.find((item) => item.id === target?.sprintId);
            return sprint ? t("dnd.sprint", { name: sprint.name }) : undefined;
        },
    };
}
