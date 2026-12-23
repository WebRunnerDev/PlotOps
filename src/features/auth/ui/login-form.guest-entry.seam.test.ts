import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("LoginForm Guest Session entry seam", () => {
    // What a demo start does is `useStartGuestDemo`'s, tested with the hook.
    it("starts the demo through the shared demo start, without remote password sign-in", () => {
        const source = readFileSync(
            path.join(dirname, "login-form.tsx"),
            "utf8"
        );

        expect(source).toMatch(/useStartGuestDemo\(\)/);
        expect(source).toMatch(/guestDemo\.start\(\)/);
        expect(source).toMatch(/leaveGuestSession/);
        expect(source).not.toMatch(/startGuestSession/);
        expect(source).not.toMatch(/getGuestCredentials/);
        expect(source).not.toMatch(/signInWithPassword\(\s*getGuest/);
    });
});
