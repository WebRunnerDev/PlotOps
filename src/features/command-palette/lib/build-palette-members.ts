import type { CommandPaletteMember } from "@/features/command-palette/model/rules";

import { formatProfileDisplayName } from "@/features/auth";

/** The Owner first, then Team Members; a person listed twice shows once. */
export function buildPaletteMembers(
    ownerProfile:
        | null
        | undefined
        | {
              first_name: null | string;
              id: string;
              last_name: null | string;
              username: null | string;
          },
    teamMembers: readonly {
        profile: null | {
            first_name: null | string;
            last_name: null | string;
            username: null | string;
        };
        user_id: string;
    }[],
    unknownLabel: string
): CommandPaletteMember[] {
    const byId = new Map<string, CommandPaletteMember>();

    if (ownerProfile) {
        byId.set(ownerProfile.id, {
            displayName: formatProfileDisplayName(ownerProfile) || unknownLabel,
            userId: ownerProfile.id,
            username: ownerProfile.username,
        });
    }

    for (const member of teamMembers) {
        if (!member.profile) continue;
        byId.set(member.user_id, {
            displayName:
                formatProfileDisplayName(member.profile) || unknownLabel,
            userId: member.user_id,
            username: member.profile.username,
        });
    }

    return [...byId.values()];
}
