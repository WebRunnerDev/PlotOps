import { describe, expect, it } from "vitest";

import { tokenRefreshKeepsUser } from "./token-refresh-keeps-user";

describe("tokenRefreshKeepsUser", () => {
    it("keeps the user when the token is refreshed for the user already signed in", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                bootFinished: true,
                event: "TOKEN_REFRESHED",
                nextUserId: "user-a",
            })
        ).toBe(true);
    });

    it("applies the user when the refresh lands while the boot still loads the Profile", () => {
        // The boot's event set the user and awaits its Profile; ending the
        // boot here would open the app with no Profile (→ /complete-profile).
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                bootFinished: false,
                event: "TOKEN_REFRESHED",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });

    it("applies the user when the refresh brings another user (sign-in in another tab)", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                bootFinished: true,
                event: "TOKEN_REFRESHED",
                nextUserId: "user-b",
            })
        ).toBe(false);
    });

    it("applies the user when no user was applied yet", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: null,
                bootFinished: true,
                event: "TOKEN_REFRESHED",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });

    it("applies the user on USER_UPDATED: the same user with new metadata", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                bootFinished: true,
                event: "USER_UPDATED",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });

    it("applies the user on SIGNED_IN, which is still validated with the Auth API", () => {
        expect(
            tokenRefreshKeepsUser({
                appliedUserId: "user-a",
                bootFinished: true,
                event: "SIGNED_IN",
                nextUserId: "user-a",
            })
        ).toBe(false);
    });
});
