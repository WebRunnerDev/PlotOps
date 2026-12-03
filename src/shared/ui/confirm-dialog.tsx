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
 * actions run at once and offer Undo in their toast instead.
 */
export function ConfirmDialog({
    cancelLabel,
    confirmLabel,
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
                        variant="destructive"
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
