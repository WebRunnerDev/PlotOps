import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useKeptMapValues } from "./use-kept-map-values";

const bug = { id: "bug" };
const ui = { id: "ui" };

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
});
