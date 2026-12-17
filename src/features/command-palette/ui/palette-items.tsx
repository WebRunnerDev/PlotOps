import { FolderIcon, SquareCheckBigIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Destination } from "@/shared/lib/destinations";

import { formatDestinationPath } from "@/features/command-palette/model/navigation";
import { CommandItem } from "@/shared/shadcn/ui/command";

type PaletteItemProperties = {
    onSelect: () => void;
    /** Keeps the value apart when another group lists the same item. */
    prefix?: string;
};

/** A page, with where it lives ("Project / Settings") on the right. */
export function PaletteDestinationItem({
    destination,
    onSelect,
    prefix = "",
    scope,
}: PaletteItemProperties & { destination: Destination; scope: null | string }) {
    const { t } = useTranslation(["command", "common"]);
    const title = t(destination.titleKey);
    const path = formatDestinationPath({
        parent: "parentKey" in destination ? t(destination.parentKey) : null,
        scope,
        title,
    });
    const Icon = destination.icon;
    return (
        <CommandItem
            onSelect={onSelect}
            value={`${prefix}destination-${destination.id}`}
        >
            <Icon />
            <span className="min-w-0 truncate">{title}</span>
            {path ? (
                <span className="ml-auto min-w-0 shrink truncate text-xs text-muted-foreground">
                    {path}
                </span>
            ) : null}
        </CommandItem>
    );
}

export function PaletteProjectItem({
    onSelect,
    prefix = "",
    project,
}: PaletteItemProperties & { project: { id: string; name: string } }) {
    return (
        <CommandItem
            onSelect={onSelect}
            value={`${prefix}project-${project.id}`}
        >
            <FolderIcon />
            <span>{project.name}</span>
        </CommandItem>
    );
}

export function PaletteTaskItem({
    onSelect,
    prefix = "",
    task,
}: PaletteItemProperties & {
    task: {
        archivedAt?: null | string;
        id: string;
        key: string;
        title: string;
    };
}) {
    const { t } = useTranslation(["command", "common"]);
    return (
        <CommandItem onSelect={onSelect} value={`${prefix}task-${task.id}`}>
            <SquareCheckBigIcon />
            <span className="font-mono text-xs text-muted-foreground">
                {task.key}
            </span>
            <span className="min-w-0 truncate">{task.title}</span>
            {task.archivedAt ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                    {t("command:archivedBadge")}
                </span>
            ) : null}
        </CommandItem>
    );
}
