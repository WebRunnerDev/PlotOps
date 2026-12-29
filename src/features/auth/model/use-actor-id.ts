import { useAuth } from "@/features/auth/model/use-auth";
import { GUEST_SEED_ACTOR_ID, isGuest } from "@/features/guest-mode";

/** Whose Tasks, Comments and filters are "mine": the account, or the demo actor. */
export function useActorId(): string | undefined {
    const { user } = useAuth();
    return isGuest() ? GUEST_SEED_ACTOR_ID : user?.id;
}
