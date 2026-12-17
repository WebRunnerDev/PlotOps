import { describe, expect, it } from "vitest";

import { buildPaletteMembers } from "@/features/command-palette/lib/build-palette-members";

const owner = {
    first_name: "Ada",
    id: "owner",
    last_name: "Lovelace",
    username: "ada",
};

describe("buildPaletteMembers", () => {
    it("lists the Owner first, then Team Members", () => {
        const members = buildPaletteMembers(
            owner,
            [
                {
                    profile: {
                        first_name: "Alan",
                        last_name: "Turing",
                        username: "alan",
                    },
                    user_id: "alan",
                },
            ],
            "Unknown"
        );
        expect(members.map((member) => member.userId)).toEqual([
            "owner",
            "alan",
        ]);
    });

    it("lists a person who is both once", () => {
        const members = buildPaletteMembers(
            owner,
            [{ profile: owner, user_id: "owner" }],
            "Unknown"
        );
        expect(members).toHaveLength(1);
    });

    it("leaves out a Team Member whose profile is missing", () => {
        expect(
            buildPaletteMembers(
                null,
                [{ profile: null, user_id: "ghost" }],
                "Unknown"
            )
        ).toEqual([]);
    });

    it("names a person without any name by the fallback", () => {
        const nameless = { first_name: null, last_name: null, username: null };
        expect(
            buildPaletteMembers(
                undefined,
                [{ profile: nameless, user_id: "x" }],
                "Unknown"
            )[0]?.displayName
        ).toBe("Unknown");
    });
});
