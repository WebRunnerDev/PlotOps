import { useTranslation } from "react-i18next";

import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

/** Asks before closing the PR on GitHub; stays open while that runs. */
export function ClosePrDialog({
    actions,
    prNumber,
}: {
    actions: ReturnType<typeof useGitLinkActions>;
    prNumber: number | undefined;
}) {
    const { t } = useTranslation("board");
    const { closeOpen, closePending, handleCloseConfirm, setCloseOpen } =
        actions;
    return (
        <ConfirmDialog
            cancelLabel={t("github.closePrCancel")}
            confirmLabel={t("github.closePrConfirm")}
            confirmVariant="default"
            description={t("github.closePrBody")}
            onCancel={() => setCloseOpen(false)}
            onConfirm={() => {
                void handleCloseConfirm();
            }}
            open={closeOpen}
            pending={closePending}
            size="default"
            title={t("github.closePrTitle", { number: prNumber ?? 0 })}
        />
    );
}
