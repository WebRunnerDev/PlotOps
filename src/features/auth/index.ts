export { signInWithGoogle } from "./api/auth-api";
export { ensureUserProfile } from "./api/profile-api";
export {
    DEMO_ACCOUNT_BADGE_I18N_KEY,
    demoAccountBadgeVisible,
} from "./lib/demo-account-badge";
export { fetchGitHubAuthenticatedUser } from "./lib/fetch-github-authenticated-user";
export type { GitHubReconnectNeed } from "./lib/github-reconnect-need";
export { guestActionPolicy } from "./lib/guest-action-policy";
export type { GuestActionPolicy } from "./lib/guest-action-policy";
export { isProfileGateRequired } from "./lib/guest-profile-gate";
export type { ProfileGateInput } from "./lib/guest-profile-gate";
export { mainAppRouteGate } from "./lib/main-app-route-gate";
export { requireAuthSession } from "./lib/require-auth-session";
export { rewriteAuthEntryLocation } from "./lib/rewrite-auth-entry-location";
export {
    oauthConsentHref,
    parseAuthorizationId,
    PENDING_OAUTH_CONSENT_KEY,
} from "./lib/safe-app-redirect";
export {
    signInRouteBeforeLoad,
    type SignInSearch,
} from "./lib/sign-in-route-gate";
export {
    formatProfileDisplayName,
    getUserAvatarUrl,
    getUserDisplayName,
    getUserInitials,
    githubLoginFromUser,
} from "./lib/user-display";
export { AuthContext } from "./model/auth-context";
export { AuthProvider } from "./model/auth-provider";
export {
    clearGitHubAccessToken,
    getGitHubAccessToken,
    subscribeGitHubAccessToken,
} from "./model/github-token";
export type { AuthContextValue } from "./model/types";
export { useAuth } from "./model/use-auth";
export { useGitHubReconnect } from "./model/use-github-reconnect";
export { getVerifiedAuthUser } from "./model/verified-auth-user";
