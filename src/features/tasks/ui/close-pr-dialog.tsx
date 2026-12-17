import { useTranslation } from "react-i18next";

import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/shadcn/ui/alert-dialog";
import { Spinner } from "@/shared/shadcn/ui/spinner";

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
        <AlertDialog
            onOpenChange={(open) => {
                if (!open && !closePending) setCloseOpen(false);
            }}
            open={closeOpen}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {t("github.closePrTitle", {
                            number: prNumber ?? 0,
                        })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {t("github.closePrBody")}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={closePending}>
                        {t("github.closePrCancel")}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={closePending}
                        onClick={(event) => {
                            event.preventDefault();
                            void handleCloseConfirm();
                        }}
                    >
                        {closePending ? (
                            <Spinner className="size-3.5" />
                        ) : undefined}
                        {t("github.closePrConfirm")}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
