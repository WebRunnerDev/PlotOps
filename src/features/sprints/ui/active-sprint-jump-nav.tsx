import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import type { Sprint } from "@/features/sprints/model/types";

import {
    closestScrollRoot,
    offsetToBringSectionToTop,
    scrollPortMetrics,
} from "@/features/sprints/model/scroll-sprint-section";
import { useVisibleSprintId } from "@/features/sprints/model/use-visible-sprint-id";
import {
    sprintHeadingId,
    sprintSectionId,
} from "@/features/sprints/ui/sprint-task-table";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";

/** Links to each Active Sprint; pins under the header once scrolled past. */
export function ActiveSprintJumpNav({
    reduceMotion,
    sprints,
}: {
    reduceMotion: boolean;
    sprints: Sprint[];
}) {
    const { t } = useTranslation("board");
    const navReference = useRef<HTMLElement>(null);
    const sentinelReference = useRef<HTMLDivElement>(null);
    const [pinned, setPinned] = useState(false);
    const [pinTop, setPinTop] = useState(48);
    const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
    const sprintIds = useMemo(
        () => sprints.map((sprint) => sprint.id),
        [sprints]
    );
    const { currentId, selectId } = useVisibleSprintId({
        enabled: true,
        scrollRoot,
        sprintIds,
    });

    useEffect(() => {
        const sentinel = sentinelReference.current;
        if (!sentinel) return;
        setScrollRoot(closestScrollRoot(sentinel));

        let observer: IntersectionObserver | undefined;
        const bind = () => {
            observer?.disconnect();
            const chromeHeight =
                document.querySelector("header.sticky")?.getBoundingClientRect()
                    .height ?? 48;
            setPinTop(chromeHeight);
            observer = new IntersectionObserver(
                ([entry]) => {
                    setPinned(!(entry?.isIntersecting ?? true));
                },
                {
                    root: null,
                    rootMargin: `-${chromeHeight}px 0px 0px 0px`,
                    threshold: 0,
                }
            );
            observer.observe(sentinel);
        };
        bind();
        window.addEventListener("resize", bind);
        return () => {
            observer?.disconnect();
            window.removeEventListener("resize", bind);
        };
    }, []);

    const jumpToSprint = (sprintId: string) => {
        selectId(sprintId);
        const section = document.querySelector<HTMLElement>(
            `#${CSS.escape(sprintSectionId(sprintId))}`
        );
        const root = scrollRoot ?? closestScrollRoot(navReference.current);
        if (section && root) {
            const { rootTop, scrollTop } = scrollPortMetrics(root);
            const sectionBox = section.getBoundingClientRect();
            const chromeHeight =
                document.querySelector("header.sticky")?.getBoundingClientRect()
                    .height ?? pinTop;
            const navHeight =
                navReference.current?.getBoundingClientRect().height ?? 40;
            root.scrollTo({
                behavior: reduceMotion ? "auto" : "smooth",
                top: offsetToBringSectionToTop({
                    rootTop,
                    scrollTop,
                    sectionTop: sectionBox.top,
                    stickyOffset: chromeHeight + navHeight,
                }),
            });
        }
        document
            .querySelector<HTMLElement>(
                `#${CSS.escape(sprintHeadingId(sprintId))}`
            )
            ?.focus({ preventScroll: true });
    };

    const nav = (
        <nav
            aria-labelledby="active-sprint-jump-label"
            className={cn(
                "flex min-w-0 flex-wrap items-center gap-2 border-b border-primary/15 bg-background/95 py-2 backdrop-blur-md",
                pinned
                    ? "fixed inset-x-0 z-30 px-4 shadow-[0_8px_24px_-16px_oklch(0_0_0/0.55)] sm:px-6"
                    : "-mx-4 px-4 sm:-mx-6 sm:px-6"
            )}
            id="active-sprint-jump-nav"
            ref={navReference}
            style={pinned ? { top: pinTop } : undefined}
        >
            <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-wrap items-center gap-2">
                <p
                    className="text-meta text-muted-foreground"
                    id="active-sprint-jump-label"
                >
                    {t("sprints.activeJumpNav")}
                </p>
                {sprints.map((sprint) => {
                    const isCurrent = sprint.id === currentId;
                    return (
                        <Button
                            aria-current={isCurrent ? "true" : undefined}
                            className="max-w-48 min-w-0 truncate rounded-none"
                            key={sprint.id}
                            onClick={() => {
                                jumpToSprint(sprint.id);
                            }}
                            size="xs"
                            type="button"
                            variant={isCurrent ? "default" : "outline"}
                        >
                            {sprint.name}
                        </Button>
                    );
                })}
            </div>
        </nav>
    );

    return (
        <>
            <div aria-hidden className="h-px w-full" ref={sentinelReference} />
            {pinned ? <div aria-hidden className="h-10" /> : null}
            {pinned ? createPortal(nav, document.body) : nav}
        </>
    );
}
