import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const { SkeletonList, SkeletonRegion } = await import("./loading-skeletons");

afterEach(cleanup);

describe("SkeletonRegion", () => {
    it("is one status with the given label", () => {
        render(
            createElement(SkeletonRegion, { children: "blocks", label: "Diff" })
        );
        expect(screen.getByRole("status", { name: "Diff" })).toBeTruthy();
    });

    it("is named by the common loading text without a label", () => {
        render(createElement(SkeletonRegion, { children: "blocks" }));
        expect(screen.getByRole("status", { name: "loading" })).toBeTruthy();
    });

    it("hides its blocks from screen readers", () => {
        render(createElement(SkeletonRegion, { children: "blocks" }));
        expect(screen.getByText("blocks").getAttribute("aria-hidden")).toBe(
            "true"
        );
    });
});

describe("SkeletonList", () => {
    it("draws one block per row with neither a mark, a search nor a second line", () => {
        const { container } = render(
            createElement(SkeletonList, { frame: "panel", rows: 2 })
        );
        expect(
            container.querySelectorAll('[data-slot="skeleton"]')
        ).toHaveLength(2);
    });

    it("adds the search field, the mark and the second line it is asked for", () => {
        const { container } = render(
            createElement(SkeletonList, {
                frame: "panel",
                leading: "avatar",
                rows: 2,
                search: true,
                secondLine: true,
            })
        );
        expect(
            container.querySelectorAll('[data-slot="skeleton"]')
        ).toHaveLength(7);
    });
});
