import { Check, Copy, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { useTaskCopy } from "@/features/tasks/model/use-task-copy";
import type { useTaskDraft } from "@/features/tasks/model/use-task-draft";

import { TASK_TITLE_MAX_LENGTH } from "@/features/tasks/model/constants";
import {
    DRAWER_ACTION_CLASS,
    FIELD_LABEL_CLASS,
} from "@/features/tasks/ui/task-drawer-classes";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import { Label } from "@/shared/shadcn/ui/label";
import { Textarea } from "@/shared/shadcn/ui/textarea";

/** The Title with "Copy link" and "Copy all" beside its label. */
export function TaskDrawerTitle({
    canEdit,
    copy,
    detailsLoaded,
    draft,
}: {
    canEdit: boolean;
    copy: ReturnType<typeof useTaskCopy>;
    detailsLoaded: boolean;
    draft: ReturnType<typeof useTaskDraft>;
}) {
    const { t } = useTranslation("board");
    const {
        copiedTaskLink,
        copiedTaskText,
        handleCopyTaskLink,
        handleCopyTaskText,
    } = copy;
    const { changeTitle, commitTitle, title } = draft;
    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 items-center justify-between gap-3">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-title">
                    {t("fields.title")}
                </Label>
                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        className={cn("shrink-0", DRAWER_ACTION_CLASS)}
                        onClick={() => {
                            void handleCopyTaskLink();
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {copiedTaskLink ? (
                            <Check
                                className="text-emerald-500"
                                data-icon="inline-start"
                            />
                        ) : (
                            <Share2 data-icon="inline-start" />
                        )}
                        <span className="hidden sm:inline">
                            {t("fields.copyTaskLink")}
                        </span>
                        <span className="sm:hidden">{t("fields.share")}</span>
                    </Button>
                    <Button
                        className={cn("shrink-0", DRAWER_ACTION_CLASS)}
                        disabled={!detailsLoaded}
                        onClick={() => {
                            void handleCopyTaskText();
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {copiedTaskText ? (
                            <Check
                                className="text-emerald-500"
                                data-icon="inline-start"
                            />
                        ) : (
                            <Copy data-icon="inline-start" />
                        )}
                        <span className="hidden sm:inline">
                            {t("fields.copyTaskContent")}
                        </span>
                        <span className="sm:hidden">{t("fields.copy")}</span>
                    </Button>
                </div>
            </div>
            <Textarea
                className="min-h-8 resize-none rounded-none border-primary/25 py-1 text-h3 font-semibold wrap-anywhere md:text-h3"
                disabled={!canEdit}
                id="task-title"
                maxLength={TASK_TITLE_MAX_LENGTH}
                onBlur={commitTitle}
                onChange={(event) => changeTitle(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        event.currentTarget.blur();
                    }
                }}
                rows={1}
                value={title}
            />
        </div>
    );
}
