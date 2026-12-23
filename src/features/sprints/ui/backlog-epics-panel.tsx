import { useDroppable } from "@dnd-kit/core";
import { ArrowUpRight, ChevronDown, Layers, Plus, X, Zap } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import type { EpicColor, ProjectEpic } from "@/entities/task";

import { epicDropId } from "@/features/sprints/lib/backlog-drop-target";
import {
    EPIC_COLOR_SWATCH_CLASS,
    EPIC_COLORS,
    NO_EPIC_FILTER,
    TASK_TITLE_MAX_LENGTH,
} from "@/features/tasks";
import { EpicColorDot } from "@/features/tasks/ui";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import { Input } from "@/shared/shadcn/ui/input";

type BacklogEpicsPanelProperties = {
    /** Board has a first column to create the Epic in. */
    canCreate: boolean;
    canManage: boolean;
    epics: ProjectEpic[];
    /** Drops every Epic choice (Epic ids and "No epic") from the filter. */
    onClearEpicFilter: () => void;
    onCreateEpic: (title: string, color: EpicColor) => Promise<void>;
    onOpenEpic: (epicId: string) => void;
    /** Toggles an Epic id or {@link NO_EPIC_FILTER} in the filter. */
    onToggleEpicFilter: (epicId: string) => void;
    selectedEpicIds: readonly string[];
};

/**
 * Names the Epic filter above the Sprints, so it stays visible after the Epics
 * panel scrolls away (BUG-311). Renders nothing without an Epic choice.
 */
export function BacklogEpicFilterBar({
    epicsById,
    onClear,
    onToggle,
    selectedEpicIds,
}: {
    epicsById: ReadonlyMap<string, ProjectEpic>;
    onClear: () => void;
    onToggle: (epicId: string) => void;
    selectedEpicIds: readonly string[];
}) {
    const { t } = useTranslation("board");
    if (selectedEpicIds.length === 0) return null;

    return (
        <div className="flex min-w-0 flex-wrap items-center gap-2 border border-primary/30 bg-primary/5 px-3 py-2 sm:px-4">
            <span className="shrink-0 text-meta text-muted-foreground">
                {t("epics.filterActive")}
            </span>
            {selectedEpicIds.map((epicId) => {
                const epic = epicsById.get(epicId);
                const label =
                    epicId === NO_EPIC_FILTER
                        ? t("epics.none")
                        : epic
                          ? `${epic.key} · ${epic.title}`
                          : t("epics.field");
                return (
                    <Button
                        aria-label={t("epics.removeFilter", { title: label })}
                        className="h-7 max-w-full min-w-0 rounded-none"
                        key={epicId}
                        onClick={() => onToggle(epicId)}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {epic ? (
                            <EpicColorDot color={epic.color} />
                        ) : (
                            <span
                                aria-hidden
                                className="size-2.5 shrink-0 rounded-full border border-dashed border-muted-foreground"
                            />
                        )}
                        <span className="min-w-0 truncate">{label}</span>
                        <X aria-hidden data-icon="inline-end" />
                    </Button>
                );
            })}
            {selectedEpicIds.length > 1 ? (
                <Button
                    className="h-7 rounded-none"
                    onClick={onClear}
                    size="sm"
                    type="button"
                    variant="ghost"
                >
                    {t("epics.allTasks")}
                </Button>
            ) : null}
        </div>
    );
}

/**
 * Jira-like Epics panel beside the Sprints (a sidebar from `xl`): "All tasks",
 * open Project Epics with rollup progress, "No epic". Click filters the
 * Backlog and Sprints by Epic, the arrow opens the Epic, dropping Tasks on a
 * row adds them. Done Epics are hidden unless shown or selected (BUG-311).
 */
