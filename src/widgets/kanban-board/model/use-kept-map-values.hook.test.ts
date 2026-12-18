import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode, Suspense, use } from "react";
import { describe, expect, it } from "vitest";

import { useKeptMapValues } from "./use-kept-map-values";

const bug = { id: "bug" };
const ui = { id: "ui" };

/** Never settles: a render that reads it is thrown away, never committed. */
const pending = new Promise<never>(() => {});

function InSuspense({ children }: { children: ReactNode }) {
    return createElement(Suspense, { fallback: undefined }, children);
}

describe("useKeptMapValues", () => {
    it("gives the value of an earlier render while a rebuilt map holds an equal one", () => {
        const first = [bug];
        const { rerender, result } = renderHook(
            ({ map }) => useKeptMapValues(map),
            { initialProps: { map: new Map([["a", first]]) } }
        );

        rerender({ map: new Map([["a", [bug]]]) });
        rerender({ map: new Map([["a", [bug]]]) });

        expect(result.current.get("a")).toBe(first);
    });

    it("gives the new value once the rebuilt map's value changes", () => {
        const { rerender, result } = renderHook(
            ({ map }) => useKeptMapValues(map),
            { initialProps: { map: new Map([["a", [bug]]]) } }
        );
        const changed = [bug, ui];

        rerender({ map: new Map([["a", changed]]) });

        expect(result.current.get("a")).toBe(changed);
    });

    it("keeps the committed value past a render that was thrown away", async () => {
        const first = [bug];
        const { rerender, result } = renderHook(
            ({ map, suspend }) => {
                const kept = useKeptMapValues(map);
                if (suspend) use(pending);
                return kept;
            },
            {
                initialProps: { map: new Map([["a", first]]), suspend: false },
                wrapper: InSuspense,
            }
        );

        rerender({ map: new Map([["a", [bug, ui]]]), suspend: true });
        // The boundary shows its fallback; the update that ends it flushes
        // only in an async act.
        await act(async () => {
            rerender({ map: new Map([["a", [bug]]]), suspend: false });
        });

        expect(result.current.get("a")).toBe(first);
    });
});
