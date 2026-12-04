import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useTasksUiStore } from "@/entities/task";
import { resolveProjectByReference, useProjects } from "@/features/projects";
import { resolveTaskDeepLink, useTaskByKey } from "@/features/tasks";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";

export const Route = createFileRoute(
    "/(main)/projects/$projectId/tasks/$taskKey"
)({
    component: TaskDeepLinkRoute,
});

/**
 * Shared Task link: one lookup by key (archived included), then the Task's
 * Board with its drawer open (#426, #453 CL-8).
 */
function TaskDeepLinkRoute() {
    const { projectId: projectReference, taskKey } = Route.useParams();
    const navigate = useNavigate();
    const { t } = useTranslation("board");
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const projectsQuery = useProjects();
    const project = resolveProjectByReference(
        projectsQuery.data,
        projectReference
    );
    const lookup = useTaskByKey(project?.id ?? "", taskKey, Boolean(project));
    const state = resolveTaskDeepLink({
        lookup: { data: lookup.data, error: lookup.error },
        project,
        projects: {
            error: projectsQuery.error,
            isLoading: projectsQuery.isLoading,
        },
    });

    const missingTask = state.type === "not-found" && state.reason === "task";
    const open = state.type === "open" ? state : undefined;
    const openTaskId = open?.match.id;
    const openBoardId = open?.match.boardId;
    const openTaskKey = open?.match.key;
    const openProjectId = open?.projectId;

    useEffect(() => {
        if (missingTask) {
            toast.error(t("fields.taskLinkNotFound"));
            void navigate({ replace: true, to: "/home" });
            return;
        }
        if (!openTaskId || !openBoardId || !openTaskKey || !openProjectId) {
            return;
        }

        // Select first: an archived Task is not on the Board's list, so the
        // drawer opens it from the Board's archive by id.
        selectTask(openTaskId);
        void navigate({
            params: { boardId: openBoardId, projectId: openProjectId },
            replace: true,
            search: { task: openTaskKey },
            to: "/projects/$projectId/boards/$boardId",
        });
    }, [
        missingTask,
        navigate,
        openBoardId,
        openProjectId,
        openTaskId,
        openTaskKey,
        selectTask,
        t,
    ]);

    if (state.type === "not-found" && state.reason === "project") {
        return (
            <div className="flex min-h-[40vh] items-center justify-center px-4">
                <p className="text-ui text-muted-foreground">
                    {t("fields.taskLinkNotFound")}
                </p>
            </div>
        );
    }

    if (state.type === "error") {
        return (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 px-4">
                <p className="text-ui text-muted-foreground">
                    {t("fields.taskLinkLoadFailed")}
                </p>
                <Button
                    disabled={projectsQuery.isFetching || lookup.isFetching}
                    onClick={() => {
                        if (projectsQuery.error) void projectsQuery.refetch();
                        if (lookup.error) void lookup.refetch();
                    }}
                    variant="outline"
                >
                    {t("fields.taskLinkRetry")}
                </Button>
            </div>
        );
    }

    return (
        <div className="flex min-h-[40vh] items-center justify-center px-4">
            <Spinner className="size-8 text-primary" />
        </div>
    );
}
