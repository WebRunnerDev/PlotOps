import { redirect } from "@tanstack/react-router";

import { hasMainAppAccess, isGuest } from "@/features/guest-mode";
import { supabase } from "@/shared/api/supabase";

import type { AuthContextValue } from "../model/types";

import { getVerifiedAuthUser } from "../model/verified-auth-user";
import { isProfileGateRequired } from "./guest-profile-gate";
import { requireAuthSession } from "./require-auth-session";

type MainAppRouteGateInput = {
    context: { auth: Pick<AuthContextValue, "profileNamesComplete" | "user"> };
    location: { pathname: string; searchStr: string };
};

/**
 * The checks a page runs before it shows inside the app chrome: the `(main)`
 * layout, and `/about` for a visitor who may enter the app. "no-access": the
 * visitor is neither signed in nor in a Guest Session, or their session was
 * dead and has just been signed out; the caller decides where they go
 * (`(main)`: `/sign-in`; `/about`: its public frame). A signed-in user
 * without a full name goes to `/complete-profile` and comes back after.
 */
export async function mainAppRouteGate({
    context,
    location,
}: MainAppRouteGateInput): Promise<"app" | "no-access"> {
    const guest = isGuest();

    if (!hasMainAppAccess(Boolean(context.auth.user))) {
        return "no-access";
    }

    // React `auth.user` alone is not enough — a dead/missing JWT still
    // leaves chrome mounted while queries return empty/401.
    const authGate = await requireAuthSession({
        // Network check at most once per access token, not per navigation.
        getUser: getVerifiedAuthUser,
        isGuest: guest,
        signOutLocal: async () => {
            await supabase.auth.signOut({ scope: "local" });
        },
    });
    if (authGate === "redirect-sign-in") {
        return "no-access";
    }

    if (
        context.auth.user &&
        isProfileGateRequired({
            isGuest: guest,
            profileNamesComplete: context.auth.profileNamesComplete,
        })
    ) {
        throw redirect({
            search: {
                redirect: `${location.pathname}${location.searchStr}`,
            },
            to: "/complete-profile",
        });
    }

    return "app";
}