export function BacklogEpicsPanel({
    canCreate,
    canManage,
    epics,
    onClearEpicFilter,
    onCreateEpic,
    onOpenEpic,
    onToggleEpicFilter,
    selectedEpicIds,
}: BacklogEpicsPanelProperties) {
    const { t } = useTranslation("board");
    const [open, setOpen] = useState(true);
    const [showDone, setShowDone] = useState(false);
    const [title, setTitle] = useState("");
    const [isCreating, setIsCreating] = useState(false);
    const liveEpics = epics.filter((epic) => epic.archivedAt === undefined);
    const doneCount = liveEpics.filter((epic) => epic.isDone).length;
    // A selected Done Epic stays listed, so an active filter is never hidden.
    const listedEpics = liveEpics.filter(
        (epic) => !epic.isDone || showDone || selectedEpicIds.includes(epic.id)
    );
    const noEpicSelected = selectedEpicIds.includes(NO_EPIC_FILTER);
    // Rotate through the palette so new Epics are told apart at a glance.
    const nextColor = EPIC_COLORS[liveEpics.length % EPIC_COLORS.length]!;

    const handleCreate = async () => {
        const trimmed = title.trim();
        if (!trimmed || isCreating) return;
        setIsCreating(true);
        try {
            await onCreateEpic(trimmed, nextColor);
            setTitle("");
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <section
            aria-labelledby="backlog-epics-heading"
            className="relative overflow-hidden rounded-none border border-border bg-card/50 before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-violet-500/70 before:content-['']"
        >
            <header className="flex min-w-0 items-center justify-between gap-3 border-b border-border/80 px-3 py-3 sm:px-4">
                <button
                    aria-expanded={open}
                    className="group flex min-w-0 items-center gap-2 text-left transition-colors duration-300 ease-(--ease-out-expo) hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={() => setOpen((value) => !value)}
                    type="button"
                >
                    <ChevronDown
                        aria-hidden
                        className={cn(
                            "size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-(--ease-out-expo) group-hover:text-primary",
                            open ? "" : "-rotate-90"
                        )}
                    />
                    <Zap
                        aria-hidden
                        className="size-4 shrink-0 text-violet-500"
                    />
                    <h2 className="text-h3" id="backlog-epics-heading">
                        {t("epics.title")}
                    </h2>
                    <span className="text-meta text-muted-foreground">
                        ({liveEpics.length - doneCount})
                    </span>
                </button>
            </header>

            {open ? (
                <>
                    {liveEpics.length === 0 ? (
                        <p className="px-4 py-6 text-ui text-muted-foreground">
                            {canManage
                                ? t("epics.emptyManage")
                                : t("epics.empty")}
                        </p>
                    ) : (
                        <>
                            {/* "All tasks" and "No epic" stay in view; only the Epics scroll. */}
                            <ul className="bg-muted/30">
                                <FilterRow
                                    icon={
                                        <Layers
                                            aria-hidden
                                            className="size-3.5 shrink-0 text-muted-foreground"
                                        />
                                    }
                                    label={t("epics.allTasks")}
                                    onClick={onClearEpicFilter}
                                    selected={selectedEpicIds.length === 0}
                                />
                            </ul>
                            <ul className="max-h-[min(24rem,50dvh)] divide-y divide-border overflow-y-auto overscroll-contain border-y border-border xl:max-h-[calc(100dvh-20rem)]">
                                {listedEpics.map((epic) => (
                                    <EpicRow
                                        canManage={canManage}
                                        epic={epic}
                                        key={epic.id}
                                        onOpen={() => onOpenEpic(epic.id)}
                                        onToggleFilter={() =>
                                            onToggleEpicFilter(epic.id)
                                        }
                                        selected={selectedEpicIds.includes(
                                            epic.id
                                        )}
                                    />
                                ))}
                                {listedEpics.length === 0 ? (
                                    <li className="px-3 py-3 text-meta text-muted-foreground sm:px-4">
                                        {t("epics.allDone")}
                                    </li>
                                ) : null}
                            </ul>
                            <ul className="bg-muted/30">
                                <FilterRow
                                    icon={
                                        <span
                                            aria-hidden
                                            className="size-2.5 shrink-0 rounded-full border border-dashed border-muted-foreground"
                                        />
                                    }
                                    label={t("epics.none")}
                                    onClick={() =>
                                        onToggleEpicFilter(NO_EPIC_FILTER)
                                    }
                                    selected={noEpicSelected}
                                />
                            </ul>
                        </>
                    )}

                    {liveEpics.length > 0 ? (
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/80 px-3 py-2 sm:px-4">
                            <p className="min-w-0 text-meta text-muted-foreground">
                                {canManage
                                    ? t("epics.panelHintManage")
                                    : t("epics.panelHint")}
                            </p>
                            {doneCount > 0 ? (
                                <Button
                                    aria-pressed={showDone}
                                    className="shrink-0 rounded-none"
                                    onClick={() =>
                                        setShowDone((value) => !value)
                                    }
                                    size="xs"
                                    type="button"
                                    variant="ghost"
                                >
                                    {showDone
                                        ? t("epics.hideDone")
                                        : t("epics.showDone", {
                                              count: doneCount,
                                          })}
                                </Button>
                            ) : null}
                        </div>
                    ) : null}

                    {canManage && canCreate ? (
                        <form
                            className="flex min-w-0 items-center gap-2 border-t border-border/80 px-3 py-2 sm:px-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void handleCreate();
                            }}
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    "size-2.5 shrink-0 rounded-full",
                                    EPIC_COLOR_SWATCH_CLASS[nextColor]
                                )}
                            />
                            <Input
                                aria-label={t("epics.createPlaceholder")}
                                className="h-8 min-w-0 flex-1 rounded-none border-transparent bg-transparent font-mono text-code shadow-none focus-visible:border-primary/50"
                                disabled={isCreating}
                                maxLength={TASK_TITLE_MAX_LENGTH}
                                onChange={(event) =>
                                    setTitle(event.target.value)
                                }
                                placeholder={t("epics.createPlaceholder")}
                                value={title}
                            />
                            <Button
                                className="rounded-none"
                                disabled={isCreating || !title.trim()}
                                size="sm"
                                type="submit"
                                variant="ghost"
                            >
                                <Plus data-icon="inline-start" />
                                {t("epics.create")}
                            </Button>
                        </form>
                    ) : null}
                </>
            ) : null}
        </section>
    );
}

