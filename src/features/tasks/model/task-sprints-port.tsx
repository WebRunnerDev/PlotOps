import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { createContext, useContext } from "react";

/** The part of a Sprint the Task drawer and Board moves read. */
export type TaskBoardSprint = {
    id: string;
    name: string;
    state: "active" | "canceled" | "closed" | "draft";
};

/**
 * Sprint operations `tasks` needs, implemented by `sprints` and wired by the app.
 * ADR 0009: `sprints` depends on `tasks`, never the reverse — so `tasks` asks
 * through this port instead of importing `@/features/sprints`.
 */
export type TaskSprintsPort = {
    /** Refresh Sprint and Board Task caches after Sprint membership changed. */
    invalidateBoardSprints: (
        queryClient: QueryClient,
        projectId: string,
        boardId: string
    ) => void;
    /** React Query hook: Sprints of a Board; an empty `boardId` reads nothing. */
    useBoardSprints: (boardId: string) => { data?: TaskBoardSprint[] };
};

const EMPTY_SPRINTS: TaskBoardSprint[] = [];

/** Without a provider: no Sprints. */
const noSprintsPort: TaskSprintsPort = {
    invalidateBoardSprints: () => {},
    useBoardSprints: () => ({ data: EMPTY_SPRINTS }),
};

const TaskSprintsPortContext = createContext<TaskSprintsPort>(noSprintsPort);

export function TaskSprintsPortProvider({
    children,
    port,
}: {
    children: ReactNode;
    /** Must keep one identity for the app's lifetime (it carries a hook). */
    port: TaskSprintsPort;
}) {
    return (
        <TaskSprintsPortContext.Provider value={port}>
            {children}
        </TaskSprintsPortContext.Provider>
    );
}

export function useTaskSprintsPort(): TaskSprintsPort {
    return useContext(TaskSprintsPortContext);
}
