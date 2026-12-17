import { useNavigate } from "@tanstack/react-router";

import type { CommandPaletteRecentItem } from "@/features/command-palette/model/recent";
import type {
    CommandPaletteIntent,
    CommandPaletteMember,
} from "@/features/command-palette/model/rules";
import type {
    Destination,
    DestinationContext,
} from "@/shared/lib/destinations";

import { useTasksUiStore } from "@/entities/task";
import {
    openMemberSettingsIntent,
    switchProjectIntent,
} from "@/features/command-palette/model/rules";
import { useCommandPaletteStore } from "@/features/command-palette/model/use-command-palette-store";
import { resolveDestinationAddress } from "@/shared/lib/destinations";

/** What picking an item does: remember it, go there, close the palette. */
export function usePaletteNavigation({
    destinationContext,
    projectId,
    rememberRecent,
    teamId,
}: {
    destinationContext: DestinationContext;
    projectId: null | string;
    rememberRecent: (item: CommandPaletteRecentItem) => void;
    teamId: null | string;
}) {
    const navigate = useNavigate();
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const requestOpenArchiveDialog = useTasksUiStore(
        (state) => state.requestOpenArchiveDialog
    );
    const close = useCommandPaletteStore((state) => state.close);

    function runSelectTask(
        intent: Extract<CommandPaletteIntent, { type: "select-task" }>
    ) {
        if (!projectId) return;
        rememberRecent({ kind: "task", projectId, taskId: intent.taskId });
        selectTask(intent.taskId);
        void navigate({
            params: {
                boardId: intent.boardId,
                projectId,
            },
            search: { task: intent.taskKey },
            to: "/projects/$projectId/boards/$boardId",
        });
        close();
    }

    function runDestination(destination: Destination) {
        const address = resolveDestinationAddress(
            destination,
            destinationContext
        );
        if (!address) return;
        rememberRecent({
            id: destination.id,
            kind: "destination",
            params: address.params,
        });
        void navigate(address);
        close();
    }

    function runSwitchProject(targetProjectId: string) {
        const intent = switchProjectIntent(targetProjectId);
        rememberRecent({ kind: "project", projectId: intent.projectId });
        void navigate({
            params: {
                projectId: intent.projectId,
            },
            to: "/projects/$projectId",
        });
        close();
    }

    function runOpenArchive(
        intent: Extract<CommandPaletteIntent, { type: "open-archive" }>
    ) {
        requestOpenArchiveDialog();
        void navigate({
            params: {
                boardId: intent.boardId,
                projectId: intent.projectId,
            },
            to: "/projects/$projectId/boards/$boardId",
        });
        close();
    }

    function runOpenMember(member: CommandPaletteMember) {
        if (!teamId) return;
        const intent = openMemberSettingsIntent(teamId, member.userId);
        void navigate({
            params: { teamId: intent.teamId },
            to: "/teams/$teamId/settings",
        });
        close();
    }

    return {
        runDestination,
        runOpenArchive,
        runOpenMember,
        runSelectTask,
        runSwitchProject,
    };
}
