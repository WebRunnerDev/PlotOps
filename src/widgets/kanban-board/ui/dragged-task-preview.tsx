import type { ComponentProps } from "react";

import { useTranslation } from "react-i18next";

import { TaskCard } from "@/features/tasks/ui";

/** The card under the pointer during a drag, with how many go with it. */
export function DraggedTaskPreview({
    selectedCount,
    ...card
}: ComponentProps<typeof TaskCard> & {
    /** Set while the whole multi-selection is dragged. */
    selectedCount?: number;
}) {
    const { t } = useTranslation("board");
    return (
        <div className="relative rotate-2 scale-[1.03] cursor-grabbing shadow-2xl shadow-primary/20 duration-150 ease-out animate-in zoom-in-95">
            <TaskCard {...card} />
            {selectedCount === undefined ? undefined : (
                <span
                    aria-label={t("selection.dragCount", {
                        count: selectedCount,
                    })}
                    className="absolute -top-2 -right-2 inline-flex min-w-5 items-center justify-center rounded-md border border-border bg-primary px-1.5 py-0.5 text-meta font-semibold text-primary-foreground shadow-sm"
                >
                    {selectedCount}
                </span>
            )}
        </div>
    );
}
