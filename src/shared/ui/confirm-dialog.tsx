// Rule: the description names every effect of the action beyond the one its
// title states: data or access it removes, an address or link it changes,
// and every person or item that loses them, not "and N more"
// (docs/review-patterns.md, "Confirm copy omits a side effect").
import type { ReactNode } from "react";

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

type ConfirmDialogProperties = {
    cancelLabel: string;
    confirmLabel: string;
    /** `default` when confirming loses nothing (a warning, not a deletion). */
    confirmVariant?: "default" | "destructive";
    description: ReactNode;
    /** Closes the dialog; ignored while `pending`, so a running action can't be dismissed. */
    onCancel: () => void;
    onConfirm: () => void;
    open: boolean;
    /** The confirmed action is running: both buttons are disabled. */
    pending?: boolean;
    title: string;
};

/**
 * Asks before an irreversible action (remove, delete, hand over). Reversible
 * actions run at once and offer Undo in their toast instead, unless their
 * effect is easy to misread as a loss (a Task type change hiding filled
 * Custom fields) or a misclick changes many Tasks at once (a List bulk edit
 * of `BULK_CONFIRM_THRESHOLD` Tasks or more): then they ask with
 * `confirmVariant="default"`, and the bulk edit still offers Undo.
 */
export function ConfirmDialog({
    cancelLabel,
    confirmLabel,
    confirmVariant = "destructive",
    description,
    onCancel,
    onConfirm,
    open,
    pending = false,
    title,
}: ConfirmDialogProperties) {
    return (
        <AlertDialog
            onOpenChange={(next) => {
                if (!next && !pending) {
                    onCancel();
                }
            }}
            open={open}
        >
            <AlertDialogContent size="sm">
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    <AlertDialogDescription>
                        {description}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={pending}>
                        {cancelLabel}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={pending}
                        onClick={() => {
                            // The button stays clickable through the exit
                            // animation; a click then must not run the action again.
                            if (open) onConfirm();
                        }}
                        variant={confirmVariant}
                    >
                        {pending ? (
                            <Spinner data-icon="inline-start" />
                        ) : undefined}
                        {confirmLabel}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
