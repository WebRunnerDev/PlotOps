import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { TaskDetails, TaskKeyMatch } from "@/entities/task";

import { taskKeys } from "@/entities/task";

import {
    editTaskDescriptionOptimistically,
    taskByKeyQueryOptions,
} from "./use-task-details";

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

describe("taskByKeyQueryOptions", () => {
    it("a deep link opened again does not resolve from the earlier lookup", async () => {
        // The app's client: data counts as fresh for 30 s.
        const queryClient = new QueryClient({
            defaultOptions: { queries: { staleTime: 30_000 } },
        });
        let server: null | TaskKeyMatch = {
            boardId: "board-1",
            id: "task-1",
            key: "TASK-1",
        };
        const options = taskByKeyQueryOptions(
            { fetchTaskByKey: () => Promise.resolve(server) },
            "project-1",
            "task-1"
        );

        const first = new QueryObserver(queryClient, options);
        const unsubscribe = first.subscribe(() => {});
        await queryClient.refetchQueries({ queryKey: options.queryKey });
        expect(first.getCurrentResult().data?.boardId).toBe("board-1");
        unsubscribe();
        // The route has navigated on; the Task is then deleted.
        await new Promise((resolve) => setTimeout(resolve, 0));
        server = null;

        const second = new QueryObserver(queryClient, options);
        expect(second.getCurrentResult().data).toBeUndefined();
    });
});
