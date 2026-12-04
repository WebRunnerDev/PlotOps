import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { TaskDetails } from "@/entities/task";

import { taskKeys } from "@/entities/task";

import { editTaskDescriptionOptimistically } from "./use-task-details";

const key = taskKeys.details("project-1", "task-1");

/** A details query the drawer watches, whose server holds `saved`. */
async function watchedDetails(saved: string) {
    const queryClient = new QueryClient();
    const observer = new QueryObserver<null | TaskDetails>(queryClient, {
        queryFn: () => ({ description: saved, id: "task-1" }),
        queryKey: key,
        staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => {});
    await queryClient.refetchQueries({ queryKey: key });
    return { queryClient, unsubscribe };
}

describe("editTaskDescriptionOptimistically", () => {
    it("shows the edit in the drawer's details at once", async () => {
        const { queryClient, unsubscribe } = await watchedDetails("<p>a</p>");

        editTaskDescriptionOptimistically(
            queryClient,
            "project-1",
            "task-1",
            "<p>b</p>"
        );

        expect(queryClient.getQueryData<TaskDetails>(key)?.description).toBe(
            "<p>b</p>"
        );
        unsubscribe();
    });

    it("two failed edits end on the saved Description, not the first refused one", async () => {
        const { queryClient, unsubscribe } = await watchedDetails("<p>a</p>");

        const rollbackFirst = editTaskDescriptionOptimistically(
            queryClient,
            "project-1",
            "task-1",
            "<p>b</p>"
        );
        const rollbackSecond = editTaskDescriptionOptimistically(
            queryClient,
            "project-1",
            "task-1",
            "<p>c</p>"
        );
        await rollbackFirst();
        await rollbackSecond();

        expect(queryClient.getQueryData<TaskDetails>(key)?.description).toBe(
            "<p>a</p>"
        );
        unsubscribe();
    });
});
