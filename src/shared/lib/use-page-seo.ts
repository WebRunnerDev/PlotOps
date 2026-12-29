import { useEffect } from "react";

import { applyPageSeo, type PageSeo } from "./seo";

/** Keeps `<head>` in sync when navigating between public SPA routes. */
export function usePageSeo({ description, noindex, path, title }: PageSeo) {
    useEffect(() => {
        applyPageSeo({ description, noindex, path, title });
    }, [description, noindex, path, title]);
}
