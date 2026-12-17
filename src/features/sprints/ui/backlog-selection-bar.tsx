import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Sprint } from "@/features/sprints/model/types";

import { EASE_OUT } from "@/shared/lib/ease";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";

type BacklogSelectionBarProperties = {
    isMoving: boolean;
    /** The chosen target: a Sprint id or `backlog`. */
    moveValue: string | undefined;
    onClear: () => void;
    onMove: (targetValue: string | undefined) => void;
    planningSprints: Sprint[];
    selectedCount: number;
};

/** The bar over the page while rows are selected: move them, or clear. */
export function BacklogSelectionBar({
    isMoving,
    moveValue,
    onClear,
    onMove,
    planningSprints,
    selectedCount,
}: BacklogSelectionBarProperties) {
    const { t } = useTranslation("board");
    const reduceMotion = useReducedMotion();
    const moveTargets = useMemo(
        () => [
            { id: null as null | string, label: t("sprints.backlog") },
            ...planningSprints.map((sprint) => ({
                id: sprint.id as null | string,
                label: sprint.name,
            })),
        ],
        [planningSprints, t]
    );

    return (
        <div
            className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-4"
            data-slot="backlog-selection-bar"
        >
            <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto flex w-full min-w-0 max-w-full flex-col items-stretch gap-2 rounded-none border border-primary bg-background/95 px-3 py-2 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_20%,transparent)] backdrop-blur-md sm:w-auto sm:flex-row sm:items-center sm:gap-3"
                initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                transition={{ duration: 0.45, ease: EASE_OUT }}
            >
                <p className="text-ui whitespace-nowrap">
                    {t("sprints.selectedCount", {
                        count: selectedCount,
                    })}
                </p>
                <p className="hidden min-w-0 truncate text-meta text-muted-foreground lg:inline">
                    {t("sprints.dragSelectedHint")}
                </p>
                <Select
                    disabled={isMoving}
                    onValueChange={(value) => {
                        onMove(value ?? undefined);
                    }}
                    value={moveValue}
                >
                    <SelectTrigger
                        aria-label={t("sprints.moveSelected")}
                        className="w-full min-w-0 rounded-none sm:w-52"
                        size="sm"
                    >
                        <span>{t("sprints.moveSelectedPlaceholder")}</span>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {moveTargets.map((target) => (
                            <SelectItem
                                key={target.id ?? "backlog"}
                                value={target.id ?? "backlog"}
                            >
                                {target.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button
                    onClick={onClear}
                    size="xs"
                    type="button"
                    variant="ghost"
                >
                    {t("sprints.clearSelection")}
                </Button>
            </motion.div>
        </div>
    );
}
