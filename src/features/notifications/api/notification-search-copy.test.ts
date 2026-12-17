import i18next, { createInstance } from "i18next";
import { describe, expect, it, vi } from "vitest";

import { resources } from "@/app/locales/resources";
import { notificationSearchCopy } from "@/features/notifications/api/notification-search-copy";
import { APP_LOCALES } from "@/shared/lib/app-locale";

describe("notificationSearchCopy", () => {
    it("returns nothing before i18next is initialised", async () => {
        // Other cases init the shared instance, and Node caches i18next past
        // `vi.resetModules()`: hand the module a fresh, uninitialised one, so
        // this case holds in any order.
        const freshI18next = createInstance();
        vi.resetModules();
        vi.doMock("i18next", () => ({ default: freshI18next }));
        try {
            const { notificationSearchCopy: freshSearchCopy } =
                await import("@/features/notifications/api/notification-search-copy");

            expect(freshSearchCopy("notifications.priority.urgent")).toEqual(
                []
            );
        } finally {
            vi.doUnmock("i18next");
        }
    });

    it.each(APP_LOCALES)(
        "returns a common string in every UI language while the UI is in %s",
        async (lng) => {
            await i18next.init({ lng, resources });

            expect(
                notificationSearchCopy("notifications.priority.urgent")
            ).toEqual([
                resources.ru.common.notifications.priority.urgent,
                resources.en.common.notifications.priority.urgent,
            ]);
        }
    );

    it("returns nothing for a key no language has", async () => {
        await i18next.init({ lng: "en", resources });

        expect(notificationSearchCopy("notifications.kinds.noSuchKey")).toEqual(
            []
        );
    });
});
