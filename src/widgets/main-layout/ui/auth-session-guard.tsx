import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import {
    getVerifiedAuthUser,
    requireAuthSession,
    useAuth,
} from "@/features/auth";
import { isGuest } from "@/features/guest-mode";
import { supabase } from "@/shared/api/supabase";

/**
 * Re-check Auth on every settled location under main chrome, and whenever the
 * signed-in user changes.
 * Parent `beforeLoad` alone is not enough — sibling navigations often reuse
 * the layout match without re-running it, so a dead JWT left the shell up.
 * Signing out in another tab ends this tab's session without a navigation:
 * the user turning `null` sends this tab to `/sign-in` too (#444 CL-6; the
 * Auth provider already cleared the query cache, #413).
 * `getVerifiedAuthUser` hits the network once per access token, so this adds
 * no round trip per navigation.
 */
export function AuthSessionGuard() {
    const navigate = useNavigate();
    const pathname = useRouterState({
        select: (state) =>
            state.resolvedLocation?.pathname ?? state.location.pathname,
    });
    const userId = useAuth().user?.id;
    const generationReference = useRef(0);

    useEffect(() => {
        if (isGuest()) {
            return;
        }

        const generation = ++generationReference.current;
        const abort = new AbortController();

        void (async () => {
            const gate = await requireAuthSession({
                getUser: getVerifiedAuthUser,
                isGuest: false,
                signOutLocal: async () => {
                    await supabase.auth.signOut({ scope: "local" });
                },
            });

            if (abort.signal.aborted) return;
            if (generation !== generationReference.current) return;
            if (gate !== "redirect-sign-in") return;

            await navigate({ replace: true, to: "/sign-in" });
        })();

        return () => {
            abort.abort();
        };
    }, [navigate, pathname, userId]);

    return null;
}
