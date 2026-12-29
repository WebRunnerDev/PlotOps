import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key: string, options?: { total?: number; version?: string }) =>
            [key, options?.version ?? options?.total].filter(Boolean).join(" "),
    }),
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({}) }));
vi.mock("@/shared/config/app-version", () => ({ PLOTOPS_VERSION: "1.10.0" }));
vi.mock("../model/releases", () => {
    const text = { en: "Text", ru: "Text" };
    const release = (version: string) => ({
        changes: [{ ...text, kind: "new" }],
        date: "2026-12-01",
        id: version,
        version,
    });
    return {
        WHATS_NEW_ENTRIES: [
            release("1.10.0"),
            release("1.9.0"),
            release("1.8.0"),
            {
                ...release("period"),
                from: "2026-08-01",
                title: { en: "First board", ru: "First board" },
                version: null,
            },
        ],
    };
});

const { useSeenReleaseStore } = await import("../model/seen-release-store");
const { WhatsNewPage } = await import("./whats-new-page");

/** Headings of the entries marked as not seen yet. */
function markedEntries() {
    return within(screen.getByRole("list", { name: "timelineLabel" }))
        .queryAllByText("newBadge")
        .map(
            (badge) =>
                within(badge.closest("li")!).getByRole("heading", { level: 2 })
                    .textContent
        );
}

/** Open the page in a browser that last saw this release. */
function openAfter(lastSeenVersion: null | string) {
    useSeenReleaseStore.setState({ lastSeenVersion });
    return render(createElement(WhatsNewPage));
}

beforeEach(() => {
    localStorage.clear();
});
afterEach(cleanup);

describe("releases that came out since the last visit", () => {
    it("are marked and counted, also once the visit is recorded", () => {
        openAfter("1.8.0");

        expect(useSeenReleaseStore.getState().lastSeenVersion).toBe("1.10.0");
        expect(markedEntries()).toEqual([
            "releaseTitle 1.10.0",
            "releaseTitle 1.9.0",
        ]);
        expect(screen.getByText("newSinceLastVisit 2")).toBeTruthy();
    });

    it("are not marked on a first visit, when every release is new", () => {
        openAfter(null);

        expect(markedEntries()).toEqual([]);
        expect(screen.queryByText(/newSinceLastVisit/)).toBeNull();
    });

    it("are not marked when the latest release was seen", () => {
        openAfter("1.10.0");

        expect(markedEntries()).toEqual([]);
        expect(screen.queryByText(/newSinceLastVisit/)).toBeNull();
    });
});

describe("the list of versions", () => {
    it("links to every entry: a release by version, an earlier period by title", () => {
        openAfter(null);

        const links = within(
            screen.getByRole("navigation", { name: "jumpLabel" })
        ).getAllByRole("link");
        expect(
            links.map((link) => [link.textContent, link.getAttribute("href")])
        ).toEqual([
            ["v1.10.0", "#1.10.0"],
            ["v1.9.0", "#1.9.0"],
            ["v1.8.0", "#1.8.0"],
            ["First board", "#period"],
        ]);
    });
});
