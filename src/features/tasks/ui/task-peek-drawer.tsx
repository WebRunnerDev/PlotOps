import { X } from "lucide-react";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";

import { useTaskPeekStore, useTasksUiStore } from "@/entities/task";
import { useAuth } from "@/features/auth";
import { useProject } from "@/features/projects";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ChunkErrorBoundary, ChunkLoadFailed } from "@/shared/ui/chunk-load";

// The drawer brings dnd-kit, the date picker and the Git panel: it loads on
// the first peek, out of the chunks every route preloads (TASK-199). A page
// with a Board imports TaskDrawer itself.
const importTaskDrawer = () =>
    import("@/features/tasks/ui/task-drawer").then((module) => ({
        default: module.TaskDrawer,
    }));

let drawerModule: ReturnType<typeof importTaskDrawer> | undefined;

const loadTaskDrawer = () => {
    drawerModule ??= importTaskDrawer().catch((error: unknown) => {
        // Drop a failed fetch so the next caller asks the network again.
        drawerModule = undefined;
        throw error;
    });
    return drawerModule;
};

const TaskDrawer = lazy(loadTaskDrawer);

/**
 * App-wide Task drawer for pages without a Board (Notifications, Home…).
 * Renders nothing while a page-owned Task drawer is mounted.
 */
export function TaskPeekDrawer() {
    const target = useTaskPeekStore((state) => state.target);
    const pageDrawerCount = useTaskPeekStore((state) => state.pageDrawerCount);
    const { githubAccessToken } = useAuth();
    const { data: project } = useProject(target?.projectId ?? "");

    if (!target || pageDrawerCount > 0) return null;

    const key = `${target.projectId}:${target.boardId}`;
    return (
        <ChunkErrorBoundary fallback={<PeekDrawerLoadFailed />} key={key}>
            <Suspense fallback={<PeekDrawerLoading />}>
                <TaskDrawer
                    boardId={target.boardId}
                    githubToken={githubAccessToken}
                    peek
                    projectId={target.projectId}
                    repositories={project?.repositories ?? []}
                />
            </Suspense>
        </ChunkErrorBoundary>
    );
}

/** The drawer's code did not load: say so while a Task is open. */
function PeekDrawerLoadFailed() {
    const { t } = useTranslation("common");
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const clearSelectedTask = useTasksUiStore(
        (state) => state.clearSelectedTask
    );

    if (!selectedTaskId) return null;

    return (
        <div className="fixed inset-x-4 bottom-4 z-50 flex items-start gap-2 bg-background shadow-lg sm:inset-x-auto sm:right-4 sm:w-96">
            <ChunkLoadFailed className="flex-1" />
            <Button
                aria-label={t("actions.close")}
                className="m-2"
                onClick={clearSelectedTask}
                size="icon-xs"
                type="button"
                variant="ghost"
            >
                <X className="size-3.5" />
            </Button>
        </div>
    );
}

/** The drawer's code is on its way: a panel where it opens, while a Task is open. */
function PeekDrawerLoading() {
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);

    if (!selectedTaskId) return null;

    return (
        // The Spinner is the status the screen reader announces.
        <div className="fixed inset-y-0 right-0 z-50 flex w-full items-center justify-center border-l border-border bg-background sm:w-[28rem]">
            <Spinner />
        </div>
    );
}
