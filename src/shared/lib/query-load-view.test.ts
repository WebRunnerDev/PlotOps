import { describe, expect, it } from "vitest";

import {
    isBlockingQueryFailure,
    isWaitingQuery,
    resolveQueryLoadView,
    toQueryLoad,
} from "@/shared/lib/query-load-view";

const loaded = { hasData: true, isError: false };
const failed = { hasData: false, isError: true };
const waiting = { hasData: false, isError: false };
const failedRefetch = { hasData: true, isError: true };

describe("isBlockingQueryFailure", () => {
    it("blocks when the query failed with no data", () => {
        expect(isBlockingQueryFailure(failed)).toBe(true);
    });

    it.each([
        ["a refetch failed over cached data", failedRefetch],
        ["the query has data and no error", loaded],
        ["the query has neither data nor an error", waiting],
    ])("does not block when %s", (_case, query) => {
        expect(isBlockingQueryFailure(query)).toBe(false);
    });
});

describe("isWaitingQuery", () => {
    it("waits while the query has neither data nor an error (as when paused offline)", () => {
        expect(isWaitingQuery(waiting)).toBe(true);
    });

    it.each([
        ["the query failed with no data", failed],
        ["a refetch failed over cached data", failedRefetch],
        ["the query has data and no error", loaded],
    ])("does not wait when %s", (_case, query) => {
        expect(isWaitingQuery(query)).toBe(false);
    });
});

describe("resolveQueryLoadView", () => {
    it("names every query that failed with no data, in the order given", () => {
        expect(
            resolveQueryLoadView({ a: failed, b: loaded, c: failed })
        ).toEqual({ failed: ["a", "c"], kind: "error" });
    });

    it("shows the error while another query is still waiting", () => {
        expect(resolveQueryLoadView({ a: waiting, b: failed })).toEqual({
            failed: ["b"],
            kind: "error",
        });
    });

    it("is loading while a query has neither data nor an error", () => {
        expect(resolveQueryLoadView({ a: loaded, b: waiting })).toEqual({
            kind: "loading",
        });
    });

    it("is ready when a refetch failed over cached data", () => {
        expect(resolveQueryLoadView({ a: loaded, b: failedRefetch })).toEqual({
            kind: "ready",
        });
    });
});

describe("toQueryLoad", () => {
    it.each([
        ["an empty list (an empty Board is loaded)", [], false, loaded],
        ["null (a query that found nothing)", null, false, loaded],
        ["a list", [{ id: "t1" }], false, loaded],
        ["no data yet (also paused offline)", undefined, false, waiting],
        ["no data and an error", undefined, true, failed],
        ["cached data and a failed refetch", [], true, failedRefetch],
    ])("reads %s", (_case, data, isError, expected) => {
        expect(toQueryLoad({ data, isError })).toEqual(expected);
    });
});
