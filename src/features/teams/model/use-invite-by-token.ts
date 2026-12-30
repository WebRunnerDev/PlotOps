import { useEffect, useState } from "react";

import { countJoinedTeams, TEAM_MEMBERSHIPS_CAP } from "@/entities/team";
import { useAuth } from "@/features/auth";
import {
    acceptInviteByToken,
    claimInviteByToken,
    getInviteByToken,
    type InvitePreview,
} from "@/features/teams/api/team-members-api";

import { useTeams } from "./use-teams";

/**
 * The invite a link's token names, for the signed-in user: its preview, and
 * accepting or claiming it. Nothing loads while signed out: the preview RPC
 * answers only a signed-in user. `accept` and `claim` reject on a refusal;
 * after a claim the preview is read again.
 */
export function useInviteByToken(token: string) {
    const { isLoading: authLoading, user } = useAuth();
    const { data: teams = [], isLoading: teamsLoading } = useTeams();

    const [invite, setInvite] = useState<InvitePreview | null>(null);
    const [isLoadingInvite, setIsLoadingInvite] = useState(false);
    const [isActing, setIsActing] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            setInvite(null);
            setIsLoadingInvite(false);
            return;
        }

        let cancelled = false;
        setIsLoadingInvite(true);
        void fetchInvitePreview(token)
            .then((preview) => {
                if (!cancelled) setInvite(preview);
            })
            .catch(() => {
                if (!cancelled) setInvite(null);
            })
            .finally(() => {
                if (!cancelled) setIsLoadingInvite(false);
            });
        return () => {
            cancelled = true;
        };
    }, [authLoading, token, user]);

    const isMembershipCapReached =
        Boolean(user) &&
        !teamsLoading &&
        countJoinedTeams(teams, user?.id ?? "") >= TEAM_MEMBERSHIPS_CAP &&
        !teams.some((team) => team.id === invite?.team_id);

    const accept = async () => {
        setIsActing(true);
        try {
            const { error } = await acceptInviteByToken(token);
            if (error) throw error;
        } finally {
            setIsActing(false);
        }
    };

    const claim = async () => {
        setIsActing(true);
        try {
            const { error } = await claimInviteByToken(token);
            if (error) throw error;
            // A failed read keeps the preview shown: the claim went through.
            const preview = await fetchInvitePreview(token).catch(() => null);
            if (preview) setInvite(preview);
        } finally {
            setIsActing(false);
        }
    };

    return {
        accept,
        claim,
        invite,
        isActing,
        isLoading: authLoading || (Boolean(user) && isLoadingInvite),
        isMembershipCapReached,
        user,
    };
}

/** The invite as the RPC shows it; null when the token names none. */
async function fetchInvitePreview(
    token: string
): Promise<InvitePreview | null> {
    const { data, error } = await getInviteByToken(token);
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) return null;
    const preview = row as InvitePreview;
    return { ...preview, kind: preview.kind === "open" ? "open" : "email" };
}
