import { UsersIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { CommandPaletteMember } from "@/features/command-palette/model/rules";

import { CommandGroup, CommandItem } from "@/shared/shadcn/ui/command";

type PaletteMembersGroupProperties = {
    members: readonly CommandPaletteMember[];
    onSelect: (member: CommandPaletteMember) => void;
};

export function PaletteMembersGroup({
    members,
    onSelect,
}: PaletteMembersGroupProperties) {
    const { t } = useTranslation(["command", "common"]);

    return (
        <CommandGroup heading={t("command:members")}>
            {members.map((member) => (
                <CommandItem
                    key={member.userId}
                    onSelect={() => {
                        onSelect(member);
                    }}
                    value={`member-${member.userId}`}
                >
                    <UsersIcon />
                    <span className="min-w-0 truncate">
                        {member.displayName}
                    </span>
                    {member.username ? (
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            @{member.username}
                        </span>
                    ) : null}
                </CommandItem>
            ))}
        </CommandGroup>
    );
}
