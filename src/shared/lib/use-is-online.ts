import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * Whether TanStack Query takes the network to be up. Offline it pauses every
 * query (`networkMode: "online"`), and a page keeps its skeleton until the
 * connection is back: this is the state that tells the person why.
 */
export function useIsOnline(): boolean {
    return useSyncExternalStore(
        (onChange) => onlineManager.subscribe(onChange),
        () => onlineManager.isOnline(),
        () => true
    );
}
