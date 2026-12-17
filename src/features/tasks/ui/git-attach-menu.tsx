import { GitBranch, GitCommit, GitPullRequest, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { AttachKind } from "@/features/tasks/model/use-git-attach";

import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";

type GitAttachMenuProperties = {
    canFetchGithub: boolean;
    /** The Task has its one linked commit, so no other can be added. */
    hasLinkedCommit: boolean;
    onAttach: (kind: AttachKind) => void;
};

/** The "+ Link" menu: a branch, a PR or a commit. */
export function GitAttachMenu({
    canFetchGithub,
    hasLinkedCommit,
    onAttach,
}: GitAttachMenuProperties) {
    const { t } = useTranslation("board");
    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={<Button size="xs" type="button" variant="outline" />}
            >
                <Plus aria-hidden className="size-3.5" />
                {t("github.attach")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-48">
                <DropdownMenuItem onClick={() => onAttach("branch")}>
                    <GitBranch aria-hidden />
                    {t("github.attachBranch")}
                </DropdownMenuItem>
                <DropdownMenuItem
                    disabled={!canFetchGithub}
                    onClick={() => onAttach("pr")}
                    title={
                        canFetchGithub ? undefined : t("github.prNeedsGithub")
                    }
                >
                    <GitPullRequest aria-hidden />
                    {t("github.attachPr")}
                </DropdownMenuItem>
                <DropdownMenuItem
                    disabled={hasLinkedCommit || !canFetchGithub}
                    onClick={() => onAttach("commit")}
                    title={
                        canFetchGithub
                            ? undefined
                            : t("github.commitNeedsGithub")
                    }
                >
                    <GitCommit aria-hidden />
                    {t("github.attachCommit")}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
