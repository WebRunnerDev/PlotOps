import { describe, expect, it } from "vitest";

import { resolveTaskDetailsState } from "./resolve-task-details-state";

describe("resolveTaskDetailsState", () => {
    it("is loading until the Task's details first arrive", () => {
        expect(
            resolveTaskDetailsState({
                data: undefined,
                isError: false,
                isFetching: true,
            })
        ).toBe("loading");
    });

    it("is an error once the first load failed after its retries", () => {
        expect(
            resolveTaskDetailsState({
                data: undefined,
                isError: true,
                isFetching: false,
            })
        ).toBe("error");
    });

    it("is loading again while a retry after the error runs", () => {
        expect(
            resolveTaskDetailsState({
                data: undefined,
                isError: true,
                isFetching: true,
            })
        ).toBe("loading");
    });

    it("keeps the loaded details when a later refetch fails", () => {
        expect(
            resolveTaskDetailsState({
                data: { description: "<p>a</p>", id: "task-1" },
                isError: true,
                isFetching: false,
            })
        ).toBe("ready");
    });

    it("is ready for a Task that is gone (details answer null)", () => {
        expect(
            resolveTaskDetailsState({
                data: null,
                isError: false,
                isFetching: false,
            })
        ).toBe("ready");
    });
});
