import type { LucideIcon } from "lucide-react";

import {
    ArrowRight,
    Ban,
    CircleCheck,
    CircleHelp,
    Link2,
    XIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type { TaskLinkPeer } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { QueryLoadView } from "@/shared/lib/query-load-view";

import {
    blockerGroupTone,
    type BlockerState,
    blockerState,
    resolveColumnStatus,
} from "@/features/tasks/lib/column-status";
import { ColumnStatusLabel } from "@/features/tasks/ui/column-status-label";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";

type LinkTone =
    "blockedBy" | "blocks" | "relates" | "resolvedBlocker" | "unknownBlocker";

/** A blocker row's tone by its state. */
const ROW_TONE_BY_BLOCKER = {
    done: "resolvedBlocker",
    open: "blockedBy",
    unknown: "unknownBlocker",
} as const satisfies Record<BlockerState, LinkTone>;

const LINK_TONE: Record<
    LinkTone,
    {
        accent: string;
        header: string;
        icon: LucideIcon;
        iconClass: string;
        row: string;
    }
> = {
    blockedBy: {
        accent: "before:bg-destructive",
        header: "text-destructive",
        icon: Ban,
        iconClass: "text-destructive",
        row: "border-destructive/25 bg-destructive/5 hover:bg-destructive/10",
    },
    blocks: {
        accent: "before:bg-amber-500",
        header: "text-amber-600 dark:text-amber-400",
        icon: ArrowRight,
        iconClass: "text-amber-600 dark:text-amber-400",
        row: "border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10",
    },
    relates: {
        accent: "before:bg-muted-foreground",
        header: "text-foreground",
        icon: Link2,
        iconClass: "text-muted-foreground",
        row: "border-border bg-muted/30 hover:bg-muted/60",
    },
    // A blocker in a Done column: it no longer blocks (BUG-299).
    resolvedBlocker: {
        accent: "before:bg-muted-foreground/40",
        header: "text-muted-foreground",
        icon: CircleCheck,
        iconClass: "text-muted-foreground",
        row: "border-border bg-muted/20 hover:bg-muted/50",
    },
    // A blocker whose Board columns have not loaded (or failed): not shown as
    // open, nor as resolved (TASK-322).
    unknownBlocker: {
        accent: "before:bg-muted-foreground",
        header: "text-foreground",
        icon: CircleHelp,
        iconClass: "text-muted-foreground",
        row: "border-border bg-muted/30 hover:bg-muted/60",
    },
};

/**
 * One group of a Task's links (Blocked by, Blocks, Relates to). A blocker's
 * tone follows its column: open, Done, or unknown while the columns load.
 */
export function LinkGroup({
    canEdit,
    columnsByBoardId,
    columnsLoad,
    onOpen,
    onRemove,
    peers,
    title,
    tone,
}: {
    canEdit: boolean;
    columnsByBoardId: ReadonlyMap<string, BoardColumn[]>;
    columnsLoad: QueryLoadView<string>["kind"];
    onOpen: (taskId: string) => void;
    onRemove: (peer: TaskLinkPeer) => Promise<void>;
    peers: TaskLinkPeer[];
    title: string;
    tone: LinkTone;
}) {
    const { t } = useTranslation("board");
    // Each peer's status, looked up once for the row and the header.
    const rows = peers.map((peer) => {
        const status = resolveColumnStatus(columnsByBoardId, columnsLoad, {
            boardId: peer.otherBoardId,
            status: peer.otherStatus,
        });
        // Only a blocker's Done-ness changes its tone; other links keep theirs.
        const blocker: BlockerState =
            tone === "blockedBy" ? blockerState(status) : "open";
        return { blocker, peer, status };
    });
    const style =
        LINK_TONE[
            tone === "blockedBy"
                ? blockerGroupTone(rows.map((row) => row.blocker))
                : tone
        ];
    const Icon = style.icon;

    if (peers.length === 0) return;

    return (
        <div className="flex flex-col gap-1.5">
            <span
                className={cn(
                    "flex items-center gap-1.5 text-meta font-medium",
                    style.header
                )}
            >
                <Icon
                    aria-hidden
                    className={cn("size-3.5 shrink-0", style.iconClass)}
                />
                <span>{title}</span>
                <Badge
                    className="rounded-sm px-1.5 font-mono"
                    variant="secondary"
                >
                    {peers.length}
                </Badge>
            </span>
            <ul className="flex flex-col gap-1">
                {rows.map(({ blocker, peer, status }) => {
                    const resolved = blocker === "done";
                    const rowStyle =
                        tone === "blockedBy"
                            ? LINK_TONE[ROW_TONE_BY_BLOCKER[blocker]]
                            : style;
                    return (
                        <li
                            className="flex min-w-0 items-center gap-1"
                            key={peer.id}
                        >
                            <button
                                className={cn(
                                    "relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-none border px-2 py-1.5 pl-3 text-left outline-none before:absolute before:inset-y-0 before:left-0 before:w-0.5 focus-visible:ring-3 focus-visible:ring-ring/50",
                                    rowStyle.accent,
                                    rowStyle.row
                                )}
                                onClick={() => {
                                    onOpen(peer.otherId);
                                }}
                                title={
                                    resolved
                                        ? t("taskLinks.blockerDone")
                                        : undefined
                                }
                                type="button"
                            >
                                <Badge
                                    className="max-w-24 shrink-0 truncate rounded-sm font-mono"
                                    variant="outline"
                                >
                                    {peer.otherKey}
                                </Badge>
                                <span
                                    className={cn(
                                        "min-w-0 truncate text-ui",
                                        resolved &&
                                            "text-muted-foreground line-through"
                                    )}
                                >
                                    {peer.otherTitle}
                                </span>
                                {resolved ? (
                                    <span className="sr-only">
                                        {t("taskLinks.blockerDone")}
                                    </span>
                                ) : undefined}
                                <ColumnStatusLabel
                                    className="max-w-28 shrink-0 truncate text-meta text-muted-foreground"
                                    status={status}
                                    storedStatus={peer.otherStatus}
                                />
                            </button>
                            {canEdit ? (
                                <Button
                                    aria-label={t("taskLinks.remove", {
                                        key: peer.otherKey,
                                    })}
                                    className="size-8 shrink-0"
                                    onClick={() => {
                                        void onRemove(peer);
                                    }}
                                    size="icon"
                                    type="button"
                                    variant="ghost"
                                >
                                    <XIcon className="size-4" />
                                </Button>
                            ) : undefined}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
