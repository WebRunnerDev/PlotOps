import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { TEAM_MEMBERSHIPS_CAP } from "@/entities/team";
import { AppShellSeo } from "@/features/app-shell/ui";
import { useInviteByToken } from "@/features/teams";
import { appLocale } from "@/shared/lib/app-locale";
import { isCapExceeded } from "@/shared/lib/is-cap-exceeded";
import { safeRemoveItem, safeSetItem } from "@/shared/lib/safe-storage";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { PublicPageShell } from "@/widgets/auth-page-shell";

const PENDING_INVITE_KEY = "plotops_pending_invite";

export function InvitePage({ token }: { token: string }) {
    const { t } = useTranslation("board");
    const navigate = useNavigate();
    const {
        accept,
        claim,
        invite,
        isActing,
        isLoading,
        isMembershipCapReached,
        user,
    } = useInviteByToken(token);

    const onAccept = async () => {
        if (!invite || isActing) return;
        try {
            await accept();
            safeRemoveItem("sessionStorage", PENDING_INVITE_KEY);
            toast.success(t("invite.acceptSuccess"));
            void navigate({ to: "/home" });
        } catch (acceptError) {
            toast.error(
                isCapExceeded(acceptError, "team_memberships_cap")
                    ? t("invite.membershipCapReached", {
                          cap: TEAM_MEMBERSHIPS_CAP,
                      })
                    : t("invite.acceptFailed")
            );
        }
    };

    const onClaim = async () => {
        if (!invite || isActing) return;
        try {
            await claim();
            toast.success(t("invite.claimSuccess"));
        } catch {
            toast.error(t("invite.claimFailed"));
        }
    };

    /** Sign-in and sign-up bring the visitor back here. */
    const rememberInvite = () => {
        safeSetItem("sessionStorage", PENDING_INVITE_KEY, token);
    };

    const content = (() => {
        if (isLoading) {
            return (
                <div className="flex min-h-[50vh] w-full min-w-0 items-center justify-center px-4">
                    <Spinner className="size-8 text-primary" />
                </div>
            );
        }

        if (!user) {
            return (
                <PublicPageShell>
                    <header className="flex min-w-0 flex-col gap-1 break-words">
                        <p className="text-meta text-muted-foreground">
                            {t("invite.eyebrow")}
                        </p>
                        <h1 className="text-h1">{t("invite.signInTitle")}</h1>
                        <p className="text-ui text-muted-foreground">
                            {t("invite.createAccountFirst")}
                        </p>
                    </header>
                    <div className="flex flex-col gap-3">
                        <Button
                            className="w-full"
                            nativeButton={false}
                            onClick={rememberInvite}
                            render={<Link to="/sign-up" />}
                            size="lg"
                        >
                            {t("invite.createAccount")}
                        </Button>
                        <Button
                            className="w-full"
                            nativeButton={false}
                            onClick={rememberInvite}
                            render={<Link to="/sign-in" />}
                            size="lg"
                            variant="outline"
                        >
                            {t("invite.signIn")}
                        </Button>
                    </div>
                </PublicPageShell>
            );
        }

        if (!invite) {
            return (
                <PublicPageShell className="gap-4">
                    <Alert variant="destructive">
                        <AlertDescription>
                            {t("invite.notFound")}
                        </AlertDescription>
                    </Alert>
                    <Button
                        className="w-full"
                        nativeButton={false}
                        render={<Link to="/home" />}
                        size="lg"
                    >
                        {t("invite.goHome")}
                    </Button>
                </PublicPageShell>
            );
        }

        return (
            <PublicPageShell>
                <header className="flex min-w-0 flex-col gap-1 break-words">
                    <p className="text-meta text-muted-foreground">
                        {t("invite.eyebrow")}
                    </p>
                    <h1 className="text-h1">{invite.team_name}</h1>
                    <p className="text-ui text-muted-foreground">
                        {t("invite.asRole", {
                            role: t(`members.roles.${invite.role}`),
                        })}
                    </p>
                </header>

                <div className="min-w-0 break-words border border-border p-4 text-ui">
                    <p>
                        {invite.kind === "open"
                            ? t("invite.openDescription")
                            : invite.email_matches
                              ? t("invite.forYourEmail", {
                                    email:
                                        user.email ?? t("members.unknownUser"),
                                })
                              : t("invite.forOtherEmail")}
                    </p>
                    {invite.expires_at ? (
                        <p className="mt-1 text-muted-foreground">
                            {t("invite.expires", {
                                date: new Date(
                                    invite.expires_at
                                ).toLocaleString(appLocale()),
                            })}
                        </p>
                    ) : (
                        <p className="mt-1 text-muted-foreground">
                            {t("invite.noExpiry")}
                        </p>
                    )}
                </div>

                {invite.status === "pending" ? undefined : (
                    <Alert>
                        <AlertDescription>
                            {t(`invite.status.${invite.status}`)}
                        </AlertDescription>
                    </Alert>
                )}

                {invite.status === "pending" ? (
                    <div className="flex flex-col gap-3">
                        <p className="text-ui text-muted-foreground">
                            {t("invite.signedInAs", {
                                email: user.email ?? t("members.unknownUser"),
                            })}
                        </p>
                        {isMembershipCapReached ? (
                            <Alert>
                                <AlertDescription>
                                    {t("invite.membershipCapReached", {
                                        cap: TEAM_MEMBERSHIPS_CAP,
                                    })}
                                </AlertDescription>
                            </Alert>
                        ) : invite.kind === "open" || invite.email_matches ? (
                            <Button
                                className="w-full"
                                disabled={isActing}
                                onClick={() => void onAccept()}
                                size="lg"
                                type="button"
                            >
                                {isActing ? (
                                    <Spinner className="size-4" />
                                ) : undefined}
                                {t("invite.accept")}
                            </Button>
                        ) : invite.is_claimed ? (
                            <Alert>
                                <AlertDescription>
                                    {invite.claimed_by_me
                                        ? t("invite.claimWaitingSelf")
                                        : t("invite.claimWaitingOther")}
                                </AlertDescription>
                            </Alert>
                        ) : (
                            <>
                                <Alert>
                                    <AlertDescription>
                                        {t("invite.emailMismatch")}
                                    </AlertDescription>
                                </Alert>
                                <Button
                                    className="w-full"
                                    disabled={isActing}
                                    onClick={() => void onClaim()}
                                    size="lg"
                                    type="button"
                                    variant="outline"
                                >
                                    {isActing ? (
                                        <Spinner className="size-4" />
                                    ) : undefined}
                                    {t("invite.claim")}
                                </Button>
                            </>
                        )}
                    </div>
                ) : undefined}
            </PublicPageShell>
        );
    })();

    return (
        <>
            <AppShellSeo />
            {content}
        </>
    );
}
