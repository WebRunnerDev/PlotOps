import type { TaskLinkPeer } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";

/**
 * The linked Task sits in a Done column of its Board. A blocker there no
 * longer blocks (`has_open_blocker`), so the drawer shows it as resolved
 * (BUG-299). Columns not loaded yet count as not Done.
 */
export function isLinkPeerDone(
    columnsByBoardId: ReadonlyMap<string, readonly BoardColumn[]>,
    peer: Pick<TaskLinkPeer, "otherBoardId" | "otherStatus">
): boolean {
    return (
        columnsByBoardId
            .get(peer.otherBoardId)
            ?.find((column) => column.id === peer.otherStatus)?.isDone === true
    );
}
