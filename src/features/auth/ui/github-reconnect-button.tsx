import type { ComponentProps } from "react";

import { useTranslation } from "react-i18next";

import { useGitHubReconnect } from "@/features/auth/model/use-github-reconnect";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type GitHubReconnectButtonProperties = Omit<
    ComponentProps<typeof Button>,
    "children" | "onClick" | "type"
>;

/**
 * "Reconnect GitHub" (or "Connect GitHub" for an account without it) for
 * any place that needs the GitHub token. Callers decide when to show it;
 * the flow lives in `useGitHubReconnect`.
 */
export function GitHubReconnectButton({
    disabled,
    variant = "outline",
    ...properties
}: GitHubReconnectButtonProperties) {
    const { t } = useTranslation("auth");
    const { need, pending, reconnect, restoring } = useGitHubReconnect();

    return (
        <Button
            {...properties}
            disabled={disabled || pending || restoring}
            onClick={() => {
                void reconnect();
            }}
            type="button"
            variant={variant}
        >
            {pending || restoring ? (
                <Spinner data-icon="inline-start" />
            ) : undefined}
            {pending
                ? t("githubReconnect.redirecting")
                : restoring
                  ? t("githubReconnect.restoring")
                  : need === "connect"
                    ? t("githubReconnect.connect")
                    : t("githubReconnect.reconnect")}
        </Button>
    );
}
