import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { inviteUrl } from "@/features/teams/api/team-members-api";

/** Copies a Team invite's link; resolves whether the copy worked. */
export function useCopyInviteLink() {
    const { t } = useTranslation("board");
    const copyInviteLink = async (
        token: string,
        options?: { silent?: boolean }
    ) => {
        try {
            await navigator.clipboard.writeText(inviteUrl(token));
            if (!options?.silent) {
                toast.success(t("members.linkCopied"));
            }
            return true;
        } catch {
            if (!options?.silent) {
                toast.error(t("members.copyFailed"));
            }
            return false;
        }
    };
    return copyInviteLink;
}
