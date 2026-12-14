import { useTranslation } from "react-i18next";

import type { CustomFieldTaskType } from "@/features/custom-fields/model/types";

import { appLocale } from "@/shared/lib/app-locale";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

/** A Task type change waiting for the person to confirm it. */
export type TaskTypeChangeRequest = {
    /** Names of the filled Custom fields the new type hides, in order. */
    fieldNames: string[];
    from: CustomFieldTaskType;
    taskId: string;
    to: CustomFieldTaskType;
};

/**
 * Warns that a Task type change hides filled Custom fields, and that their
 * values come back with the previous type. The change is optimistic, so the
 * dialog closes on confirm and has no pending state; a failed save rolls the
 * type back with a toast (use-board-tasks).
 */
export function TaskTypeChangeConfirmDialog({
    onCancel,
    onConfirm,
    open,
    request,
}: {
    onCancel: () => void;
    onConfirm: (request: TaskTypeChangeRequest) => void;
    open: boolean;
    /** Kept after close so the text does not blank out while it animates. */
    request: TaskTypeChangeRequest | undefined;
}) {
    const { t } = useTranslation("board");
    if (!request) return;

    const type = t(`taskType.${request.to}`);
    const fields = new Intl.ListFormat(appLocale(), {
        type: "conjunction",
    }).format(
        request.fieldNames.map((name) => t("typeChange.fieldName", { name }))
    );

    return (
        <ConfirmDialog
            cancelLabel={t("typeChange.cancel")}
            confirmLabel={t("typeChange.confirm", { type })}
            confirmVariant="default"
            description={
                // Field names have no length cap: long ones wrap, and up to 11
                // of them (ten Custom fields and Description) scroll instead
                // of pushing the buttons off a phone. Focusable, as Safari
                // gives a scroll region no keyboard focus of its own.
                <span
                    aria-label={t("typeChange.fieldsLabel")}
                    className="block max-h-[40dvh] overflow-y-auto rounded-sm wrap-anywhere outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    role="group"
                    tabIndex={0}
                >
                    {t(
                        request.fieldNames.length === 1
                            ? "typeChange.hiddenOne"
                            : "typeChange.hiddenSeveral",
                        {
                            fields,
                            previous: t(`taskType.${request.from}`),
                            type,
                        }
                    )}
                </span>
            }
            onCancel={onCancel}
            onConfirm={() => {
                onConfirm(request);
            }}
            open={open}
            title={t("typeChange.title", { type })}
        />
    );
}