function EpicRow({
    canManage,
    epic,
    onOpen,
    onToggleFilter,
    selected,
}: {
    canManage: boolean;
    epic: ProjectEpic;
    onOpen: () => void;
    onToggleFilter: () => void;
    selected: boolean;
}) {
    const { t } = useTranslation("board");
    const { isOver, setNodeRef } = useDroppable({
        disabled: !canManage,
        id: epicDropId(epic.id),
    });
    const percent =
        epic.taskCount === 0
            ? 0
            : Math.round((epic.doneCount / epic.taskCount) * 100);

    return (
        <li
            className={cn(
                "group/epic flex min-w-0 items-center gap-3 px-3 py-2.5 transition-[background-color,box-shadow] duration-300 ease-(--ease-out-expo) sm:px-4",
                selected && "bg-primary/8",
                isOver &&
                    "bg-primary/10 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_40%,transparent)]"
            )}
            ref={setNodeRef}
        >
            <button
                aria-pressed={selected}
                className="flex min-w-0 flex-1 flex-col gap-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={onToggleFilter}
                title={t("epics.filterByEpic", { title: epic.title })}
                type="button"
            >
                <span className="flex min-w-0 items-center gap-2">
                    <EpicColorDot color={epic.color} />
                    <span
                        className={cn(
                            "min-w-0 truncate text-ui font-medium",
                            epic.isDone && "text-muted-foreground line-through"
                        )}
                    >
                        {epic.title}
                    </span>
                    <span className="shrink-0 text-code text-muted-foreground">
                        {epic.key}
                    </span>
                </span>
                <span className="flex min-w-0 items-center gap-2">
                    <span
                        aria-label={t("epics.progress", {
                            done: epic.doneCount,
                            total: epic.taskCount,
                        })}
                        className="relative h-1.5 w-full max-w-56 overflow-hidden bg-muted"
                        role="img"
                    >
                        <span
                            className={cn(
                                "absolute inset-y-0 left-0 transition-[width] duration-500 ease-(--ease-out-expo)",
                                EPIC_COLOR_SWATCH_CLASS[epic.color ?? "purple"]
                            )}
                            style={{ width: `${percent}%` }}
                        />
                    </span>
                    <span className="shrink-0 text-meta tabular-nums text-muted-foreground">
                        {t("epics.progress", {
                            done: epic.doneCount,
                            total: epic.taskCount,
                        })}
                        {epic.pointsTotal > 0
                            ? ` · ${t("epics.points", {
                                  done: epic.pointsDone,
                                  total: epic.pointsTotal,
                              })}`
                            : ""}
                    </span>
                </span>
            </button>
            <Button
                aria-label={t("epics.open", { key: epic.key })}
                className="shrink-0 rounded-none"
                onClick={onOpen}
                size="icon-sm"
                type="button"
                variant="ghost"
            >
                <ArrowUpRight />
            </Button>
        </li>
    );
}

/** "All tasks" / "No epic": a filter row without progress or drop target. */
function FilterRow({
    icon,
    label,
    onClick,
    selected,
}: {
    icon: ReactNode;
    label: string;
    onClick: () => void;
    selected: boolean;
}) {
    return (
        <li className={cn(selected && "bg-primary/8")}>
            <button
                aria-pressed={selected}
                className="flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left text-ui text-muted-foreground transition-colors duration-300 ease-(--ease-out-expo) outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:font-medium aria-pressed:text-foreground sm:px-4"
                onClick={onClick}
                type="button"
            >
                {icon}
                <span className="min-w-0 truncate">{label}</span>
            </button>
        </li>
    );
}
