import { enUS, ru } from "react-day-picker/locale";

import { parseIsoDate, toIsoDate } from "@/features/tasks/lib/format-deadline";
import { appLocale } from "@/shared/lib/app-locale";
import { Calendar } from "@/shared/shadcn/ui/calendar";

const DEADLINE_START_MONTH = new Date(2000, 0);
const DEADLINE_END_MONTH = new Date(new Date().getFullYear() + 10, 11);

/**
 * The Deadline calendar of the Task panel and of a List cell: months from
 * 2000 to ten years ahead in drop-downs, opening on the Deadline's month.
 */
export function DeadlineCalendar({
    disabled,
    onPick,
    value,
}: {
    disabled?: boolean;
    /** A day picked, as an ISO date. */
    onPick: (deadline: string) => void;
    /** The Deadline now, as an ISO date. */
    value?: string;
}) {
    const selected = value ? parseIsoDate(value) : undefined;
    return (
        <Calendar
            captionLayout="dropdown"
            defaultMonth={selected}
            disabled={disabled}
            endMonth={DEADLINE_END_MONTH}
            locale={appLocale() === "ru" ? ru : enUS}
            mode="single"
            onSelect={(date) => {
                if (date) onPick(toIsoDate(date));
            }}
            selected={selected}
            startMonth={DEADLINE_START_MONTH}
        />
    );
}
