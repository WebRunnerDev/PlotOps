import type { TaskLinkKind, TaskLinkPeer } from "@/entities/task";

export type TaskLinkEndpoints = {
    kind: TaskLinkKind;
    sourceTaskId: string;
    targetTaskId: string;
};

/**
 * The stored link behind a peer seen from `taskId`, e.g. to recreate it on
 * Undo. An outgoing peer means `taskId` is the source; incoming, the target.
 */
export function taskLinkEndpoints(
    taskId: string,
    peer: Pick<TaskLinkPeer, "direction" | "kind" | "otherId">
): TaskLinkEndpoints {
    return peer.direction === "outgoing"
        ? { kind: peer.kind, sourceTaskId: taskId, targetTaskId: peer.otherId }
        : { kind: peer.kind, sourceTaskId: peer.otherId, targetTaskId: taskId };
}
