import {
    ArchiveIcon,
    BanIcon,
    BookmarkIcon,
    BugIcon,
    CornerUpLeftIcon,
    MoonIcon,
    PlusIcon,
    SunIcon,
    ZapIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type {
    CommandPaletteIntent,
    CommandPaletteJumpAction,
    CommandPaletteTaskType,
} from "@/features/command-palette/model/rules";

import { createTaskLabelKey } from "@/features/command-palette/lib/create-task-label-key";
import { CommandGroup, CommandItem } from "@/shared/shadcn/ui/command";

type CreateTaskIntent = Extract<CommandPaletteIntent, { type: "create-task" }>;

type PaletteActionsGroupProperties = {
    /** null hides the item: no Board, or the query is about something else. */
    archiveIntent: Extract<
        CommandPaletteIntent,
        { type: "open-archive" }
    > | null;
    createDisabled: boolean;
    createIntents: CreateTaskIntent[];
    isDark: boolean;
    jumpIntents: CommandPaletteJumpAction[];
    onCreateTask: (intent: CreateTaskIntent) => void;
    onOpenArchive: (
        intent: Extract<CommandPaletteIntent, { type: "open-archive" }>
    ) => void;
    onSelectTask: (
        intent: Extract<CommandPaletteIntent, { type: "select-task" }>
    ) => void;
    onToggleTheme: () => void;
    showTheme: boolean;
    themeLabel: string;
};

/** Theme, Archive, jumps from the open Task, and creating a Task. */
export function PaletteActionsGroup({
    archiveIntent,
    createDisabled,
    createIntents,
    isDark,
    jumpIntents,
    onCreateTask,
    onOpenArchive,
    onSelectTask,
    onToggleTheme,
    showTheme,
    themeLabel,
}: PaletteActionsGroupProperties) {
    const { t } = useTranslation(["command", "common"]);

    return (
        <CommandGroup heading={t("command:actions")}>
            {showTheme ? (
                <CommandItem onSelect={onToggleTheme} value={themeLabel}>
                    {isDark ? <SunIcon /> : <MoonIcon />}
                    <span>{themeLabel}</span>
                </CommandItem>
            ) : null}
            {archiveIntent ? (
                <CommandItem
                    onSelect={() => {
                        onOpenArchive(archiveIntent);
                    }}
                    value="open-archive"
                >
                    <ArchiveIcon />
                    <span>{t("command:openArchive")}</span>
                </CommandItem>
            ) : null}
            {jumpIntents.map((jump) => (
                <CommandItem
                    key={`${jump.kind}-${jump.intent.taskId}`}
                    onSelect={() => {
                        onSelectTask(jump.intent);
                    }}
                    value={`jump-${jump.kind}-${jump.intent.taskId}`}
                >
                    {jump.kind === "parent" ? (
                        <CornerUpLeftIcon />
                    ) : (
                        <BanIcon />
                    )}
                    <span>
                        {jump.kind === "parent"
                            ? t("command:goToParent")
                            : t("command:goToBlockingTask", {
                                  key: jump.targetKey,
                              })}
                    </span>
                </CommandItem>
            ))}
            {createIntents.map((intent) => (
                <CommandItem
                    disabled={createDisabled}
                    key={intent.taskType}
                    onSelect={() => {
                        onCreateTask(intent);
                    }}
                    value={`create-${intent.taskType}-${intent.title}`}
                >
                    {createTaskTypeIcon(intent.taskType)}
                    <span>
                        {t(createTaskLabelKey(intent.taskType), {
                            title: intent.title,
                        })}
                    </span>
                </CommandItem>
            ))}
        </CommandGroup>
    );
}

function createTaskTypeIcon(taskType: CommandPaletteTaskType) {
    if (taskType === "bug") return <BugIcon />;
    if (taskType === "story") return <BookmarkIcon />;
    if (taskType === "epic") return <ZapIcon />;
    return <PlusIcon />;
}
