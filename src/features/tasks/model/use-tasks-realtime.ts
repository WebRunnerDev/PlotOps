import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { isGuest } from "@/features/guest-mode";
import { subscribeTasksChannel } from "@/features/tasks/model/tasks-realtime-channel";

/**
 * Keep every Tasks cache of a Project live while mounted (Boards, Project
 * lists, Epics, the drawer). Mounts share one channel. Guest has no Realtime.
 */
export function useTasksRealtime(projectId: string) {
    const queryClient = useQueryClient();
    const guest = isGuest();

    useEffect(() => {
        if (!projectId || guest) return;

        return subscribeTasksChannel(projectId, queryClient);
    }, [guest, projectId, queryClient]);
}
