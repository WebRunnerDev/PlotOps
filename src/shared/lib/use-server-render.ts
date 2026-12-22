import { useSyncExternalStore } from "react";

const unsubscribe = () => {};
const subscribe = () => unsubscribe;
const inBrowser = () => false;
const onServer = () => true;

/**
 * True while React renders on the server: the build's prerender of the public
 * pages (scripts/ssg.mjs). The browser mounts with `createRoot`, which renders
 * with the client value from the start.
 */
export function useServerRender(): boolean {
    return useSyncExternalStore(subscribe, inBrowser, onServer);
}
