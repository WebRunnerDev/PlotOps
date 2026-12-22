// Rule: the description names every effect of the action beyond the one its
// title states: data or access it removes, an address or link it changes,
// and every person or item that loses them, not "and N more"
// (docs/review-patterns.md, "Confirm copy omits a side effect").
// Rule: an async action is passed as is (`onConfirm={handleDelete}`), not
// wrapped in `void`: the dialog holds both buttons while its promise runs, so
// a second click can't start it again ("Action can run twice").
import { type ReactNode, useState } from "react";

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
    /** What the action needs besides the question: a choice, a list of what it touches. */
    children?: ReactNode;
    /** Widens the dialog for content that needs it (`sm:max-w-md`). */
    className?: string;
    /** The confirm can't run yet (a choice is missing, a count loads); Cancel still works. */
    confirmDisabled?: boolean;
    /** Shown before the confirm label; the spinner replaces it while pending. */
    confirmIcon?: ReactNode;
    confirmLabel: string;
    /** `default` when confirming loses nothing (a warning, not a deletion). */
    confirmVariant?: "default" | "destructive";
    description: ReactNode;
    /** Closes the dialog; ignored while `pending`, so a running action can't be dismissed. */
    onCancel: () => void;
    /** A returned promise holds both buttons until it settles, as `pending` does. */
    onConfirm: () => Promise<unknown> | void;
    open: boolean;
    /** The confirmed action is running: both buttons are disabled. */
    pending?: boolean;
    /** `sm` (default) keeps 320 px and side-by-side buttons; `default` widens on desktop. */
    size?: "default" | "sm";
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
    children,
    className,
    confirmDisabled = false,
    confirmIcon,
    confirmLabel,
    confirmVariant = "destructive",
    description,
    onCancel,
    onConfirm,
    open,
    pending = false,
    size = "sm",
    title,
}: ConfirmDialogProperties) {
    const [running, setRunning] = useState(false);
    const busy = pending || running;
    return (
        <AlertDialog
            onOpenChange={(next) => {
                if (!next && !busy) {
                    onCancel();
                }
            }}
            open={open}
        >
            <AlertDialogContent className={className} size={size}>
                <AlertDialogHeader className="min-w-0">
                    <AlertDialogTitle className="max-w-full wrap-anywhere">
                        {title}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {description}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {children}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={busy}>
                        {cancelLabel}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={busy || confirmDisabled}
                        onClick={() => {
                            // The button stays clickable through the exit
                            // animation; a click then must not run the action again.
                            if (!open || busy) return;
                            const result = onConfirm();
                            if (!(result instanceof Promise)) return;
                            setRunning(true);
                            const settle = () => setRunning(false);
                            void result.then(settle, settle);
                        }}
                        variant={confirmVariant}
                    >
                        {busy ? (
                            <Spinner data-icon="inline-start" />
                        ) : (
                            confirmIcon
                        )}
                        {confirmLabel}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
