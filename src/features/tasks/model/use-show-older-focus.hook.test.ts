import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useShowOlderFocus } from "./use-show-older-focus";

const loaded = () => Promise.resolve({ isError: false });
const failed = () => Promise.resolve({ isError: true });
const firstPage = ["c2"];
const bothPages = ["c1", "c2"];

function mountHeading() {
    const heading = document.createElement("h3");
    heading.tabIndex = -1;
    document.body.append(heading);
    return heading;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("useShowOlderFocus", () => {
    it("focus lost when the last page loads goes to the heading", () => {
        const heading = mountHeading();
        const { rerender, result } = renderHook(
            ({ comments }) => useShowOlderFocus(comments),
            { initialProps: { comments: firstPage } }
        );
        result.current.headingReference.current = heading;

        void result.current.loadOlder(loaded);
        rerender({ comments: bothPages });

        expect(document.activeElement).toBe(heading);
    });

    it("focus a dialog around the Comments caught goes to the heading", () => {
        const dialog = document.createElement("div");
        dialog.tabIndex = -1;
        document.body.append(dialog);
        const heading = document.createElement("h3");
        heading.tabIndex = -1;
        dialog.append(heading);
        const { rerender, result } = renderHook(
            ({ comments }) => useShowOlderFocus(comments),
            { initialProps: { comments: firstPage } }
        );
        result.current.headingReference.current = heading;

        void result.current.loadOlder(loaded);
        dialog.focus();
        rerender({ comments: bothPages });

        expect(document.activeElement).toBe(heading);
    });

    it("focus the user put on another control stays there", () => {
        const heading = mountHeading();
        const other = document.createElement("button");
        document.body.append(other);
        const { rerender, result } = renderHook(
            ({ comments }) => useShowOlderFocus(comments),
            { initialProps: { comments: firstPage } }
        );
        result.current.headingReference.current = heading;

        void result.current.loadOlder(loaded);
        other.focus();
        rerender({ comments: bothPages });

        expect(document.activeElement).toBe(other);
    });

    it("a failed load leaves the next list change alone", async () => {
        const heading = mountHeading();
        const { rerender, result } = renderHook(
            ({ comments }) => useShowOlderFocus(comments),
            { initialProps: { comments: firstPage } }
        );
        result.current.headingReference.current = heading;

        await act(async () => {
            await result.current.loadOlder(failed);
        });
        rerender({ comments: bothPages });

        expect(document.activeElement).toBe(document.body);
    });

    it("a list change Show more did not start moves no focus", () => {
        const heading = mountHeading();
        const { rerender, result } = renderHook(
            ({ comments }) => useShowOlderFocus(comments),
            { initialProps: { comments: firstPage } }
        );
        result.current.headingReference.current = heading;

        rerender({ comments: bothPages });

        expect(document.activeElement).toBe(document.body);
    });
});
