import { LoaderCircleIcon, RotateCwIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { resolveCommandPaletteTasksView } from "@/features/command-palette/lib/resolve-command-palette-tasks-view";
import type {
    CommandPaletteIntent,
    CommandPaletteTask,
} from "@/features/command-palette/model/rules";

import { selectTaskIntent } from "@/features/command-palette/model/rules";
import { PaletteTaskItem } from "@/features/command-palette/ui/palette-items";
import { CommandGroup, CommandItem } from "@/shared/shadcn/ui/command";

type PaletteTasksGroupProperties = {
    onRetry: () => void;
    onSelectTask: (
        intent: Extract<CommandPaletteIntent, { type: "select-task" }>
    ) => void;
    tasks: CommandPaletteTask[];
    view: ReturnType<typeof resolveCommandPaletteTasksView>;
};

/** Task hits, or why there are none yet: loading, or an error with Retry. */
export function PaletteTasksGroup({
    onRetry,
    onSelectTask,
    tasks,
    view,
}: PaletteTasksGroupProperties) {
    const { t } = useTranslation(["command", "common"]);

    return view === "loading" ? (
        <CommandGroup heading={t("command:tasks")}>
            {/* Shown here, announced by the live region outside the list. */}
            <div
                aria-hidden
                className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground"
            >
                <LoaderCircleIcon
                    aria-hidden
                    className="size-4 shrink-0 motion-safe:animate-spin"
                />
                <span>{t("command:tasksLoading")}</span>
            </div>
        </CommandGroup>
    ) : view === "error" ? (
        <CommandGroup heading={t("command:tasks")}>
            <p aria-hidden className="px-2 py-1.5 text-sm text-destructive">
                {t("command:tasksLoadFailed")}
            </p>
            <CommandItem onSelect={onRetry} value="retry-tasks">
                <RotateCwIcon />
                <span>{t("command:tasksRetry")}</span>
            </CommandItem>
        </CommandGroup>
    ) : view === "hits" && tasks.length > 0 ? (
        <CommandGroup heading={t("command:tasks")}>
            {tasks.map((task) => (
                <PaletteTaskItem
                    key={task.id}
                    onSelect={() => {
                        onSelectTask(selectTaskIntent(task));
                    }}
                    task={task}
                />
            ))}
        </CommandGroup>
    ) : null;
}
