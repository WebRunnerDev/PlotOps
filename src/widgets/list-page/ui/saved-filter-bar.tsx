import {
    Bookmark,
    Check,
    ChevronDown,
    EllipsisVertical,
    Lock,
    Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type { SavedFilter, SavedFilterPermissions } from "@/features/list";

import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type SavedFilterBarProperties = {
    /** The open Saved filter, once loaded. */
    current: SavedFilter | undefined;
    /** The Project's Saved filters the viewer sees; `undefined` until loaded. */
    filters: SavedFilter[] | undefined;
    /**
     * The URL names a filter that is still loading or failed to load: the
     * query on screen is not its, so nothing is offered to save.
     */
    held: boolean;
    load: "error" | "loading" | "ready";
    /** The query differs from the open filter's. */
    modified: boolean;
    onDelete: () => void;
    onEdit: () => void;
    /** Open a filter; `undefined` leaves it for the List's default query. */
    onOpen: (filter?: SavedFilter) => void;
    onRetry: () => void;
    onSave: () => void;
    onSaveAs: () => void;
    permissions: SavedFilterPermissions;
    /** Saving over the open filter is under way. */
    saving: boolean;
};

/**
 * Saved filters of the List: the picker (named for the open filter), who sees
 * it, «modified» with Save, and the filter's other actions.
 */
export function SavedFilterBar({
    current,
    filters,
    held,
    load,
    modified,
    onDelete,
    onEdit,
    onOpen,
    onRetry,
    onSave,
    onSaveAs,
    permissions,
    saving,
}: SavedFilterBarProperties) {
    const { t } = useTranslation("board");
    const team = filters?.filter((filter) => filter.visibility === "team");
    const personal = filters?.filter(
        (filter) => filter.visibility === "personal"
    );

    const group = (label: string, items: SavedFilter[] | undefined) =>
        items && items.length > 0 ? (
            <DropdownMenuGroup>
                <DropdownMenuLabel>{label}</DropdownMenuLabel>
                {items.map((filter) => (
                    <DropdownMenuItem
                        aria-current={
                            filter.id === current?.id ? "true" : undefined
                        }
                        key={filter.id}
                        onClick={() => onOpen(filter)}
                    >
                        <span className="line-clamp-2 min-w-0 flex-1 break-words">
                            {filter.name}
                        </span>
                        {filter.id === current?.id ? (
                            <Check aria-hidden className="ml-auto" />
                        ) : undefined}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
        ) : undefined;

    return (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button
                            aria-label={
                                current
                                    ? t("list.savedFilters.pickerOpen", {
                                          name: current.name,
                                      })
                                    : undefined
                            }
                            className="max-w-full min-w-0 sm:max-w-80"
                            size="sm"
                            type="button"
                            variant="outline"
                        />
                    }
                >
                    <Bookmark data-icon="inline-start" />
                    <span className="min-w-0 truncate">
                        {current?.name ?? t("list.savedFilters.picker")}
                    </span>
                    <ChevronDown data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="start"
                    className="max-h-[min(28rem,70vh)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto"
                >
                    {load === "loading" ? (
                        <DropdownMenuItem disabled>
                            <Spinner />
                            {t("list.savedFilters.loading")}
                        </DropdownMenuItem>
                    ) : load === "error" ? (
                        <>
                            <DropdownMenuLabel className="text-destructive">
                                {t("list.savedFilters.loadFailed")}
                            </DropdownMenuLabel>
                            <DropdownMenuItem onClick={onRetry}>
                                {t("list.savedFilters.retry")}
                            </DropdownMenuItem>
                        </>
                    ) : filters?.length === 0 ? (
                        <p className="px-2 py-1.5 text-ui text-muted-foreground">
                            {t("list.savedFilters.empty")}
                        </p>
                    ) : (
                        <>
                            {current ? (
                                <>
                                    <DropdownMenuItem onClick={() => onOpen()}>
                                        {t("list.savedFilters.none")}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                </>
                            ) : undefined}
                            {group(t("list.savedFilters.teamGroup"), team)}
                            {team?.length && personal?.length ? (
                                <DropdownMenuSeparator />
                            ) : undefined}
                            {group(
                                t("list.savedFilters.personalGroup"),
                                personal
                            )}
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>

            {current ? (
                <Badge className="gap-1" variant="secondary">
                    {current.visibility === "team" ? (
                        <Users aria-hidden />
                    ) : (
                        <Lock aria-hidden />
                    )}
                    {current.visibility === "team"
                        ? t("list.savedFilters.teamBadge")
                        : t("list.savedFilters.personalBadge")}
                </Badge>
            ) : undefined}
            {current && modified ? (
                <Badge variant="outline">
                    {t("list.savedFilters.modified")}
                </Badge>
            ) : undefined}

            {current && modified && permissions.canEdit ? (
                <Button
                    disabled={saving}
                    onClick={onSave}
                    size="sm"
                    type="button"
                >
                    {saving ? <Spinner data-icon="inline-start" /> : undefined}
                    {t("list.savedFilters.save")}
                </Button>
            ) : undefined}
            {(!current && !held) ||
            (current && modified && !permissions.canEdit) ? (
                <Button
                    onClick={onSaveAs}
                    size="sm"
                    type="button"
                    variant={current ? "default" : "ghost"}
                >
                    {current
                        ? t("list.savedFilters.saveAsNew")
                        : t("list.savedFilters.saveAs")}
                </Button>
            ) : undefined}

            {current ? (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        render={
                            <Button
                                aria-label={t("list.savedFilters.actions", {
                                    name: current.name,
                                })}
                                size="icon-sm"
                                type="button"
                                variant="ghost"
                            />
                        }
                    >
                        <EllipsisVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="w-auto min-w-48"
                    >
                        {modified && !permissions.canEdit ? undefined : (
                            <DropdownMenuItem onClick={onSaveAs}>
                                {t("list.savedFilters.saveAsNew")}
                            </DropdownMenuItem>
                        )}
                        {permissions.canEdit ? (
                            <>
                                <DropdownMenuItem onClick={onEdit}>
                                    {t("list.savedFilters.edit")}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onClick={onDelete}
                                    variant="destructive"
                                >
                                    {t("list.savedFilters.delete")}
                                </DropdownMenuItem>
                            </>
                        ) : undefined}
                    </DropdownMenuContent>
                </DropdownMenu>
            ) : undefined}
        </div>
    );
}
