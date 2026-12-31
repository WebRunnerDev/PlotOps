import {
    focusManager,
    QueryClient,
    QueryClientProvider,
    useQuery,
} from "@tanstack/react-query";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { projectKeys } from "@/entities/project";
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

async function leaveAndReturn() {
    await act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
    });
}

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

/** The hint next to a repository list that counts as fresh for a minute. */
async function renderHintWithList() {
    vi.mocked(fetchGithubAppInstallUrl).mockResolvedValue(INSTALL_URL);
    const fetchRepos = vi.fn(async () => []);
    function Picker() {
        useQuery({
            queryFn: fetchRepos,
            queryKey: projectKeys.githubRepos("u1"),
            staleTime: 60_000,
        });
        return createElement(GithubAppPickerHint, {
            accessToken: "ghu_token",
            userId: "u1",
        });
    }
    render(
        createElement(
            QueryClientProvider,
            { client: new QueryClient() },
            createElement(Picker)
        )
    );
    const link = await screen.findByRole("link", { name: /appInstall$/ });
    return { fetchRepos, link };
}

afterEach(() => {
    cleanup();
    focusManager.setFocused(undefined);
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

    it("reloads the list on every return to the tab after the link was opened", async () => {
        const { fetchRepos, link } = await renderHintWithList();
        fireEvent.click(link);
        expect(fetchRepos).toHaveBeenCalledTimes(1);

        await leaveAndReturn();
        expect(fetchRepos).toHaveBeenCalledTimes(2);

        await leaveAndReturn();
        expect(fetchRepos).toHaveBeenCalledTimes(3);
    });

    it("reloads the list after the link was opened with the middle button", async () => {
        const { fetchRepos, link } = await renderHintWithList();
        fireEvent(link, new MouseEvent("auxclick", { bubbles: true }));

        await leaveAndReturn();

        expect(fetchRepos).toHaveBeenCalledTimes(2);
    });

    it("leaves a fresh list alone when the link was not opened", async () => {
        const { fetchRepos } = await renderHintWithList();

        await leaveAndReturn();

        expect(fetchRepos).toHaveBeenCalledTimes(1);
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
