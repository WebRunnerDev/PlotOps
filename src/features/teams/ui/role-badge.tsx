import { useTranslation } from "react-i18next";

import { roleLabel } from "@/features/teams/lib/role-label";
import { Badge } from "@/shared/shadcn/ui/badge";

export function RoleBadge({ role }: { role: string }) {
    const { t } = useTranslation("board");
    return (
        <Badge className={roleBadgeClass(role)} variant="outline">
            {roleLabel(role, t)}
        </Badge>
    );
}

/** Outline badges as in Figma — uppercase Role name, colored border + text. */
function roleBadgeClass(role: string) {
    switch (role) {
        case "admin": {
            return "border-fuchsia-500/70 bg-transparent font-mono text-xs tracking-wide text-fuchsia-400 uppercase";
        }
        case "contributor": {
            return "border-sky-500/70 bg-transparent font-mono text-xs tracking-wide text-sky-400 uppercase";
        }
        case "manager": {
            return "border-orange-500/70 bg-transparent font-mono text-xs tracking-wide text-orange-400 uppercase";
        }
        case "owner": {
            return "border-amber-500/70 bg-transparent font-mono text-xs tracking-wide text-amber-400 uppercase";
        }
        default: {
            return "border-border bg-transparent font-mono text-xs tracking-wide text-muted-foreground uppercase";
        }
    }
}
