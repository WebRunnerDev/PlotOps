import { ArrowRightLeft } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Project } from "@/features/projects/model/types";

import {
    leavingPeopleNames,
    movedProjectSlug,
    type ProjectMoveBlock,
    projectMoveBlock,
    projectMoveRefusal,
    type ProjectMoveRefusal,
    type ProjectMoveTarget,
} from "@/features/projects/lib/project-move";
import { TEAM_PROJECTS_CAP } from "@/features/projects/model/limits";
import {
    useMoveProject,
    useProjectMoveTargets,
} from "@/features/projects/model/use-move-project";
import { useTeamMembers } from "@/features/teams";
import {
    resolveQueryLoadView,
    toQueryLoad,
} from "@/shared/lib/query-load-view";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/shadcn/ui/select";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

/** Names shown in the confirm before «and N more». */
const NAMES_SHOWN = 5;

type ProjectMoveSettingsProperties = {
    /** Owner of the Project's Team, outside Guest Mode (TASK-341). */
    canMove: boolean;
    project: Project;
};

type Translate = ReturnType<typeof useTranslation<"board">>["t"];

/**
 * Project Settings → Move to another Team. Only the Owner of the Project's
 * Team sees it; the targets are the other Teams they own or are an Admin of.
 * A Team the Project cannot move to shows why, and the button stays off —
 * `move_project_to_team` checks the same rules.
 */
