import { useTranslation } from "react-i18next";

import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { ChunkLoadFailed } from "@/shared/ui/chunk-load";

import type { GuestDemoFailure } from "../model/use-start-guest-demo";

/**
 * Why «Try demo» did not open the demo (`useStartGuestDemo().failure`): a
 * download a reload fixes, or anything else. Both are alerts, read out when
 * they appear.
 */
export function GuestDemoStartFailure({
    failure,
}: {
    failure: GuestDemoFailure;
}) {
    const { t } = useTranslation("auth");

    return failure === "chunk-load-failed" ? (
        <ChunkLoadFailed />
    ) : (
        <Alert variant="destructive">
            <AlertDescription>{t("errors.generic")}</AlertDescription>
        </Alert>
    );
}
