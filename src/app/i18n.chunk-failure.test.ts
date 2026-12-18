import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
    vi.doUnmock("./locales/load-locale");
    vi.doUnmock("@/shared/lib/chunk-load-error");
    vi.unstubAllGlobals();
});

it("a language chunk that fails to load reloads the page once", async () => {
    vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
    vi.stubGlobal("document", {
        cookie: "",
        documentElement: { getAttribute: () => {}, lang: "" },
    });
    const reload = vi.fn(() => true);
    vi.doMock("./locales/load-locale", () => ({
        loadLocale: () =>
            Promise.reject(
                new Error("Failed to fetch dynamically imported module")
            ),
    }));
    vi.doMock("@/shared/lib/chunk-load-error", () => ({
        newDeployReloader: { canReload: () => true, reload },
    }));
    vi.resetModules();

    const { i18nReady } = await import("./i18n");
    await i18nReady;

    expect(reload).toHaveBeenCalled();
});
