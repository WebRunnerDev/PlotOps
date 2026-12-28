import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const { SkeletonList, SkeletonRegion } = await import("./loading-skeletons");

afterEach(cleanup);

/** What the live region holds once its `aria-hidden` parts are left out. */
function spokenText() {
    const status = screen.getByRole("status").cloneNode(true) as HTMLElement;
    for (const hidden of status.querySelectorAll("[aria-hidden]")) {
        hidden.remove();
    }
    return status.textContent;
}

describe("SkeletonRegion", () => {
    it("says the given label as text, not only as a name", () => {
        render(
            createElement(SkeletonRegion, { children: "blocks", label: "Diff" })
        );
        expect(spokenText()).toBe("Diff");
    });

    it("says the common loading text without a label", () => {
        render(createElement(SkeletonRegion, { children: "blocks" }));
        expect(spokenText()).toBe("loading");
    });

    it("hides its blocks from screen readers", () => {
        render(createElement(SkeletonRegion, { children: "blocks" }));
        expect(screen.getByText("blocks").getAttribute("aria-hidden")).toBe(
            "true"
        );
    });
});

describe("SkeletonList", () => {
    it("draws one block per row with neither a mark, a toolbar nor more lines", () => {
        const { container } = render(
            createElement(SkeletonList, { frame: "panel", rows: 2 })
        );
        expect(
            container.querySelectorAll('[data-slot="skeleton"]')
        ).toHaveLength(2);
    });

    it("adds the toolbar, the mark and the second line it is asked for", () => {
        const { container } = render(
            createElement(SkeletonList, {
                frame: "panel",
                leading: "avatar",
                lines: 2,
                rows: 2,
                toolbar: "search",
            })
        );
        expect(
            container.querySelectorAll('[data-slot="skeleton"]')
        ).toHaveLength(7);
    });
});
