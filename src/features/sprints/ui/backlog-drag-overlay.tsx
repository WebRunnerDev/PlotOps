import { DragOverlay } from "@dnd-kit/core";
import { useTranslation } from "react-i18next";

import type { Task } from "@/entities/task";

/** What follows the pointer: the dragged Task, or how many there are. */
export function BacklogDragOverlay({
    draggingTasks,
}: {
    draggingTasks: Task[];
}) {
    const { t } = useTranslation("board");
    return (
        <DragOverlay dropAnimation={null}>
            {draggingTasks.length > 0 ? (
                <div className="flex w-72 max-w-[min(18rem,calc(100vw-2rem))] cursor-grabbing flex-col gap-1 rounded-none border border-primary/40 bg-background px-3 py-2.5 shadow-lg ring-1 ring-primary/20">
                    {draggingTasks.length === 1 ? (
                        <>
                            <p className="text-code text-muted-foreground">
                                {draggingTasks[0]?.key}
                            </p>
                            <p className="truncate text-ui">
                                {draggingTasks[0]?.title}
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="whitespace-nowrap text-ui">
                                {t("sprints.draggingCount", {
                                    count: draggingTasks.length,
                                })}
                            </p>
                            <p className="truncate text-meta text-muted-foreground">
                                {draggingTasks[0]?.key}
                                {" · "}
                                {draggingTasks[0]?.title}
                            </p>
                        </>
                    )}
                </div>
            ) : null}
        </DragOverlay>
    );
}
