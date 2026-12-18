import { useTranslation } from "react-i18next";

import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";

/**
 * Loads the next, older page of a Task's Comment threads; shown above the
 * list while one is left.
 */
export function CommentsShowOlder({
    loading,
    onShow,
}: {
    loading: boolean;
    onShow: () => Promise<void>;
}) {
    const { t } = useTranslation("board");

    return (
        <Button
            // Not `disabled`: a disabled button drops the focus it holds.
            aria-busy={loading}
            aria-disabled={loading}
            className="self-start"
            onClick={() => {
                if (!loading) void onShow();
            }}
            size="sm"
            type="button"
            variant="ghost"
        >
            {loading ? <Spinner className="size-3.5" /> : undefined}
            {t("comments.showOlder")}
        </Button>
    );
}
