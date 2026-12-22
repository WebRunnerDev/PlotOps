import { isRedirect } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mainAppRouteGate } from "./main-app-route-gate";

const state = vi.hoisted(() => ({
    getUser: vi.fn(),
    guest: false,
    signOut: vi.fn(async () => ({ error: null })),
}));

vi.mock("@/features/guest-mode", () => ({
    hasMainAppAccess: (hasAuthUser: boolean) => hasAuthUser || state.guest,
    isGuest: () => state.guest,
}));

vi.mock("../model/verified-auth-user", () => ({
    getVerifiedAuthUser: state.getUser,
}));

vi.mock("@/shared/api/supabase", () => ({
    supabase: { auth: { signOut: state.signOut } },
}));

const user = { id: "user-1" };
const location = { pathname: "/about", searchStr: "?x=1" };

function gate(auth: {
    profileNamesComplete: boolean;
    user: null | typeof user;
}) {
    return mainAppRouteGate({
        // The gate reads only the user's presence.
        context: { auth: auth as never },
        location,
    });
}

/** The redirect `promise` throws, or undefined when it resolves. */
async function thrownRedirect(promise: Promise<unknown>) {
    try {
        await promise;
    } catch (error) {
        if (isRedirect(error)) return error.options;
        throw error;
    }
    return;
}

beforeEach(() => {
    state.guest = false;
    state.getUser.mockReset();
    state.getUser.mockResolvedValue({ error: null, user });
    state.signOut.mockClear();
});

describe("mainAppRouteGate", () => {
    it("reports no access for a visitor neither signed in nor in a Guest Session", async () => {
        await expect(
            gate({ profileNamesComplete: false, user: null })
        ).resolves.toBe("no-access");
        expect(state.getUser).not.toHaveBeenCalled();
    });

    it("lets a Guest into the app without asking Auth or the profile gate", async () => {
        state.guest = true;

        await expect(
            gate({ profileNamesComplete: false, user: null })
        ).resolves.toBe("app");
        expect(state.getUser).not.toHaveBeenCalled();
    });

    it("lets a signed-in user with a live session and a complete profile into the app", async () => {
        await expect(gate({ profileNamesComplete: true, user })).resolves.toBe(
            "app"
        );
    });

    it("signs a dead session out locally and sends it to sign-in", async () => {
        state.getUser.mockResolvedValue({ error: null, user: null });

        const options = await thrownRedirect(
            gate({ profileNamesComplete: true, user })
        );

        expect(options?.to).toBe("/sign-in");
        expect(state.signOut).toHaveBeenCalledWith({ scope: "local" });
    });

    it("sends a signed-in user without a full name to complete the profile, back to the page after", async () => {
        const options = await thrownRedirect(
            gate({ profileNamesComplete: false, user })
        );

        expect(options?.to).toBe("/complete-profile");
        expect(options?.search).toEqual({ redirect: "/about?x=1" });
    });
});
