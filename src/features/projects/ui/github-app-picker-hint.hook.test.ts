import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchGithubAppInstallUrl } from "@/features/projects/api/github-app-status-api";

import { GithubAppPickerHint } from "./github-app-picker-hint";

const INSTALL_URL = "https://github.com/apps/plotops/installations/new";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/auth", async () =>
    vi.importActual("@/features/auth/lib/github-provider-token")
);
vi.mock("@/features/projects/api/github-app-status-api", () => ({
    fetchGithubAppInstallUrl: vi.fn(),
}));

function renderHint(accessToken: null | string) {
    const client = new QueryClient({
        defaultOptions: { queries: { retryDelay: 0 } },
    });
    return render(
        createElement(
            QueryClientProvider,
            { client },
            createElement(GithubAppPickerHint, { accessToken, userId: "u1" })
        )
    );
}

afterEach(() => {
    cleanup();
    vi.mocked(fetchGithubAppInstallUrl).mockReset();
});

describe("GithubAppPickerHint", () => {
    it("links a GitHub App user to the install page", async () => {
        vi.mocked(fetchGithubAppInstallUrl).mockResolvedValue(INSTALL_URL);

        renderHint("ghu_token");

        const link = await screen.findByRole("link", {
            name: /appInstall$/,
        });
        expect(link.getAttribute("href")).toBe(INSTALL_URL);
        expect(screen.getByText(/appPickerHint/)).toBeTruthy();
    });

    it("still explains the list when the link cannot be loaded", async () => {
        vi.mocked(fetchGithubAppInstallUrl).mockRejectedValue(
            new Error("down")
        );

        renderHint("ghu_token");

        await vi.waitFor(() => {
            expect(fetchGithubAppInstallUrl).toHaveBeenCalledTimes(2);
        });
        expect(screen.getByText(/appPickerHint/)).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
    });

    it.each([
        ["an OAuth App token", "gho_token"],
        ["no token", null],
    ])("shows nothing and asks nothing with %s", (_, token) => {
        const { container } = renderHint(token);

        expect(container.textContent).toBe("");
        expect(fetchGithubAppInstallUrl).not.toHaveBeenCalled();
    });
});
