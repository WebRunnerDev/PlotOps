import { describe, expect, it } from "vitest";

import { tokenRefreshKeepsUser } from "./token-refresh-keeps-user";

describe("tokenRefreshKeepsUser", () => {
    it("keeps the user when the token is refreshed for the user already signed in", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                event: "TOKEN_REFRESHED",
                nextUserId: "user-a",
            })
        ).toBe(true);
    });

    it("applies the user when the refresh brings another user (sign-in in another tab)", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                event: "TOKEN_REFRESHED",
                nextUserId: "user-b",
            })
        ).toBe(false);
    });

    it("applies the user when no user was applied yet", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: null,
                event: "TOKEN_REFRESHED",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });

    it("applies the user on USER_UPDATED: the same user with new metadata", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                event: "USER_UPDATED",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });

    it("applies the user on SIGNED_IN, which is still validated with the Auth API", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                event: "SIGNED_IN",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });
});
