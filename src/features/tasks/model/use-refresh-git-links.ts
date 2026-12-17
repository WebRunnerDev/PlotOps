import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useBackfillGitLinks } from "@/features/tasks/model/use-backfill-git-links";

/** Find open PRs and branches with a task key on GitHub (auto-link). */
export function useRefreshGitLinks({
    canEdit,
    projectId,
}: {
    canEdit: boolean;
    projectId: string;
}) {
    const { t } = useTranslation("board");
    const backfill = useBackfillGitLinks(projectId);

    const refreshGitLinks = () => {
        if (!canEdit || backfill.isPending) return;
        backfill.mutate(undefined, {
            onError: () => {
                toast.error(t("github.refreshLinksFailed"));
            },
            onSuccess: (result) => {
                if (result.configured) {
                    if (result.linked > 0) {
                        toast.success(
                            t("github.refreshLinksLinked", {
                                count: result.linked,
                            })
                        );
                    }
                    if (result.updated > 0) {
                        toast.success(
                            t("github.refreshLinksUpdated", {
                                count: result.updated,
                            })
                        );
                    }
                    // Shown next to a success too: some Repository was skipped.
                    if (result.unavailable > 0) {
                        toast.warning(t("github.refreshLinksUnavailable"));
                    } else if (result.linked === 0 && result.updated === 0) {
                        toast.message(t("github.refreshLinksNone"));
                    }
                } else {
                    toast.error(t("github.refreshLinksNotConfigured"));
                }
            },
        });
    };

    return { isRefreshing: backfill.isPending, refreshGitLinks };
}
