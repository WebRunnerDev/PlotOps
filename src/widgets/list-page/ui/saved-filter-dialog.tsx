import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
    SAVED_FILTER_NAME_MAX,
    type SavedFilter,
    type SavedFilterVisibility,
} from "@/features/list";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/shared/shadcn/ui/dialog";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import {
    savedFilterDialogError,
    type SavedFilterDialogError,
} from "@/widgets/list-page/lib/saved-filter-messages";

type SavedFilterDialogProperties = {
    /** The viewer may change who sees the filter (a new one, or their own). */
    canChangeVisibility: boolean;
    /** The viewer may share a filter with the Team (Contributor+). */
    canShare: boolean;
    /** The filter being renamed; absent: a new filter from the current query. */
    filter?: SavedFilter;
    onClose: () => void;
    /** Saves; a refusal is thrown and shown in the dialog, which stays open. */
    onSubmit: (input: {
        name: string;
        visibility: SavedFilterVisibility;
    }) => Promise<void>;
};

/**
 * Name a Saved filter and pick who sees it: a new one from the List query,
 * or an existing one renamed. Mounted only while open, so each opening starts
 * from the filter's own values.
 */
export function SavedFilterDialog({
    canChangeVisibility,
    canShare,
    filter,
    onClose,
    onSubmit,
}: SavedFilterDialogProperties) {
    const { t } = useTranslation("board");
    const nameId = useId();
    const nameErrorId = useId();
    const [name, setName] = useState(filter?.name ?? "");
    const [visibility, setVisibility] = useState<SavedFilterVisibility>(
        filter?.visibility ?? "personal"
    );
    const [error, setError] = useState<
        "blank" | SavedFilterDialogError | undefined
    >();
    const [pending, setPending] = useState(false);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (pending) return;
        const trimmed = name.trim();
        if (!trimmed) {
            setError("blank");
            return;
        }
        setPending(true);
        setError(undefined);
        try {
            await onSubmit({ name: trimmed, visibility });
        } catch (error_) {
            setError(savedFilterDialogError(error_, visibility));
            setPending(false);
        }
    };

    const nameError =
        error === "blank" || error === "nameTaken" ? error : undefined;
    const formError =
        error === "blank" || error === "nameTaken" || error === undefined
            ? undefined
            : error;

    return (
        <Dialog
            onOpenChange={(next) => {
                if (!next && !pending) onClose();
            }}
            open
        >
            <DialogContent className="sm:max-w-md">
                <form
                    className="flex flex-col gap-4"
                    noValidate
                    onSubmit={(event) => void submit(event)}
                >
                    <DialogHeader>
                        <DialogTitle>
                            {filter
                                ? t("list.savedFilters.dialog.editTitle")
                                : t("list.savedFilters.dialog.createTitle")}
                        </DialogTitle>
                        <DialogDescription>
                            {filter
                                ? t("list.savedFilters.dialog.editDescription")
                                : t(
                                      "list.savedFilters.dialog.createDescription"
                                  )}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor={nameId}>
                            {t("list.savedFilters.dialog.name")}
                        </Label>
                        <Input
                            aria-describedby={
                                nameError ? nameErrorId : undefined
                            }
                            aria-invalid={nameError ? true : undefined}
                            disabled={pending}
                            id={nameId}
                            maxLength={SAVED_FILTER_NAME_MAX}
                            onChange={(event) => {
                                setName(event.target.value);
                                if (nameError) setError(undefined);
                            }}
                            value={name}
                        />
                        {nameError ? (
                            <p
                                className="text-meta text-destructive"
                                id={nameErrorId}
                            >
                                {t(`list.savedFilters.errors.${nameError}`)}
                            </p>
                        ) : undefined}
                    </div>

                    <fieldset
                        className="flex flex-col gap-2"
                        disabled={pending || !canChangeVisibility}
                    >
                        <legend className="mb-1.5 text-ui font-medium">
                            {t("list.savedFilters.dialog.visibility")}
                        </legend>
                        <VisibilityOption
                            checked={visibility === "personal"}
                            description={t(
                                "list.savedFilters.dialog.personalHint"
                            )}
                            disabled={!canChangeVisibility}
                            label={t("list.savedFilters.dialog.personal")}
                            onSelect={() => setVisibility("personal")}
                        />
                        <VisibilityOption
                            checked={visibility === "team"}
                            description={t("list.savedFilters.dialog.teamHint")}
                            disabled={
                                !canChangeVisibility ||
                                (!canShare && visibility !== "team")
                            }
                            label={t("list.savedFilters.dialog.team")}
                            onSelect={() => setVisibility("team")}
                        />
                        {canChangeVisibility ? (
                            canShare ? undefined : (
                                <p className="text-ui text-muted-foreground">
                                    {t("list.savedFilters.dialog.teamRole")}
                                </p>
                            )
                        ) : (
                            <p className="text-ui text-muted-foreground">
                                {t("list.savedFilters.dialog.authorOnly")}
                            </p>
                        )}
                    </fieldset>

                    {formError ? (
                        <Alert variant="destructive">
                            <AlertDescription>
                                {t(`list.savedFilters.errors.${formError}`)}
                            </AlertDescription>
                        </Alert>
                    ) : undefined}

                    <DialogFooter>
                        <Button
                            disabled={pending}
                            onClick={onClose}
                            type="button"
                            variant="outline"
                        >
                            {t("list.savedFilters.dialog.cancel")}
                        </Button>
                        <Button disabled={pending} type="submit">
                            {pending ? (
                                <Spinner data-icon="inline-start" />
                            ) : undefined}
                            {t("list.savedFilters.dialog.submit")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function VisibilityOption({
    checked,
    description,
    disabled = false,
    label,
    onSelect,
}: {
    checked: boolean;
    description: string;
    disabled?: boolean;
    label: string;
    onSelect: () => void;
}) {
    const id = useId();
    return (
        <div className="flex items-start gap-2">
            <input
                aria-describedby={`${id}-hint`}
                checked={checked}
                className="mt-0.5 size-4 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
                disabled={disabled}
                id={id}
                name="saved-filter-visibility"
                onChange={onSelect}
                type="radio"
            />
            <div className="flex min-w-0 flex-col">
                <Label
                    className={disabled ? "opacity-50" : "cursor-pointer"}
                    htmlFor={id}
                >
                    {label}
                </Label>
                <p className="text-ui text-muted-foreground" id={`${id}-hint`}>
                    {description}
                </p>
            </div>
        </div>
    );
}
