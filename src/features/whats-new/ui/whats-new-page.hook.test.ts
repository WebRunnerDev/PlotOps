import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react";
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
        id: `v${version.replaceAll(".", "-")}`,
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
                id: "first-board",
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

/** The state the router keeps on the page's history entry. */
const ROUTER_STATE = { __TSR_index: 3 };

function headingLink(version: string) {
    return screen.getByRole("link", { name: `releaseTitle ${version}` });
}

async function openSelect() {
    const trigger = screen.getByRole("combobox", { name: "jumpLabel" });
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByRole("listbox");
    return trigger;
}

/** Scroll until this entry is `top` px from the window's top. */
function scrollTo(version: string, top: number, landing: number) {
    const items = [
        ...screen.getByRole("list", { name: "timelineLabel" }).children,
    ] as HTMLElement[];
    const target = items.findIndex((item) =>
        item.contains(headingLink(version))
    );
    for (const [index, item] of items.entries()) {
        item.style.scrollMarginTop = `${landing}px`;
        vi.spyOn(item, "getBoundingClientRect").mockReturnValue(
            new DOMRect(0, top + (index - target) * 600, 300, 600)
        );
    }
    act(() => {
        globalThis.dispatchEvent(new Event("scroll"));
    });
}

function versionLink(version: string) {
    return within(
        screen.getByRole("navigation", { name: "jumpLabel" })
    ).getByRole("link", { name: `v${version}` });
}

beforeEach(() => {
    localStorage.clear();
    history.replaceState(ROUTER_STATE, "", "/whats-new");
    // happy-dom adds a history entry here; a browser replaces the current one
    // and drops its state.
    vi.spyOn(location, "replace").mockImplementation((url) => {
        history.replaceState(null, "", url);
    });
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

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
            ["v1.10.0", "#v1-10-0"],
            ["v1.9.0", "#v1-9-0"],
            ["v1.8.0", "#v1-8-0"],
            ["First board", "#first-board"],
        ]);
    });
});

describe("a jump to an entry", () => {
    it.each([
        ["the list of versions", versionLink],
        ["the entry's heading", headingLink],
    ])(
        "from %s replaces the history entry and keeps the router's state",
        (_from, link) => {
            openAfter(null);
            const { length } = history;

            fireEvent.click(link("1.9.0"));

            expect(location.hash).toBe("#v1-9-0");
            expect(history.length).toBe(length);
            expect(history.state).toEqual(ROUTER_STATE);
        }
    );

    it.each(["altKey", "ctrlKey", "metaKey", "shiftKey"])(
        "is left to the browser when the click holds %s",
        (modifier) => {
            openAfter(null);

            // `true`: nobody prevented the default action.
            expect(
                fireEvent.click(versionLink("1.9.0"), { [modifier]: true })
            ).toBe(true);
            expect(location.replace).not.toHaveBeenCalled();
        }
    );
});

describe("the version select", () => {
    it("moves the keyboard to the chosen entry's heading", async () => {
        openAfter(null);
        await openSelect();

        const option = screen.getByRole("option", { name: "v1.8.0" });
        option.focus();
        fireEvent.keyDown(option, { key: "Enter" });

        await waitFor(() => {
            expect(document.activeElement).toBe(headingLink("1.8.0"));
        });
        expect(location.hash).toBe("#v1-8-0");
    });

    it("returns the keyboard to itself when closed without a choice after a jump", async () => {
        openAfter(null);
        await openSelect();
        const option = screen.getByRole("option", { name: "v1.8.0" });
        option.focus();
        fireEvent.keyDown(option, { key: "Enter" });
        await waitFor(() => {
            expect(screen.queryByRole("listbox")).toBeNull();
        });

        const trigger = await openSelect();
        fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });

        await waitFor(() => {
            expect(screen.queryByRole("listbox")).toBeNull();
            expect(document.activeElement).toBe(trigger);
        });
    });
});

describe("the version marked as read", () => {
    it.each([80, 120, 160])(
        "is the entry a jump brought %i px from the top, its landing offset",
        (landing) => {
            openAfter(null);

            scrollTo("1.9.0", landing, landing);

            expect(versionLink("1.9.0").getAttribute("aria-current")).toBe(
                "location"
            );
            expect(
                versionLink("1.8.0").getAttribute("aria-current")
            ).toBeNull();
        }
    );

    it("is the first entry again after a scroll back above the timeline", () => {
        openAfter(null);
        scrollTo("1.9.0", 80, 80);

        scrollTo("1.10.0", 400, 80);

        expect(versionLink("1.10.0").getAttribute("aria-current")).toBe(
            "location"
        );
    });
});
