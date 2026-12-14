import {
    MutationObserver,
    QueryClient,
    QueryObserver,
} from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { TaskCustomFieldValue } from "@/features/custom-fields/model/types";

import { customFieldKeys } from "@/features/custom-fields/model/query-keys";
import { taskCustomFieldValueUpsert } from "@/features/custom-fields/model/task-custom-field-value-upsert";

const key = customFieldKeys.taskValues("t1");
const environment: TaskCustomFieldValue = {
    fieldId: "env",
    taskId: "t1",
    value: "Firefox 140",
};

describe("taskCustomFieldValueUpsert", () => {
    it.each([
        ["typed into an empty field", [environment], "1. Open the board"],
        [
            "cleared in a filled field",
            [
                environment,
                { fieldId: "repro", taskId: "t1", value: "Old steps" },
            ],
            "",
        ],
    ])(
        "the Task's values hold a value %s once it saves, while their refetch is still on its way",
        async (_case, saved, value) => {
            const queryClient = new QueryClient();
            queryClient.setQueryData(key, saved);
            // The drawer's values query: its refetch never returns here.
            const unsubscribe = new QueryObserver(queryClient, {
                queryFn: () => new Promise<TaskCustomFieldValue[]>(() => {}),
                queryKey: key,
                staleTime: Infinity,
            }).subscribe(() => {});
            const upsert = new MutationObserver(
                queryClient,
                taskCustomFieldValueUpsert(
                    queryClient,
                    { upsertTaskCustomFieldValue: () => Promise.resolve() },
                    "t1"
                )
            );

            await upsert.mutate({ fieldId: "repro", value });

            expect(queryClient.getQueryData(key)).toEqual([
                environment,
                { fieldId: "repro", taskId: "t1", value },
            ]);
            expect(queryClient.getQueryState(key)?.fetchStatus).toBe(
                "fetching"
            );
            unsubscribe();
        }
    );
});
