import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import {
    formatProfileDisplayName,
    getUserAvatarUrl,
    getUserDisplayName,
} from "@/entities/user";
import { useAuth } from "@/features/auth";
import { isGuest } from "@/features/guest-mode";

type CommentAuthor = { avatarUrl: string | undefined; name: string };

/** Name and picture beside the composer: whoever is about to comment. */
export function useCommentAuthor(): CommentAuthor {
    const { t } = useTranslation("board");
    const { profile, user } = useAuth();
    const guest = isGuest();

    return useMemo(() => {
        if (guest) return { avatarUrl: undefined, name: "Demo Guest" };
        return {
            avatarUrl: user ? (getUserAvatarUrl(user) ?? undefined) : undefined,
            name:
                (profile ? formatProfileDisplayName(profile) : "") ||
                (user ? getUserDisplayName(user) : "") ||
                t("members.unknownUser"),
        };
    }, [guest, profile, t, user]);
}
