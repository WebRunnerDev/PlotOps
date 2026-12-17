import { describe, expect, it } from "vitest";

import { invitableRoles } from "@/features/teams/lib/invitable-roles";

describe("invitableRoles", () => {
    it.each([
        [
            "Owner",
            { kind: "owner" },
            ["admin", "manager", "contributor", "viewer"],
        ],
        [
            "Admin",
            { kind: "member", role: "admin" },
            ["manager", "contributor", "viewer"],
        ],
        ["Manager", { kind: "member", role: "manager" }, []],
        ["no Role", null, []],
    ] as const)("%s", (_title, actor, expected) => {
        expect(invitableRoles(actor)).toEqual(expected);
    });
});