export function ProjectMoveSettings({
    canMove,
    project,
}: ProjectMoveSettingsProperties) {
    const { t } = useTranslation("board");
    const { t: tCommon } = useTranslation("common");
    const targets = useProjectMoveTargets(project.id, canMove);
    const members = useTeamMembers(canMove ? project.team_id : "");
    const move = useMoveProject(project.id, project.team_id);
    const [selectedId, setSelectedId] = useState<null | string>(null);
    const [confirming, setConfirming] = useState(false);

    const selected = useMemo(
        () => targets.data?.find((team) => team.teamId === selectedId) ?? null,
        [selectedId, targets.data]
    );
    const block = selected ? projectMoveBlock(selected) : null;
    // The confirm names the people who lose access: the Team members load
    // with the targets, and the move waits for both.
    const load = resolveQueryLoadView({
        members: toQueryLoad(members),
        targets: toQueryLoad(targets),
    });

    if (!canMove) {
        return null;
    }

    const leaving =
        selected && members.data
            ? leavingPeopleNames(
                  selected.leavingUserIds,
                  members.data,
                  t("settings.move.unknownPerson")
              )
            : [];

    const handleConfirm = async () => {
        if (!selected) return;
        try {
            await move.mutateAsync(selected.teamId);
            toast.success(
                t("settings.move.moved", { team: selected.teamName })
            );
            setConfirming(false);
            setSelectedId(null);
        } catch (error) {
            setConfirming(false);
            void targets.refetch();
            toast.error(
                refusalMessage(projectMoveRefusal(error), selected.teamName, t)
            );
        }
    };

    return (
        <section
            aria-labelledby="project-settings-move-heading"
            className="motion-reveal border border-border bg-card/60 p-5 backdrop-blur-sm [animation-delay:320ms] sm:p-6"
        >
            <div className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                    <ArrowRightLeft
                        aria-hidden
                        className="size-4 shrink-0 text-primary"
                    />
                    <h2 className="text-h3" id="project-settings-move-heading">
                        {t("settings.move.title")}
                    </h2>
                </div>
                <p className="max-w-prose text-ui text-muted-foreground">
                    {t("settings.move.description")}
                </p>
            </div>

            <div className="mt-5">
                {load.kind === "loading" ? (
                    <div className="flex flex-col gap-2" role="status">
                        <span className="sr-only">
                            {t("settings.move.loading")}
                        </span>
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="h-8 w-full sm:w-72" />
                    </div>
                ) : load.kind === "error" ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex flex-wrap items-center gap-2">
                            {load.failed.map((name) => (
                                <span key={name}>
                                    {name === "targets"
                                        ? t("settings.move.loadFailed")
                                        : t("settings.move.membersLoadFailed")}
                                </span>
                            ))}
                            <Button
                                onClick={() => {
                                    if (load.failed.includes("targets"))
                                        void targets.refetch();
                                    if (load.failed.includes("members"))
                                        void members.refetch();
                                }}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {tCommon("actions.retry")}
                            </Button>
                        </AlertDescription>
                    </Alert>
                ) : !targets.data || targets.data.length === 0 ? (
                    <p className="max-w-prose text-ui text-muted-foreground">
                        {t("settings.move.empty")}
                    </p>
                ) : (
                    <div className="flex flex-col gap-4">
                        <div className="flex min-w-0 flex-col gap-2">
                            <Label htmlFor="project-settings-move-target">
                                {t("settings.move.targetLabel")}
                            </Label>
                            <Select
                                onValueChange={(value) => {
                                    if (typeof value === "string")
                                        setSelectedId(value);
                                }}
                                value={selectedId}
                            >
                                <SelectTrigger
                                    aria-describedby={
                                        block
                                            ? "project-settings-move-block"
                                            : undefined
                                    }
                                    className="w-full min-w-0 sm:w-72"
                                    id="project-settings-move-target"
                                >
                                    <SelectValue
                                        placeholder={t(
                                            "settings.move.targetPlaceholder"
                                        )}
                                    >
                                        {(value) =>
                                            typeof value === "string" ? (
                                                <span className="truncate">
                                                    {selected?.teamName ?? null}
                                                </span>
                                            ) : null
                                        }
                                    </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                    {targets.data.map((team) => (
                                        <SelectItem
                                            key={team.teamId}
                                            value={team.teamId}
                                        >
                                            {/* Name over its note: a long name truncates, the reason stays whole. */}
                                            <span className="flex max-w-60 min-w-0 flex-col">
                                                <span className="truncate">
                                                    {team.teamName}
                                                </span>
                                                <TargetNote team={team} />
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {selected && block ? (
                                <p
                                    className="max-w-prose text-ui break-words text-destructive"
                                    id="project-settings-move-block"
                                >
                                    {blockMessage(block, selected, t)}
                                </p>
                            ) : undefined}
                        </div>
                        <div>
                            <Button
                                className="w-full sm:w-auto"
                                disabled={!selected || Boolean(block)}
                                onClick={() => setConfirming(true)}
                                type="button"
                                variant="outline"
                            >
                                {t("settings.move.move")}
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            <ConfirmDialog
                cancelLabel={tCommon("actions.cancel")}
                confirmLabel={t("settings.move.move")}
                confirmVariant={leaving.length > 0 ? "destructive" : "default"}
                description={
                    selected
                        ? confirmDescription(project.slug, selected, leaving, t)
                        : ""
                }
                onCancel={() => setConfirming(false)}
                onConfirm={() => void handleConfirm()}
                open={confirming && Boolean(selected)}
                pending={move.isPending}
                title={t("settings.move.confirmTitle", {
                    project: project.name,
                    team: selected?.teamName ?? "",
                })}
            />
        </section>
    );
}

function blockMessage(
    block: ProjectMoveBlock,
    target: ProjectMoveTarget,
    t: Translate
): string {
    return block.kind === "teamFull"
        ? t("settings.move.blockTeamFull", {
              cap: TEAM_PROJECTS_CAP,
              team: target.teamName,
          })
        : t("settings.move.blockRepositoryTaken", {
              repositories: block.repositories.join(", "),
              team: target.teamName,
          });
}

/**
 * The confirm text: who loses access (or that nobody does), then the new
 * address when the target Team already uses the Project's slug.
 */
function confirmDescription(
    slug: string,
    target: ProjectMoveTarget,
    leaving: readonly string[],
    t: Translate
): string {
    const people =
        leaving.length > 0
            ? t("settings.move.confirmPeopleLeave", {
                  names: namesList(leaving, t),
                  team: target.teamName,
              })
            : t("settings.move.confirmEveryoneStays", {
                  team: target.teamName,
              });
    const newSlug = movedProjectSlug(slug, target);
    return newSlug
        ? `${people} ${t("settings.move.confirmAddressChanges", {
              newSlug,
              slug,
              team: target.teamName,
          })}`
        : people;
}

function namesList(names: readonly string[], t: Translate): string {
    const shown = names.slice(0, NAMES_SHOWN).join(", ");
    const more = names.length - NAMES_SHOWN;
    return more > 0
        ? t("settings.move.namesMore", { count: more, names: shown })
        : shown;
}

/** The toast for a refused move; `null` is any other failure. */
function refusalMessage(
    refusal: null | ProjectMoveRefusal,
    team: string,
    t: Translate
): string {
    switch (refusal) {
        case null: {
            return t("settings.move.moveFailed");
        }
        case "repositoryTaken": {
            return t("settings.move.repositoryTakenFailed", { team });
        }
        case "targetAdminLost": {
            return t("settings.move.noLongerAdminFailed", { team });
        }
        case "teamFull": {
            return t("settings.move.teamFullFailed", { team });
        }
    }
}

/** A short reason next to a Team the Project cannot move to. */
function TargetNote({ team }: { team: ProjectMoveTarget }) {
    const { t } = useTranslation("board");
    const block = projectMoveBlock(team);
    if (!block) return null;
    return (
        <span className="text-meta text-muted-foreground">
            {block.kind === "teamFull"
                ? t("settings.move.noteTeamFull")
                : t("settings.move.noteRepositoryTaken")}
        </span>
    );
}
