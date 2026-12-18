import { createFileRoute, Outlet } from "@tanstack/react-router";

import { prefetchBoardRoute } from "@/widgets/kanban-board";

export const Route = createFileRoute(
    "/(main)/projects/$projectId/boards/$boardId"
)({
    component: ProjectBoardLayout,
    // Board, Backlog and Sprints read the same Tasks, columns and Sprints:
    // their requests start with the route, on hover or on navigation.
    loader: ({ context, params, preload }) => {
        void prefetchBoardRoute(context.queryClient, params, { preload });
    },
});

function ProjectBoardLayout() {
    return <Outlet />;
}
