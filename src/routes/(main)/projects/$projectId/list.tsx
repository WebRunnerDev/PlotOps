import { createFileRoute } from "@tanstack/react-router";

import { LIST_SEARCH_KEYS, type ListPageSearch } from "@/features/list";
import { ListPage } from "@/widgets/list-page";

export const Route = createFileRoute("/(main)/projects/$projectId/list")({
    component: ListRoute,
    validateSearch: (search: Record<string, unknown>): ListPageSearch => {
        const strings: ListPageSearch = {};
        for (const key of [...LIST_SEARCH_KEYS, "filter"] as const) {
            const value = search[key];
            // The router reads `text=123` as a number: a key search stays text.
            if (
                typeof value === "string" ||
                typeof value === "number" ||
                typeof value === "boolean"
            ) {
                strings[key] = String(value);
            }
        }
        return strings;
    },
});

function ListRoute() {
    const { projectId } = Route.useParams();
    const search = Route.useSearch();
    return <ListPage projectId={projectId} search={search} />;
}
