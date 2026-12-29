import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GUEST_SEED_ACTOR_ID } from "@/features/guest-mode";

import { useActorId } from "./use-actor-id";

const state = vi.hoisted(() => ({
    guest: false,
    user: undefined as undefined | { id: string },
}));

vi.mock("@/features/auth/model/use-auth", () => ({
    useAuth: () => ({ user: state.user }),
}));
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => state.guest,
}));

beforeEach(() => {
    state.guest = false;
    state.user = undefined;
});

function actorId() {
    return renderHook(() => useActorId()).result.current;
}

describe("useActorId", () => {
    it("is the signed-in account", () => {
        state.user = { id: "user-1" };

        expect(actorId()).toBe("user-1");
    });

    it("is the demo actor in Guest Mode", () => {
        state.guest = true;

        expect(actorId()).toBe(GUEST_SEED_ACTOR_ID);
    });

    it("is nobody before the account loads", () => {
        expect(actorId()).toBeUndefined();
    });
});
