import { useParams } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { isCommandPaletteShortcut } from "@/features/command-palette/model/command-palette-shortcut";
import { useCommandPaletteStore } from "@/features/command-palette/model/use-command-palette-store";
import { useBoardTasks } from "@/features/tasks";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/shared/shadcn/ui/dialog";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ChunkErrorBoundary, ChunkLoadFailed } from "@/shared/ui/chunk-load";

// cmdk and the palette's queries load on the first open, out of the chunks
// every route preloads (TASK-199).
const importCommandPaletteBody = () =>
    import("@/features/command-palette/ui/command-palette-body").then(
        (module) => ({ default: module.CommandPaletteBody })
    );

let bodyModule: ReturnType<typeof importCommandPaletteBody> | undefined;

const loadCommandPaletteBody = () => {
    bodyModule ??= importCommandPaletteBody().catch((error: unknown) => {
        // Drop a failed fetch so the next caller asks the network again.
        bodyModule = undefined;
        throw error;
    });
    return bodyModule;
};

const CommandPaletteBody = lazy(loadCommandPaletteBody);

/**
 * Ctrl+K palette, mounted on every page: the shortcut and the Board's live
 * Tasks are here, the dialog loads on the first open and stays mounted.
 */
export function CommandPalette() {
    const parameters = useParams({ strict: false });
    const projectId =
        typeof parameters.projectId === "string" ? parameters.projectId : null;
    const boardId =
        typeof parameters.boardId === "string" ? parameters.boardId : null;
    // Not read here, yet mounted: the palette is on every page, so this keeps
    // the Project's Tasks live where nothing else does (the List page), and
    // on a Board's page loads its Tasks while the Project is still loading.
    useBoardTasks(projectId ?? "", boardId ?? "");
    const isOpen = useCommandPaletteStore((state) => state.isOpen);
    const toggle = useCommandPaletteStore((state) => state.toggle);
    const [hasOpened, setHasOpened] = useState(isOpen);
    if (isOpen && !hasOpened) setHasOpened(true);

    useEffect(() => {
        function onKeyDown(event: KeyboardEvent) {
            if (isCommandPaletteShortcut(event)) {
                event.preventDefault();
                toggle();
            }
        }

        globalThis.addEventListener("keydown", onKeyDown);
        return () => {
            globalThis.removeEventListener("keydown", onKeyDown);
        };
    }, [toggle]);

    if (!hasOpened) return null;

    return (
        <ChunkErrorBoundary
            fallback={
                <CommandPaletteFrame>
                    <ChunkLoadFailed className="m-3" />
                </CommandPaletteFrame>
            }
        >
            <Suspense
                fallback={
                    <CommandPaletteFrame>
                        <div className="flex h-24 items-center justify-center">
                            <Spinner />
                        </div>
                    </CommandPaletteFrame>
                }
            >
                <CommandPaletteBody />
            </Suspense>
        </ChunkErrorBoundary>
    );
}

/**
 * Start fetching the palette ahead of its first open: wire to hover/focus on
 * its trigger. Failures are silent here and surface when it opens.
 */
export function preloadCommandPalette(): void {
    loadCommandPaletteBody().catch(() => {
        // Prefetch only — the open palette shows ChunkLoadFailed.
    });
}

/** The palette dialog's frame while its body loads or failed to load. */
function CommandPaletteFrame({ children }: { children: ReactNode }) {
    const { t } = useTranslation("command");
    const isOpen = useCommandPaletteStore((state) => state.isOpen);
    const open = useCommandPaletteStore((state) => state.open);
    const close = useCommandPaletteStore((state) => state.close);

    return (
        <Dialog
            onOpenChange={(nextOpen) => {
                if (nextOpen) {
                    open();
                } else {
                    close();
                }
            }}
            open={isOpen}
        >
            <DialogContent
                className="top-1/3 translate-y-0 overflow-hidden rounded-none! border-border p-0 ring-1 ring-primary/25 sm:max-w-lg"
                showCloseButton={false}
            >
                <DialogHeader className="sr-only">
                    <DialogTitle>{t("title")}</DialogTitle>
                    <DialogDescription>{t("description")}</DialogDescription>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}
