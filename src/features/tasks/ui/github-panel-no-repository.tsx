import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { Task } from "@/entities/task";

import { resolveProjectConnectHash } from "@/features/projects";
import { Button } from "@/shared/shadcn/ui/button";

/** The panel of a Project without a Repository: a link to its settings. */
export function GithubPanelNoRepository({
    projectId,
    task,
}: {
    projectId: string;
    task: Task;
}) {
    const { t } = useTranslation("board");
    return (
        <div className="flex flex-col gap-3 rounded-none bg-muted/40 p-3 ring-1 ring-primary/20">
            <div className="flex flex-col gap-0.5">
                <p className="text-meta font-medium tracking-[0.06em] text-muted-foreground">
                    {t("github.title")}
                </p>
                <p className="text-ui text-muted-foreground">
                    {t("github.connectRepo")}
                </p>
            </div>
            {task.branchName ? (
                <p className="min-w-0 truncate font-mono text-code text-muted-foreground">
                    {task.branchName}
                </p>
            ) : undefined}
            {task.pr ? (
                <p className="min-w-0 truncate text-ui text-muted-foreground">
                    {t("github.prLink", {
                        number: task.pr.number,
                        state: t(`prState.${task.pr.state}`),
                    })}
                </p>
            ) : undefined}
            <Button
                className="self-start"
                nativeButton={false}
                render={
                    <Link
                        hash={resolveProjectConnectHash()}
                        params={{ projectId }}
                        to="/projects/$projectId/settings"
                    />
                }
                size="xs"
                variant="outline"
            >
                {t("github.connectRepoAction")}
            </Button>
        </div>
    );
}
