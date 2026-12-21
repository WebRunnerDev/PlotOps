import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import {
    readLastBoardId,
    useProjectBoards,
    writeLastBoardId,
} from "@/features/boards";
import { cn } from "@/shared/lib/utils";
import { buttonVariants } from "@/shared/shadcn/ui/button";
import { resolveSectionNavBoardId } from "@/widgets/top-bar/model/resolve-section-nav-board-id";

type ProjectSection =
    "backlog" | "board" | "cicd" | "list" | "settings" | "sprints";

type ProjectSectionNavProperties = {
    boardId?: string;
    projectId: string;
};

type SectionNavItem = {
    id: ProjectSection;
    label: string;
    labelShort: string;
    params: { boardId: string; projectId: string } | { projectId: string };
    to:
        | "/projects/$projectId/boards/$boardId"
        | "/projects/$projectId/boards/$boardId/backlog"
        | "/projects/$projectId/boards/$boardId/sprints"
        | "/projects/$projectId/ci-cd"
        | "/projects/$projectId/list"
        | "/projects/$projectId/settings";
};

export function ProjectSectionNav({
    boardId: boardIdFromRoute,
    projectId,
}: ProjectSectionNavProperties) {
    const { t } = useTranslation("common");
    const pathname = useRouterState({
        select: (state) =>
            state.resolvedLocation?.pathname ?? state.location.pathname,
    });
    const {
        data: boards = [],
        isError,
        isPending,
    } = useProjectBoards(projectId);

    useEffect(() => {
        if (boardIdFromRoute) {
            writeLastBoardId(projectId, boardIdFromRoute);
        }
    }, [boardIdFromRoute, projectId]);

    const boardId = resolveSectionNavBoardId({
        boardIdFromRoute,
        boards,
        rememberedBoardId: readLastBoardId(projectId) ?? undefined,
        status: isPending ? "pending" : isError ? "error" : "success",
    });
    const active = resolveSection(pathname);

    const listItem: SectionNavItem = {
        id: "list",
        label: t("nav.list"),
        labelShort: t("nav.listShort"),
        params: { projectId },
        to: "/projects/$projectId/list",
    };
    const items: SectionNavItem[] = [
        ...(boardId
            ? [
                  {
                      id: "board" as const,
                      label: t("nav.board"),
                      labelShort: t("nav.boardShort"),
                      params: { boardId, projectId },
                      to: "/projects/$projectId/boards/$boardId" as const,
                  },
                  listItem,
                  {
                      id: "backlog" as const,
                      label: t("nav.backlog"),
                      labelShort: t("nav.backlogShort"),
                      params: { boardId, projectId },
                      to: "/projects/$projectId/boards/$boardId/backlog" as const,
                  },
                  {
                      id: "sprints" as const,
                      label: t("nav.sprints"),
                      labelShort: t("nav.sprintsShort"),
                      params: { boardId, projectId },
                      to: "/projects/$projectId/boards/$boardId/sprints" as const,
                  },
              ]
            : [listItem]),
        {
            id: "cicd",
            label: t("nav.cicd"),
            labelShort: t("nav.cicdShort"),
            params: { projectId },
            to: "/projects/$projectId/ci-cd",
        },
        {
            id: "settings",
            label: t("nav.settings"),
            labelShort: t("nav.settingsShort"),
            params: { projectId },
            to: "/projects/$projectId/settings",
        },
    ];

    return (
        <nav
            aria-label={t("nav.projectSections")}
            // overflow-x-auto + scrollbar-none: scrollable on mobile without
            // showing a native scrollbar; touch-auto enables iOS momentum scroll.
            className="flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto overflow-y-hidden touch-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            {items.map((item) => {
                const isActive = active === item.id;
                return (
                    <Link
                        aria-current={isActive ? "page" : undefined}
                        aria-label={item.label}
                        className={cn(
                            buttonVariants({ size: "sm", variant: "ghost" }),
                            "relative shrink-0 rounded-none text-muted-foreground transition-colors duration-200 ease-[var(--ease-out-quart)]",
                            "hover:bg-primary/10 hover:text-foreground",
                            // Inset ring stays inside the button so focus/press
                            // cannot inflate scrollable overflow in the header.
                            "focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
                            "max-sm:px-2",
                            isActive &&
                                "bg-transparent text-foreground shadow-[inset_0_-2px_0_0_var(--primary)] hover:bg-primary/10 hover:text-foreground"
                        )}
                        key={item.id}
                        params={item.params}
                        to={item.to}
                    >
                        <span className="xl:hidden">{item.labelShort}</span>
                        <span className="hidden xl:inline">{item.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}

function resolveSection(pathname: string): null | ProjectSection {
    if (pathname.includes("/ci-cd")) return "cicd";
    if (/^\/projects\/[^/]+\/list\/?$/.test(pathname)) return "list";
    if (pathname.includes("/settings")) return "settings";
    if (pathname.includes("/backlog")) return "backlog";
    if (/\/boards\/[^/]+\/sprints(\/|$)/.test(pathname)) return "sprints";
    if (pathname.includes("/boards/")) return "board";
    return null;
}
