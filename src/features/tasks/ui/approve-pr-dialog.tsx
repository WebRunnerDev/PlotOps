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

/** Asks before approving the PR on GitHub; stays open while that runs. */
export function ApprovePrDialog({
    actions,
    prNumber,
}: {
    actions: ReturnType<typeof useGitLinkActions>;
    prNumber: number | undefined;
}) {
    const { t } = useTranslation("board");
    const { approveOpen, approvePending, handleApprovePr, setApproveOpen } =
        actions;
    return (
        <AlertDialog
            onOpenChange={(open) => {
                if (!open && !approvePending) setApproveOpen(false);
            }}
            open={approveOpen}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {t("github.approvePrTitle", {
                            number: prNumber ?? 0,
                        })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {t("github.approvePrBody")}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={approvePending}>
                        {t("github.approvePrCancel")}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={approvePending}
                        onClick={(event) => {
                            event.preventDefault();
                            void handleApprovePr();
                        }}
                    >
                        {approvePending ? (
                            <Spinner className="size-3.5" />
                        ) : undefined}
                        {t("github.approvePrConfirm")}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
