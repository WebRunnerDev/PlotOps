import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OfflineNotice } from "./offline-notice";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
    cleanup();
    onlineManager.setOnline(true);
});

// A DOM render: the notice lives in a `role="status"` region that is there
// while online too, so a screen reader announces it when it appears.
describe("OfflineNotice", () => {
    it("says the data waits for the connection while offline", () => {
        onlineManager.setOnline(false);

        render(createElement(OfflineNotice));

        expect(screen.getByRole("status").textContent).toBe("offline.notice");
    });

    it("leaves its status region empty while online", () => {
        onlineManager.setOnline(true);

        render(createElement(OfflineNotice));

        expect(screen.getByRole("status").textContent).toBe("");
    });

    it("shows when the connection drops and hides when it is back", () => {
        onlineManager.setOnline(true);
        render(createElement(OfflineNotice));

        act(() => {
            onlineManager.setOnline(false);
        });
        expect(screen.getByRole("status").textContent).toBe("offline.notice");

        act(() => {
            onlineManager.setOnline(true);
        });
        expect(screen.getByRole("status").textContent).toBe("");
    });
});
