import { useMutation, useQueryClient } from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { backfillGitLinks } from "@/features/git-integration";

/**
 * Drawer «Refresh» in the GitHub block: link open PRs and branches with a
 * task key across the Project's Repositories, then reload Tasks.
 */
export function useBackfillGitLinks(projectId: string) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => backfillGitLinks(projectId),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: taskKeys.all });
        },
    });
}
