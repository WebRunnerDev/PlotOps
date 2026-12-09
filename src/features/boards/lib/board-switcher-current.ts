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
