// Rule: one label must be true for every state it is shown in. "Unknown" /
// "not found" only once the list loaded without the item; while the list has
// no data (pending, paused offline, failed) the label says it is loading.
export type BoardSwitcherCurrent =
    { kind: "board"; name: string } | { kind: "loading" } | { kind: "unknown" };

/**
 * What the Board switcher's button names. While the Project's Boards have no
 * data (pending, paused offline or failed) it is loading: Unknown board only
 * once the loaded Boards lack this one.
 */
export function boardSwitcherCurrent(
    boards: readonly { id: string; name: string }[] | undefined,
    boardId: string
): BoardSwitcherCurrent {
    if (boards === undefined) return { kind: "loading" };
    const current = boards.find((board) => board.id === boardId);
    return current
        ? { kind: "board", name: current.name }
        : { kind: "unknown" };
}
