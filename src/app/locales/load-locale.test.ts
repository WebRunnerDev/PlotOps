import { afterEach, describe, expect, it, vi } from "vitest";

import { namespaces } from "./namespaces";

async function freshLoader() {
    vi.resetModules();
    const { loadLocale } = await import("./load-locale");
    return loadLocale;
}

afterEach(() => {
    vi.doUnmock("./ru");
});

describe("loadLocale", () => {
    it.each(["en", "ru"])("loads every namespace of %s", async (language) => {
        const loadLocale = await freshLoader();

        const bundle = await loadLocale(language);

        expect(Object.keys(bundle ?? {}).toSorted()).toEqual(
            [...namespaces].toSorted()
        );
    });

    it("has no text for a language outside the app's", async () => {
        const loadLocale = await freshLoader();

        await expect(loadLocale("de")).resolves.toBeUndefined();
    });

    it("fetches again after a failed load", async () => {
        vi.doMock("./ru", () => {
            throw new Error("chunk failed");
        });
        const loadLocale = await freshLoader();
        await expect(loadLocale("ru")).rejects.toThrow();

        vi.doUnmock("./ru");
        vi.resetModules();
        const bundle = await loadLocale("ru");

        expect(bundle?.common).toBeDefined();
    });
});
