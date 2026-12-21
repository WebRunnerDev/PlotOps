import { WifiOff } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useIsOnline } from "@/shared/lib/use-is-online";

/**
 * The app's one offline indicator, under the top bar. Offline, TanStack Query
 * pauses every request, so a page shows its skeleton and Retry does nothing
 * visible: this says the page is waiting, not broken (TASK-319).
 *
 * The live region stays mounted and empty while online, so a screen reader
 * announces the notice when it appears.
 */
export function OfflineNotice() {
    const { t } = useTranslation("common");
    const isOnline = useIsOnline();

    return (
        <div className="shrink-0" role="status">
            {isOnline ? null : (
                <p className="flex items-center gap-2 border-b border-primary/25 bg-muted px-4 py-2 text-ui text-foreground">
                    <WifiOff aria-hidden className="size-4 shrink-0" />
                    {t("offline.notice")}
                </p>
            )}
        </div>
    );
}
