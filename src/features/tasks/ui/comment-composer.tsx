import { useTranslation } from "react-i18next";

import { uploadTaskMedia } from "@/features/tasks/api/upload-task-media";
import { TASK_COMMENT_MAX_LENGTH } from "@/features/tasks/model/constants";
import { CommentAvatar } from "@/features/tasks/ui/comment-avatar";
import { Button } from "@/shared/shadcn/ui/button";
import {
    type MentionCandidate,
    RichTextEditor,
    type TaskMentionCandidate,
} from "@/shared/ui/rich-text-editor";

/** A Comment or reply composer: the author, the editor and its buttons. */
export function CommentComposer({
    authorAvatarUrl,
    authorName,
    disabled,
    draft,
    mentionCandidates,
    onCancel,
    onChange,
    onSubmit,
    onTaskMentionClick,
    pending,
    placeholder,
    submitLabel,
    taskId,
    taskMentionCandidates,
}: {
    authorAvatarUrl?: string;
    authorName: string;
    disabled: boolean;
    draft: string;
    mentionCandidates: readonly MentionCandidate[];
    onCancel?: () => void;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onTaskMentionClick?: (taskId: string) => void;
    pending: boolean;
    placeholder?: string;
    submitLabel?: string;
    taskId: string;
    taskMentionCandidates?: readonly TaskMentionCandidate[];
}) {
    const { t } = useTranslation("board");
    return (
        <div className="flex items-start gap-3" data-comment-composer="">
            <CommentAvatar
                avatarUrl={authorAvatarUrl}
                name={authorName}
                size="md"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2 border border-border bg-muted/20 p-2.5">
                <RichTextEditor
                    ariaLabel={
                        onCancel
                            ? t("comments.replyLabel")
                            : t("comments.composerLabel")
                    }
                    compact
                    id={`comment-compose-${taskId}${onCancel ? `-reply` : ""}`}
                    maxLength={TASK_COMMENT_MAX_LENGTH}
                    mentionCandidates={mentionCandidates}
                    onChange={onChange}
                    onModEnter={() => {
                        if (!disabled && !pending) {
                            onSubmit();
                        }
                    }}
                    onTaskMentionClick={onTaskMentionClick}
                    onUploadImage={(file) => uploadTaskMedia(file, taskId)}
                    placeholder={placeholder ?? t("comments.placeholder")}
                    taskMentionCandidates={taskMentionCandidates}
                    value={draft}
                />
                <div className="flex justify-end gap-2">
                    {onCancel ? (
                        <Button
                            disabled={pending}
                            onClick={onCancel}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {t("comments.cancel")}
                        </Button>
                    ) : undefined}
                    <Button
                        disabled={disabled || pending}
                        onClick={onSubmit}
                        size="sm"
                        type="button"
                    >
                        {submitLabel ?? t("comments.add")}
                    </Button>
                </div>
            </div>
        </div>
    );
}
