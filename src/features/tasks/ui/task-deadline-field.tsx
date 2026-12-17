import { CalendarIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
    formatDeadlineLong,
    parseIsoDate,
} from "@/features/tasks/lib/format-deadline";
import { DeadlineCalendar } from "@/features/tasks/ui/deadline-calendar";
import { appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/shared/shadcn/ui/popover";

type TaskDeadlineFieldProperties = {
    /** Classes of the trigger, shared with the drawer's other fields. */
    className: string;
    disabled?: boolean;
    id: string;
    onChange: (deadline: null | string) => void;
    value?: string;
};

/** The Task's Deadline: a date picker with a clear button. */
export function TaskDeadlineField({
    className,
    disabled = false,
    id,
    onChange,
    value,
}: TaskDeadlineFieldProperties) {
    const { t } = useTranslation("board");
    const [open, setOpen] = useState(false);
    const selected = value ? parseIsoDate(value) : undefined;

    return (
        <div className="flex gap-1.5">
            <Popover
                onOpenChange={(next) => {
                    if (disabled) return;
                    setOpen(next);
                }}
                open={open}
            >
                <PopoverTrigger
                    render={
                        <Button
                            className={cn(
                                className,
                                "flex-1 justify-start border-input bg-background font-normal dark:bg-background aria-expanded:bg-background dark:aria-expanded:bg-background dark:hover:bg-background",
                                !selected && "text-muted-foreground"
                            )}
                            disabled={disabled}
                            id={id}
                            variant="outline"
                        />
                    }
                >
                    <CalendarIcon data-icon="inline-start" />
                    <span className="truncate">
                        {selected && value
                            ? formatDeadlineLong(value, appLocale())
                            : t("fields.deadlinePlaceholder")}
                    </span>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto p-0">
                    <DeadlineCalendar
                        disabled={disabled}
                        onPick={(deadline) => {
                            onChange(deadline);
                            setOpen(false);
                        }}
                        value={value}
                    />
                </PopoverContent>
            </Popover>
            {selected && !disabled ? (
                <Button
                    aria-label={t("fields.deadlineClear")}
                    className="rounded-none"
                    onClick={() => {
                        onChange(null);
                    }}
                    size="icon"
                    type="button"
                    variant="outline"
                >
                    <XIcon />
                </Button>
            ) : undefined}
        </div>
    );
}
