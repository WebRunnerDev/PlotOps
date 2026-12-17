import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
    InfoIcon,
    LogOutIcon,
    MoonIcon,
    RefreshCwIcon,
    RotateCcwIcon,
    SettingsIcon,
    SparklesIcon,
    SunIcon,
    User,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
    formatProfileDisplayName,
    getUserAvatarUrl,
    getUserDisplayName,
    getUserInitials,
    useAuth,
    useGitHubReconnect,
} from "@/features/auth";
import {
    resetCommandPaletteLocalState,
    resolveCommandPaletteRecentOwner,
} from "@/features/command-palette";
import {
    getGuestDisplayIdentity,
    leaveGuestSession,
    resetGuestSession,
    useIsGuest,
} from "@/features/guest-mode";
import { useHasUnseenRelease } from "@/features/whats-new";
import { APP_LOCALES, appLocale } from "@/shared/lib/app-locale";
import { useTheme } from "@/shared/lib/theme";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/shared/shadcn/ui/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import { Spinner } from "@/shared/shadcn/ui/spinner";

export function UserMenu() {
    const { i18n, t } = useTranslation("common");
    const { profile, signOut, user } = useAuth();
    const guest = useIsGuest();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { theme, toggleTheme } = useTheme();
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
    const hasUnseenRelease = useHasUnseenRelease();
    const githubReconnect = useGitHubReconnect();
    // Guest Mode works on the fake demo account; no GitHub to reconnect.
    const githubReconnectNeed = guest ? undefined : githubReconnect.need;

    const guestIdentity = guest ? getGuestDisplayIdentity() : null;
    const guestDisplayName = guestIdentity
        ? `${guestIdentity.firstName} ${guestIdentity.lastName}`.trim()
        : null;
    const displayName = guest
        ? guestDisplayName
        : profile
          ? formatProfileDisplayName(profile) ||
            (user ? getUserDisplayName(user) : null)
          : user
            ? getUserDisplayName(user)
            : null;
    const avatarUrl = guest
        ? null
        : (profile?.avatar_url ?? (user ? getUserAvatarUrl(user) : null));
    const initials = displayName ? getUserInitials(displayName) : null;
    const currentLocale = appLocale();
    const isDark = theme === "dark";

    async function handleLogout() {
        setIsLoggingOut(true);
        try {
            await signOut();
            resetCommandPaletteLocalState({
                recentOwner:
                    resolveCommandPaletteRecentOwner(false, user?.id ?? null) ??
                    undefined,
            });
            setLogoutDialogOpen(false);
            await navigate({ to: "/sign-in" });
        } catch {
            toast.error(t("logout.error"));
        } finally {
            setIsLoggingOut(false);
        }
    }

    async function handleLeaveDemo() {
        setIsLoggingOut(true);
        try {
            leaveGuestSession();
            resetCommandPaletteLocalState({ recentOwner: { kind: "guest" } });
            queryClient.clear();
            setLogoutDialogOpen(false);
            await navigate({ to: "/sign-in" });
        } catch {
            toast.error(t("logout.error"));
        } finally {
            setIsLoggingOut(false);
        }
    }

    async function handleResetDemo() {
        try {
            // Null: the Guest left the demo while its seed was loading.
            if (!(await resetGuestSession())) return;
        } catch {
            // Usually a new deploy replaced the seed's file: only a reload helps.
            toast.error(t("guest.resetDemoFailed"), {
                action: {
                    label: t("chunkLoad.reload"),
                    onClick: () => globalThis.location.reload(),
                },
            });
            return;
        }
        resetCommandPaletteLocalState({ recentOwner: { kind: "guest" } });
        void queryClient.invalidateQueries();
        toast.success(t("guest.resetDemoDone"));
    }

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={t("accountMenu")}
                    className="flex h-8 min-h-9 max-w-48 cursor-pointer items-center gap-2 rounded-none border-0 bg-transparent px-1.5 text-foreground outline-none transition-colors duration-200 ease-[var(--ease-out-quart)] hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-8 sm:min-h-0"
                >
                    <span className="relative inline-flex shrink-0">
                        <Avatar size="sm">
                            {avatarUrl ? (
                                <AvatarImage
                                    alt={displayName ?? ""}
                                    src={avatarUrl}
                                />
                            ) : null}
                            <AvatarFallback className="text-meta">
                                {initials ?? <User className="size-3.5" />}
                            </AvatarFallback>
                        </Avatar>
                        {hasUnseenRelease ? (
                            <span
                                aria-hidden
                                className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background"
                                data-testid="whats-new-unseen-dot"
                            />
                        ) : null}
                    </span>
                    <span className="hidden truncate text-sm font-medium sm:inline">
                        {displayName}
                    </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="end"
                    className="w-56"
                    sideOffset={8}
                >
                    {githubReconnectNeed ? (
                        <>
                            <DropdownMenuGroup>
                                <DropdownMenuItem
                                    className="cursor-pointer"
                                    disabled={githubReconnect.pending}
                                    onClick={() =>
                                        void githubReconnect.reconnect()
                                    }
                                >
                                    <RefreshCwIcon />
                                    {githubReconnectNeed === "connect"
                                        ? t("auth:githubReconnect.connect")
                                        : t("auth:githubReconnect.reconnect")}
                                </DropdownMenuItem>
                            </DropdownMenuGroup>
                            <DropdownMenuSeparator />
                        </>
                    ) : null}
                    <DropdownMenuGroup>
                        <DropdownMenuLabel>
                            {t("nav.settings")}
                        </DropdownMenuLabel>
                        {guest ? null : (
                            <DropdownMenuItem
                                className="cursor-pointer"
                                onClick={() =>
                                    void navigate({ to: "/settings" })
                                }
                            >
                                <SettingsIcon />
                                {t("platformSettings")}
                            </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                            className="cursor-pointer"
                            onClick={() => void navigate({ to: "/about" })}
                        >
                            <InfoIcon />
                            {t("aboutPlotOps")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            className="cursor-pointer"
                            onClick={() => void navigate({ to: "/whats-new" })}
                        >
                            <SparklesIcon />
                            {t("whatsNew:menuLabel")}
                            {hasUnseenRelease ? (
                                <span className="ml-auto font-mono text-meta text-primary">
                                    {t("whatsNew:newBadge")}
                                </span>
                            ) : null}
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuRadioGroup
                        onValueChange={(value) =>
                            void i18n.changeLanguage(value)
                        }
                        value={currentLocale}
                    >
                        <DropdownMenuLabel>{t("switcher")}</DropdownMenuLabel>
                        {APP_LOCALES.map((locale) => (
                            <DropdownMenuRadioItem
                                className="cursor-pointer"
                                key={locale}
                                value={locale}
                            >
                                {t(locale)}
                            </DropdownMenuRadioItem>
                        ))}
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        className="cursor-pointer"
                        onClick={toggleTheme}
                    >
                        {isDark ? <SunIcon /> : <MoonIcon />}
                        {isDark ? t("themeLight") : t("themeDark")}
                    </DropdownMenuItem>
                    {guest ? (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="cursor-pointer"
                                onClick={() => void handleResetDemo()}
                            >
                                <RotateCcwIcon />
                                {t("guest.resetDemo")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                className="cursor-pointer"
                                onClick={() => setLogoutDialogOpen(true)}
                                variant="destructive"
                            >
                                <LogOutIcon />
                                {t("guest.leaveDemo")}
                            </DropdownMenuItem>
                        </>
                    ) : (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="cursor-pointer"
                                onClick={() => setLogoutDialogOpen(true)}
                                variant="destructive"
                            >
                                <LogOutIcon />
                                {t("logout.signOut")}
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>

            <Dialog
                onOpenChange={(open) => {
                    if (!open && isLoggingOut) return;
                    setLogoutDialogOpen(open);
                }}
                open={logoutDialogOpen}
            >
                <DialogContent
                    className="sm:max-w-md"
                    showCloseButton={!isLoggingOut}
                >
                    <DialogHeader>
                        <DialogTitle>
                            {guest
                                ? t("guest.leaveDemoTitle")
                                : t("logout.title")}
                        </DialogTitle>
                        <DialogDescription>
                            {guest
                                ? t("guest.leaveDemoDescription")
                                : t("logout.description")}
                        </DialogDescription>
                    </DialogHeader>
                    {!guest && user?.email ? (
                        <p className="text-sm text-muted-foreground">
                            {t("logout.signedInAs", { email: user.email })}
                        </p>
                    ) : null}
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={isLoggingOut}
                            onClick={() => setLogoutDialogOpen(false)}
                            type="button"
                            variant="outline"
                        >
                            {t("actions.cancel")}
                        </Button>
                        <Button
                            disabled={isLoggingOut}
                            onClick={() =>
                                void (guest
                                    ? handleLeaveDemo()
                                    : handleLogout())
                            }
                            type="button"
                            variant="destructive"
                        >
                            {isLoggingOut ? (
                                <Spinner className="size-4" />
                            ) : null}
                            {guest ? t("guest.leaveDemo") : t("logout.action")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
