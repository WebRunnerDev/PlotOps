import i18next from "i18next";
import { describe, expect, it } from "vitest";

import { resources } from "@/app/locales/resources";
import { notificationSearchCopy } from "@/features/notifications/api/notification-search-copy";

describe("notificationSearchCopy", () => {
    it("returns nothing before i18next is initialised", () => {
        expect(notificationSearchCopy("notifications.priority.urgent")).toEqual(
            []
        );
    });

    it("returns a common string in every UI language, whatever the current one", async () => {
        await i18next.init({ lng: "en", resources });

        expect(notificationSearchCopy("notifications.priority.urgent")).toEqual(
            [
                resources.ru.common.notifications.priority.urgent,
                resources.en.common.notifications.priority.urgent,
            ]
        );
    });

    it("returns nothing for a key no language has", async () => {
        await i18next.init({ lng: "en", resources });

        expect(notificationSearchCopy("notifications.kinds.noSuchKey")).toEqual(
            []
        );
    });
});
