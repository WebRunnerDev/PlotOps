import { useEffect, useState } from "react";

import type { CommandPaletteRecentItem } from "@/features/command-palette/model/recent";

import {
    readCommandPaletteRecent,
    recordCommandPaletteRecent,
    resolveCommandPaletteRecentOwner,
} from "@/features/command-palette/model/recent";
import { isGuest } from "@/features/guest-mode";

/** Recent picks of the signed-in user or the Guest, read each time it opens. */
export function usePaletteRecent({
    isOpen,
    userId,
}: {
    isOpen: boolean;
    userId: null | string;
}) {
    const guest = isGuest();
    const [recentItems, setRecentItems] = useState<CommandPaletteRecentItem[]>(
        []
    );

    useEffect(() => {
        if (!isOpen) return;
        const owner = resolveCommandPaletteRecentOwner(guest, userId);
        setRecentItems(owner ? readCommandPaletteRecent(owner) : []);
    }, [guest, isOpen, userId]);

    function rememberRecent(item: CommandPaletteRecentItem) {
        const owner = resolveCommandPaletteRecentOwner(guest, userId);
        if (owner) recordCommandPaletteRecent(owner, item);
    }

    return { recentItems, rememberRecent };
}
