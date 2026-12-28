import type { z } from "zod";

import { describe, expect, expectTypeOf, it } from "vitest";

import type { GuestSandbox } from "../model/types";

import { guestSandboxSchema } from "./guest-session-schema";
import { loadGuestDemoSeed } from "./load-guest-demo-seed";

describe("guestSandboxSchema", () => {
    // Checked by `npm run typecheck`: refusing a value the app writes would
    // end the visitor's demo on the next read.
    it("accepts every GuestSandbox by type", () => {
        expectTypeOf<GuestSandbox>().toExtend<
            z.input<typeof guestSandboxSchema>
        >();
    });

    it("accepts the demo seed", async () => {
        const seed = await loadGuestDemoSeed();

        expect(guestSandboxSchema.safeParse(seed).error).toBeUndefined();
    });
});
