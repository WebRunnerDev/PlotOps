import { getUserInitials } from "@/features/auth";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";

/** A Comment author's square avatar, initials while the image is missing. */
export function CommentAvatar({
    avatarUrl,
    name,
    size = "md",
}: {
    avatarUrl?: string;
    name: string;
    size?: "md" | "sm";
}) {
    return (
        <Avatar
            className={cn(
                "shrink-0 rounded-none",
                size === "sm" ? "size-7" : "size-8"
            )}
        >
            {avatarUrl ? <AvatarImage alt="" src={avatarUrl} /> : undefined}
            <AvatarFallback className="rounded-none text-meta">
                {getUserInitials(name)}
            </AvatarFallback>
        </Avatar>
    );
}
