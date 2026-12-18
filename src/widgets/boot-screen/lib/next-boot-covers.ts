/** One boot cover on screen: the current one, or one playing its exit. */
export type BootCover = { exiting: boolean; key: string };

/**
 * The covers after `show` / `key` change, as motion's AnimatePresence kept
 * them: a new key enters while the others play their exit; `show` off sends
 * every cover out; a key shown again during its exit stays. Returns `covers`
 * itself when nothing changes.
 */
export function nextBootCovers(
    covers: readonly BootCover[],
    show: boolean,
    key: string
): readonly BootCover[] {
    const next = covers.map((cover) => ({
        exiting: !(show && cover.key === key),
        key: cover.key,
    }));
    if (show && !next.some((cover) => cover.key === key)) {
        next.push({ exiting: false, key });
    }
    const changed =
        next.length !== covers.length ||
        next.some((cover, index) => cover.exiting !== covers[index]?.exiting);
    return changed ? next : covers;
}
