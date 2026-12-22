import { describe, expect, it } from "vitest";

import { GUEST_DEMO_SEED } from "@/features/guest-mode/lib/guest-demo-seed";

import {
    parseNotificationMetadata,
    readNotificationMetadata,
} from "./parse-notification-metadata";

const actor = { id: "u1", name: "Sam" };

describe("parseNotificationMetadata", () => {
    it("keeps metadata that matches its kind", () => {
        const metadata = {
            from: { id: "todo", name: "To Do" },
            source: "app",
            to: { id: "done", name: "Done" },
        };
        expect(parseNotificationMetadata("status_change", metadata)).toEqual(
            metadata
        );
    });

    it("keeps keys the kind does not name, such as a Guest row's Actor", () => {
        expect(
            parseNotificationMetadata("priority_change", {
                actor,
                from: "low",
                to: "high",
            })
        ).toEqual({ actor, from: "low", to: "high" });
    });

    it.each([
        ["priority_change", { actor, from: 5, to: {} }],
        ["status_change", { actor, from: "To Do", to: null }],
        ["mention", { actor, commentId: "c1", source: "chat" }],
        ["subtask_change", { action: "moved", actor, subtaskKey: "T-1" }],
        ["board_move", { actor, fromBoard: "Dev", toBoard: { id: "b2" } }],
    ])(
        "keeps only the Actor of %s metadata with a field of the wrong shape",
        (kind, metadata) => {
            expect(parseNotificationMetadata(kind, metadata)).toEqual({
                actor,
            });
        }
    );

    it("drops a malformed Actor from metadata of the wrong shape", () => {
        expect(
            parseNotificationMetadata("status_change", {
                actor: { id: 1 },
                source: "github_webhook",
            })
        ).toEqual({ source: "github_webhook" });
    });

    it.each([null, "text", 42, ["a"]])(
        "reads %j metadata as empty",
        (metadata) => {
            expect(parseNotificationMetadata("comment", metadata)).toEqual({});
        }
    );

    it("keeps any object for a kind without a shape of its own", () => {
        const metadata = { actor, field: "title", source: "app" };
        expect(parseNotificationMetadata("title_change", metadata)).toEqual(
            metadata
        );
    });

    it.each(
        GUEST_DEMO_SEED.notifications.map((row) => [row.kind, row.metadata])
    )(
        "keeps the Guest seed %s Notification's metadata as seeded",
        (kind, metadata) => {
            expect(parseNotificationMetadata(kind, metadata)).toEqual(metadata);
        }
    );
});

describe("readNotificationMetadata", () => {
    it("reads metadata of its kind's shape", () => {
        expect(
            readNotificationMetadata("mention", {
                commentId: "c1",
                source: "comment",
            })
        ).toEqual({ commentId: "c1", source: "comment" });
    });

    it("is undefined for metadata that fell back to the shared fields", () => {
        expect(readNotificationMetadata("mention", { actor })).toBeUndefined();
    });
});
