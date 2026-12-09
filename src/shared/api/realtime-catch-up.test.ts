import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { catchUpAfterReconnect } from "./realtime-catch-up";

const queryKey = ["notifications", "list"] as const;
let unsubscribe: (() => void) | undefined;

afterEach(() => {
    unsubscribe?.();
    unsubscribe = undefined;
});

/** A query on screen (one observer), loaded once, and its fetch counter. */
async function watchedQuery() {
    const queryClient = new QueryClient();
    const fetchRows = vi.fn(() => Promise.resolve("rows"));
    const observer = new QueryObserver(queryClient, {
        queryFn: fetchRows,
        queryKey,
    });
    unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(fetchRows).toHaveBeenCalledTimes(1));
    const onStatus = catchUpAfterReconnect(() => {
        void queryClient.invalidateQueries({ queryKey });
    });
    return { fetchRows, onStatus };
}

describe("catchUpAfterReconnect", () => {
    it("refetches the query when the channel is SUBSCRIBED again after CHANNEL_ERROR", async () => {
        const { fetchRows, onStatus } = await watchedQuery();

        onStatus("SUBSCRIBED");
        onStatus("CHANNEL_ERROR");
        onStatus("SUBSCRIBED");

        await vi.waitFor(() => expect(fetchRows).toHaveBeenCalledTimes(2));
    });

    it("does not refetch on the first SUBSCRIBED: the query has just loaded", async () => {
        const { fetchRows, onStatus } = await watchedQuery();

        onStatus("SUBSCRIBED");
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(fetchRows).toHaveBeenCalledTimes(1);
    });

    it("refetches after TIMED_OUT, a join that never got its reply", () => {
        const onCatchUp = vi.fn();
        const onStatus = catchUpAfterReconnect(onCatchUp);

        onStatus("TIMED_OUT");
        onStatus("SUBSCRIBED");

        expect(onCatchUp).toHaveBeenCalledTimes(1);
    });

    it("does not count CLOSED as an outage: removeChannel closes the channel on purpose", () => {
        const onCatchUp = vi.fn();
        const onStatus = catchUpAfterReconnect(onCatchUp);

        onStatus("SUBSCRIBED");
        onStatus("CLOSED");
        onStatus("SUBSCRIBED");

        expect(onCatchUp).not.toHaveBeenCalled();
    });

    it("catches up once per outage, however many errors it had", () => {
        const onCatchUp = vi.fn();
        const onStatus = catchUpAfterReconnect(onCatchUp);

        onStatus("SUBSCRIBED");
        onStatus("CHANNEL_ERROR");
        onStatus("TIMED_OUT");
        onStatus("CHANNEL_ERROR");
        onStatus("SUBSCRIBED");
        expect(onCatchUp).toHaveBeenCalledTimes(1);

        onStatus("SUBSCRIBED");
        expect(onCatchUp).toHaveBeenCalledTimes(1);

        onStatus("TIMED_OUT");
        onStatus("SUBSCRIBED");
        expect(onCatchUp).toHaveBeenCalledTimes(2);
    });
});
